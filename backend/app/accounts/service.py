"""Delete an account (Decisions CD-5, Community-Backend 7.12).

Everything in the database happens in one transaction: either the person is gone everywhere or nothing changed. The
``users`` row stays, emptied: a hard delete would cascade into other people's tours and expenses, lose bans and
sanctions, and let a sign-in token that is still valid create the account again. What lives outside the database (the
sign-in account and stored files) is written to ``account_deletions`` and removed by ``app.accounts.jobs``.

Locks, in this order: communities, tours, ledgers, the person, reviews. The other modules also lock their own row
before the person.
"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app import idempotency
from app.accounts.models import AccountDeletion
from app.admin import audit, cases, tasks
from app.auth.sessions import Principal, active_role
from app.auth.validation import DELETED_MEMBER
from app.community import communities as community_service
from app.community import membership as community_membership
from app.community import posts as community_posts
from app.community.models import (
    Community,
    CommunityInvitation,
    CommunityJoinRequest,
    CommunityMedia,
    CommunityMembership,
    CommunityPost,
    CommunityReply,
)
from app.community.policy import PRESENT
from app.errors import ApiError
from app.ledgers import feed
from app.ledgers.models import Ledger, LedgerInvitation, LedgerParticipant
from app.models import (
    Appeal,
    AuthSessionActivity,
    EmergencyContactDefault,
    IdempotencyKey,
    Notification,
    NotificationDigest,
    NotificationPreference,
    OneTimeCode,
    PhoneNumber,
    PushSubscription,
    RequestIdempotency,
    Review,
    ReviewMedia,
    ReviewRevision,
    ReviewStatus,
    Sanction,
    User,
    UserPlatformRole,
    UserRole,
    Verification,
    VerificationAttributes,
    VerificationBan,
    VerificationCase,
    VerificationEvidence,
)
from app.notify import events
from app.planner.models import TripBrief
from app.services import remove_author, withdraw_review
from app.storage import BUCKET, MEDIA_BUCKET, QUARANTINE_BUCKET, SEALED_BUCKET
from app.tours import policy as tour_policy
from app.tours import service as tour_service
from app.tours import system_text
from app.tours.models import (
    AbuseSignal,
    ChatMessage,
    DiscoverySettings,
    InvitationOptOut,
    SafetyProfile,
    Tour,
    TourInvitation,
    TourJoinRequest,
    TourMember,
    TravelPreferences,
    TripChecklistItem,
    UserBlock,
)
from app.verification.service import OPEN_STATES

REMOVED_TEXT = "[removed]"
IN_TOUR = ("ACTIVE", "INACTIVE")
OPEN_REVIEW = (ReviewStatus.PENDING, ReviewStatus.UNDER_REVIEW, ReviewStatus.CHANGES_REQUESTED)


# ---------------------------------------------------------------- may they


def blockers(session: Session, user_id: uuid.UUID) -> list[dict[str, Any]]:
    """What has to be settled first, because other people depend on it right now."""
    found: list[dict[str, Any]] = []
    if active_role(session, user_id) is not None:
        found.append({"code": "STAFF_ROLE", "tours": []})
    tours = select(Tour.public_id, Tour.title).order_by(Tour.start_date, Tour.public_id)
    created = session.execute(tours.where(Tour.creator_id == user_id, Tour.lifecycle.in_(tour_policy.LIVE_LIFECYCLES))).all()
    ongoing = session.execute(
        tours.join(TourMember, TourMember.tour_id == Tour.id).where(
            TourMember.user_id == user_id, TourMember.state.in_(IN_TOUR), Tour.lifecycle == "ONGOING", Tour.creator_id != user_id
        )
    ).all()
    for code, rows in (("TOUR_CREATOR", created), ("ONGOING_TOUR", ongoing)):
        if rows:
            found.append({"code": code, "tours": [{"public_id": public_id, "title": title} for public_id, title in rows]})
    return found


def status(session: Session, user_id: uuid.UUID) -> dict[str, Any]:
    found = blockers(session, user_id)
    return {"can_delete": not found, "blockers": found}


# ---------------------------------------------------------------- do it


def delete_account(session: Session, principal: Principal, *, request_id: str | None = None) -> AccountDeletion:
    """The caller commits. ``ACCOUNT_DELETION_BLOCKED`` names every blocker."""
    user_id = principal.user.id
    _lock_shared(session, user_id)
    user = session.scalar(select(User).where(User.id == user_id).with_for_update().execution_options(populate_existing=True))
    if user is None or user.status != "active":
        raise ApiError("ACCOUNT_DISABLED")
    found = blockers(session, user_id)
    if found:
        raise ApiError("ACCOUNT_DELETION_BLOCKED", details={"blockers": found})
    record = _erase(session, user, datetime.now(UTC))
    audit.record(session, actor=principal, action="account.deleted", target_type="user", target_id=user_id, request_id=request_id)
    events.emit(session, "account.deleted", user_id, {"user_id": str(user_id)}, aggregate_type="user")
    session.flush()
    return record


def reapply(session: Session, user_id: uuid.UUID, deleted_at: datetime) -> str:
    """Delete again an account that a backup restore brought back (Security.md 3.6). The caller commits.

    Returns what was done: ``erased`` (the restore brought the account back), ``requeued`` (it was already deleted in
    the restored copy), or ``recorded`` (the account did not exist yet at the restore point). In every case the
    sign-in account is deleted again by the job, because Supabase keeps it in the same database and restores it too.
    """
    _lock_shared(session, user_id)
    user = session.scalar(select(User).where(User.id == user_id).with_for_update().execution_options(populate_existing=True))
    record = session.scalar(select(AccountDeletion).where(AccountDeletion.user_id == user_id).with_for_update())
    moment = datetime.now(UTC)
    if user is not None and user.status != "deleted":
        # What blocked the deletion was settled before it happened, so settle it again: staff roles end and tours that
        # have not started are cancelled. A tour already under way keeps a nameless creator until it ends.
        revoked = len(session.scalars(update(UserRole).where(UserRole.user_id == user_id, UserRole.revoked_at.is_(None)).values(revoked_at=moment).returning(UserRole.id)).all())
        open_tours = select(Tour).where(Tour.creator_id == user_id, Tour.lifecycle.in_(tour_policy.OPEN_LIFECYCLES)).order_by(Tour.id).with_for_update()
        cancelled = [tour_service.cancel(session, tour, by="SYSTEM", reason="ACCOUNT_DELETED", actor_id=None).public_id for tour in session.scalars(open_tours).all()]
        session.flush()
        record = _erase(session, user, moment, deleted_at=deleted_at)
        audit.record(
            session, actor=None, action="account.deletion_reapplied", target_type="user", target_id=user_id,
            metadata={"outcome": "erased", "roles_revoked": revoked, "tours_cancelled": cancelled},
        )
        events.emit(session, "account.deleted", user_id, {"user_id": str(user_id)}, aggregate_type="user")
        session.flush()
        return "erased"
    outcome = "requeued" if user is not None else "recorded"
    if record is None:
        record = AccountDeletion(user_id=user_id, deleted_at=deleted_at, files=[])
        session.add(record)
    record.auth_deleted_at = record.completed_at = record.last_error = None
    record.next_attempt_at = moment
    audit.record(session, actor=None, action="account.deletion_reapplied", target_type="user", target_id=user_id, metadata={"outcome": outcome})
    session.flush()
    return outcome


def _erase(session: Session, user: User, moment: datetime, *, deleted_at: datetime | None = None) -> AccountDeletion:
    """Everything that makes up the deletion, apart from the checks before it and the audit after it."""
    user_id, files = user.id, list[dict[str, Any]]()
    _appeals(session, user_id)
    _tours(session, user_id, tour_policy.first_name(user.display_name), moment)
    _ledgers(session, user_id, moment)
    _reviews(session, user_id, moment, files)
    _community(session, user_id, moment)
    _verification(session, user_id, moment, files)
    _private_rows(session, user_id)

    user.email, user.display_name = f"deleted-{uuid.uuid4().hex}@deleted.invalid", DELETED_MEMBER
    user.email_verified_at = user.first_visit_on = user.last_visit_on = None
    user.status, user.disabled_at = "deleted", moment
    record = AccountDeletion(user_id=user_id, deleted_at=deleted_at or moment, files=files, next_attempt_at=moment)
    session.add(record)
    return record


def _lock_shared(session: Session, user_id: uuid.UUID) -> None:
    joined = select(CommunityMembership.community_id).where(CommunityMembership.user_id == user_id, CommunityMembership.status.in_(PRESENT))
    session.scalars(select(Community.id).where(Community.id.in_(joined)).order_by(Community.id).with_for_update()).all()
    travelling = select(TourMember.tour_id).where(TourMember.user_id == user_id)
    session.scalars(select(Tour.id).where(Tour.id.in_(travelling) | (Tour.creator_id == user_id)).order_by(Tour.id).with_for_update()).all()
    sharing = select(LedgerParticipant.ledger_id).where(LedgerParticipant.user_id == user_id)
    session.scalars(select(Ledger.id).where(Ledger.id.in_(sharing)).order_by(Ledger.id).with_for_update()).all()


def _appeals(session: Session, user_id: uuid.UUID) -> None:
    """Open appeals end with the account, and what the person wrote in any of them is erased."""
    for appeal in session.scalars(select(Appeal).where(Appeal.appellant_user_id == user_id).with_for_update()):
        if appeal.state in ("received", "in_review"):
            appeal.state, appeal.version = "withdrawn", appeal.version + 1
            tasks.cancel_open_tasks(session, appeal.id)
        appeal.reason = REMOVED_TEXT


def _tours(session: Session, user_id: uuid.UUID, first_name: str, moment: datetime) -> None:
    viewer = tour_policy.viewer_for(session, user_id)
    for draft in session.scalars(select(Tour).where(Tour.creator_id == user_id, Tour.lifecycle == "DRAFT")).all():
        session.delete(draft)
    upcoming = (
        select(Tour.id)
        .join(TourMember, TourMember.tour_id == Tour.id)
        .where(TourMember.user_id == user_id, TourMember.state.in_(IN_TOUR), Tour.lifecycle.in_(tour_policy.OPEN_LIFECYCLES))
        .order_by(Tour.id)
    )
    for tour_id in session.scalars(upcoming).all():
        tour_service.leave(session, viewer, tour_id, safe_checkout=False)
    session.flush()
    members = session.scalars(select(TourMember).where(TourMember.user_id == user_id)).all()
    session.execute(delete(SafetyProfile).where(SafetyProfile.member_id.in_([m.id for m in members])))
    session.execute(delete(TripChecklistItem).where(TripChecklistItem.member_id.in_([m.id for m in members])))  # their own list
    for member in members:
        member.companions_sealed = None
    for request in session.scalars(select(TourJoinRequest).where(TourJoinRequest.user_id == user_id).with_for_update()):
        request.answer = request.message = request.companions_sealed = None
        if request.state == "PENDING":
            request.state, request.decided_at = "WITHDRAWN", moment
    session.execute(
        update(TourInvitation)
        .where((TourInvitation.invitee_id == user_id) | (TourInvitation.inviter_id == user_id), TourInvitation.state == "PENDING")
        .values(state="CLOSED", answered_at=moment)
    )
    for code in system_text.NAMED:  # the tour's own messages name people; their wording is fixed
        session.execute(
            update(ChatMessage)
            .where(ChatMessage.tour_id.in_([m.tour_id for m in members]), ChatMessage.sender_id.is_(None), ChatMessage.body == system_text.sentence(code, name=first_name))
            .values(body=system_text.sentence(code, name=DELETED_MEMBER))
        )


def _ledgers(session: Session, user_id: uuid.UUID, moment: datetime) -> None:
    """The database turns the label into "Former participant"; no amount changes (Cost-Splitter CS-A7)."""
    mine = select(LedgerParticipant).where(LedgerParticipant.user_id == user_id).order_by(LedgerParticipant.ledger_id)
    for participant in session.scalars(mine).all():
        ledger = session.get_one(Ledger, participant.ledger_id, with_for_update=True, populate_existing=True)
        was_owner = participant.role == "OWNER" and participant.left_at is None
        if was_owner:
            participant.role = "ORGANISER"
            session.flush()  # the database allows one owner at any moment
        participant.user_id = participant.feedback_consent_at = None
        session.flush()
        session.refresh(participant)
        if was_owner:
            heir = session.scalar(
                select(LedgerParticipant)
                .where(
                    LedgerParticipant.ledger_id == ledger.id, LedgerParticipant.kind == "MEMBER",
                    LedgerParticipant.left_at.is_(None), LedgerParticipant.user_id.is_not(None),
                )
                .order_by((LedgerParticipant.role == "ORGANISER").desc(), LedgerParticipant.joined_at, LedgerParticipant.position)
                .limit(1)
            )
            if heir is not None:
                heir.role, ledger.owner_participant_id = "OWNER", heir.id
        ledger.version += 1
        feed.bump(session, ledger, "participant.left", subject=participant.id)
    to_me = LedgerInvitation.invitee_user_id == user_id
    session.execute(update(LedgerInvitation).where(to_me, LedgerInvitation.revoked_at.is_(None)).values(revoked_at=moment))
    session.execute(update(LedgerInvitation).where(to_me).values(invitee_user_id=None))
    session.flush()


def _reviews(session: Session, user_id: uuid.UUID, moment: datetime, files: list[dict[str, Any]]) -> None:
    """Published and hidden reviews keep their text. Their rating stops counting under the same lock as every other
    change of the totals. What was never shown, or was taken back, loses its words and photos."""
    mine = select(Review.id, Review.status, Review.version).where(Review.author_user_id == user_id).order_by(Review.destination_id, Review.id)
    for review_id, state, version in session.execute(mine).all():
        if state in OPEN_REVIEW:
            withdraw_review(session, review_id, version)
        review = remove_author(session, review_id, moment)
        shown = review.status in (ReviewStatus.PUBLISHED, ReviewStatus.HIDDEN)
        for item in session.scalars(select(ReviewMedia).where(ReviewMedia.review_id == review_id)):
            if item.state != "removed" and not (shown and item.state == "approved"):
                files.extend({"bucket": MEDIA_BUCKET, "key": key} for key in (item.quarantine_key, item.processed_key) if key)
                item.state = "removed"
            item.uploader_id = None
        if not shown:
            session.execute(update(ReviewRevision).where(ReviewRevision.review_id == review_id).values(title=REMOVED_TEXT, body=REMOVED_TEXT))
    session.flush()


def _community(session: Session, user_id: uuid.UUID, moment: datetime) -> None:
    pending = select(CommunityPost).where(CommunityPost.author_user_id == user_id, CommunityPost.status == "PENDING")
    for post in session.scalars(pending.with_for_update()).all():
        community_posts.set_withdrawn(session, post)
    mine = select(CommunityMembership).where(CommunityMembership.user_id == user_id, CommunityMembership.status.in_(PRESENT))
    for membership in session.scalars(mine.order_by(CommunityMembership.community_id).with_for_update()).all():
        community = session.get_one(Community, membership.community_id, with_for_update=True, populate_existing=True)
        if membership.role == "OWNER" and community.status == "ACTIVE":
            _hand_over_or_close(session, community, membership)
        community_membership.set_left(session, membership)
    withdrawn = {"status": "WITHDRAWN", "decided_at": moment}
    for statement in (
        update(CommunityInvitation).where(CommunityInvitation.status == "PENDING", CommunityInvitation.invited_by == user_id).values(status="REVOKED", decided_at=moment),
        update(CommunityInvitation).where(CommunityInvitation.status == "PENDING", CommunityInvitation.invitee_user_id == user_id).values(status="DECLINED", decided_at=moment),
        update(CommunityJoinRequest).where(CommunityJoinRequest.status == "PENDING", CommunityJoinRequest.user_id == user_id).values(**withdrawn),
        update(CommunityMedia).where(CommunityMedia.uploader_id == user_id).values(uploader_id=None),
        update(CommunityPost).where(CommunityPost.author_user_id == user_id).values(author_user_id=None),
        update(CommunityReply).where(CommunityReply.author_user_id == user_id).values(author_user_id=None),
    ):
        session.execute(statement)
    session.flush()


def _hand_over_or_close(session: Session, community: Community, owner: CommunityMembership) -> None:
    """The moderator who has served longest takes over, even past their own limit of owned communities (CD-5)."""
    heir = session.scalar(
        select(CommunityMembership)
        .where(
            CommunityMembership.community_id == community.id, CommunityMembership.role == "MODERATOR",
            CommunityMembership.status.in_(PRESENT), CommunityMembership.user_id != owner.user_id,
        )
        .order_by(CommunityMembership.role_since, CommunityMembership.joined_at, CommunityMembership.user_id)
        .limit(1)
        .with_for_update()
    )
    if heir is None:
        community_service.close(session, community)
    else:
        community_service.hand_over(session, community, owner, heir)
    audit.record(
        session, actor=None, action="community.archived" if heir is None else "community.owner_transferred",
        target_type="community", target_id=community.id, reason="account_deleted",
    )


def _verification(session: Session, user_id: uuid.UUID, moment: datetime, files: list[dict[str, Any]]) -> None:
    """Every document and personal field goes. The keyed document hash stays, so a ban still holds and staff see a
    "document reused" flag when the person comes back with a new account."""
    applications = session.scalars(select(VerificationCase).where(VerificationCase.applicant_user_id == user_id).with_for_update()).all()
    _carry_restriction(session, user_id, applications, moment)
    for case in applications:
        if case.state in OPEN_STATES:
            case.state, case.version = "withdrawn", case.version + 1
            tasks.cancel_open_tasks(session, case.id)
        elif case.state == "approved":
            case.state, case.version = "expired", case.version + 1  # frees the document for a later account
        for item in session.scalars(select(VerificationEvidence).where(VerificationEvidence.case_id == case.id, VerificationEvidence.status != "deleted")):
            files.append({"bucket": BUCKET if item.kind == "LEGACY" else QUARANTINE_BUCKET, "key": item.object_key})
            if item.sealed_key:
                files.append({"bucket": SEALED_BUCKET, "key": item.sealed_key})
            item.status, item.deleted_at, item.sealed_key = "deleted", moment, None
        case.legal_name_enc = case.legal_name_bn_enc = case.dob_enc = case.doc_number_enc = case.network_hash = None
        case.statement = case.doc_last4 = case.birth_year = case.gender_claimed = case.home_district = case.current_area = None
        case.occupation = case.institution_id = case.institution_other = case.study_end_month = case.phone_id = None
        case.liveness_code = case.liveness_gesture = case.purge_after = None
    session.flush()
    session.execute(delete(Verification).where(Verification.user_id == user_id))
    session.execute(delete(VerificationAttributes).where(VerificationAttributes.user_id == user_id))


def _carry_restriction(session: Session, user_id: uuid.UUID, applications: Sequence[VerificationCase], moment: datetime) -> None:
    """A restriction belongs to the account. Without this, deleting the account and verifying a new one would end it
    early: the same document or phone cannot be verified again until the restriction would have ended."""
    ends = session.scalars(select(Sanction.ends_at).where(Sanction.user_id == user_id, Sanction.kind != "warning", cases.in_force(moment))).all()
    if not ends:
        return
    until = None if None in ends else max(end for end in ends if end is not None)
    documents = {case.doc_hash for case in applications if case.doc_hash is not None}
    phones = session.scalars(select(PhoneNumber.phone_hash).where(PhoneNumber.user_id == user_id, PhoneNumber.verified_at.is_not(None))).all()
    hashes: list[dict[str, bytes]] = [{"doc_hash": value} for value in documents] + [{"phone_hash": value} for value in phones]
    session.add_all(VerificationBan(user_id=user_id, reason="restricted_account_deleted", until=until, **known) for known in hashes)


def _private_rows(session: Session, user_id: uuid.UUID) -> None:
    for column in (
        OneTimeCode.user_id, PhoneNumber.user_id, EmergencyContactDefault.user_id, TravelPreferences.user_id, DiscoverySettings.user_id,
        AbuseSignal.user_id, InvitationOptOut.organiser_id, InvitationOptOut.invitee_id, UserBlock.blocker_id, TripBrief.owner_user_id,
        Notification.recipient_user_id, NotificationDigest.recipient_user_id, NotificationPreference.recipient_user_id,
        UserPlatformRole.user_id, AuthSessionActivity.user_id, IdempotencyKey.actor_user_id, PushSubscription.user_id,
    ):
        session.execute(delete(column.class_).where(column == user_id))
    session.execute(delete(RequestIdempotency).where(RequestIdempotency.scope_digest == idempotency.member_scope(user_id)))

"""Community HTTP API for members (Community-Backend 5.3 and 5.4).

A thin layer: it parses, counts the request, opens one transaction and calls one service function. Every answer is
``no-store``; reads need the member session, writes also the CSRF token; every write except the share link takes an
``Idempotency-Key``. With the feature flag off every route is a 404.

The share link is the exception because its answer holds a secret: storing the answer for replay would put the token
in the database in plain text. Repeating it simply makes a new link.
"""

import uuid
from collections.abc import Callable
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app import idempotency as idem
from app.abuse import CounterSessions
from app.auth.sessions import MemberPrincipal, Principal, require_csrf
from app.community import (
    blocks,
    communities,
    invitations,
    join_requests,
    media,
    membership,
    moderation,
    policy,
    posts,
    replies,
    reports,
)
from app.community import limits as community_limits
from app.community import schemas as S
from app.community.limits import READ_LIMIT, Meter
from app.community.policy import Actor, actor_for
from app.db import get_session
from app.limits import limiter
from app.media import MediaRejected
from app.storage import StorageClient, StorageUnavailable, get_storage

DbSession = Annotated[Session, Depends(get_session)]
StorageDep = Annotated[StorageClient, Depends(get_storage)]
Writer = Annotated[Principal, Depends(require_csrf)]
After = Annotated[str | None, Query(max_length=600)]
Limit = Annotated[int, Query(ge=1, le=50)]
Slug = str


def _private(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/v1", tags=["community"], dependencies=[Depends(_private), Depends(policy.require_enabled)])


class Writing:
    """What every write needs: the caller, the session, the counters and one transaction with replay."""

    def __init__(self, request: Request, principal: Writer, session: DbSession, sessions: CounterSessions, idempotency_key: idem.KeyHeader = None) -> None:
        self.request, self.principal, self.session, self.key = request, principal, session, idempotency_key
        self.meter: Meter = community_limits.meter(sessions, principal, request)
        self.meter.burst()

    @property
    def request_id(self) -> str:
        return str(getattr(self.request.state, "request_id", "-"))

    def run(self, endpoint: str, path: dict[str, Any], body: Any, work: Callable[[Actor], tuple[dict[str, Any], int]]) -> Any:
        """Reserve or replay the Idempotency-Key, do the work, store the answer, commit. All or nothing."""
        session = self.session
        payload = body.model_dump(mode="json", exclude_unset=True) if body is not None else None
        try:
            claim = idem.begin(
                session, key=idem.parse_key(self.key), scope=idem.member_scope(self.principal.user.id), endpoint=endpoint,
                request_fingerprint=idem.fingerprint_json(method=self.request.method, path=path, body=payload),
            )
            if isinstance(claim, idem.Replay):
                session.rollback()
                return idem.replay_response(claim)
            result, status = work(actor_for(session, self.principal))
            idem.finish_json(session, claim, status, result)
            session.commit()
        except StorageUnavailable as error:
            session.rollback()
            raise media.storage_down() from error
        except Exception:
            session.rollback()
            raise
        return JSONResponse(result, status_code=status, headers={"Cache-Control": "no-store"})

    def plain(self, work: Callable[[Actor], dict[str, Any] | None], status: int = 200) -> Any:
        """One transaction without a stored answer."""
        try:
            result = work(actor_for(self.session, self.principal))
            self.session.commit()
        except MediaRejected as rejected:
            self.session.commit()  # the refused photo is marked removed even though the request fails
            raise policy.invalid("file", rejected.code) from None
        except StorageUnavailable as error:
            self.session.rollback()
            raise media.storage_down() from error
        except Exception:
            self.session.rollback()
            raise
        headers = {"Cache-Control": "no-store"}
        return Response(status_code=status, headers=headers) if result is None else JSONResponse(result, status_code=status, headers=headers)


Write = Annotated[Writing, Depends()]


def _reader(principal: MemberPrincipal, session: DbSession) -> Actor:
    return actor_for(session, principal)


Reader = Annotated[Actor, Depends(_reader)]


# ---------------------------------------------------------------- communities


@router.get("/communities")
@limiter.limit(READ_LIMIT)
def list_communities(
    request: Request, response: Response, actor: Reader, session: DbSession,
    kind: Literal["DESTINATION", "TOPIC", "PRIVATE"] | None = None,
    mine: bool = False,
    q: Annotated[str | None, Query(max_length=200)] = None,
    destination_id: uuid.UUID | None = None,
    after: After = None, limit: Limit = 20,
) -> dict[str, Any]:
    return communities.listing(session, actor, kind=kind, mine=mine, q=q, destination_id=destination_id, after=after, limit=limit)


@router.post("/communities", status_code=201)
def create_community(body: S.CommunityCreate, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_CREATE, {}, body, lambda actor: (communities.create_private(write.session, actor, write.meter, body), 201))


@router.get("/communities/{slug}")
@limiter.limit(READ_LIMIT)
def get_community(request: Request, response: Response, slug: Slug, actor: Reader, session: DbSession) -> dict[str, Any]:
    return communities.detail(session, actor, slug)


@router.post("/communities/{slug}/membership")
def join_community(slug: Slug, body: S.EmptyIn, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_JOIN, {"slug": slug}, body, lambda actor: (membership.join(write.session, actor, slug), 200))


@router.post("/communities/{slug}/membership/leave")
def leave_community(slug: Slug, body: S.EmptyIn, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_LEAVE, {"slug": slug}, body, lambda actor: (membership.leave(write.session, actor, slug), 200))


@router.get("/communities/{slug}/members")
@limiter.limit(READ_LIMIT)
def list_members(
    request: Request, response: Response, slug: Slug, actor: Reader, session: DbSession,
    status: Literal["ACTIVE", "MUTED"] | None = None, after: After = None, limit: Limit = 50,
) -> dict[str, Any]:
    return membership.listing(session, actor, slug, status=status, after=after, limit=limit)


@router.put("/communities/{slug}/moderators")
def set_moderators(slug: Slug, body: S.ModeratorsIn, write: Write) -> Any:
    def work(actor: Actor) -> tuple[dict[str, Any], int]:
        return communities.set_moderators(write.session, actor, communities.load_managed(write.session, actor, slug=slug), body, write.request_id), 200

    return write.run(idem.Endpoint.COMMUNITY_MODERATORS, {"slug": slug}, body, work)


@router.post("/communities/{slug}/owner-transfer")
def transfer_ownership(slug: Slug, body: S.TransferIn, write: Write) -> Any:
    def work(actor: Actor) -> tuple[dict[str, Any], int]:
        return communities.transfer(write.session, actor, communities.load_managed(write.session, actor, slug=slug), body, write.request_id), 200

    return write.run(idem.Endpoint.COMMUNITY_TRANSFER, {"slug": slug}, body, work)


@router.post("/communities/{slug}/archive")
def archive_community(slug: Slug, body: S.ArchiveIn, write: Write) -> Any:
    def work(actor: Actor) -> tuple[dict[str, Any], int]:
        return communities.archive(write.session, actor, communities.load_managed(write.session, actor, slug=slug), body, request_id=write.request_id), 200

    return write.run(idem.Endpoint.COMMUNITY_ARCHIVE, {"slug": slug}, body, work)


@router.post("/communities/{slug}/share-link", status_code=201)
def rotate_share_link(slug: Slug, body: S.EmptyIn, write: Write) -> Any:
    return write.plain(lambda actor: communities.rotate_share_link(write.session, actor, slug), 201)


# ---------------------------------------------------------------- posts


@router.get("/communities/{slug}/posts")
@limiter.limit(READ_LIMIT)
def feed(
    request: Request, response: Response, slug: Slug, actor: Reader, session: DbSession,
    kind: Literal["QUESTION", "TIP", "FIELD_REPORT"] | None = None, after: After = None, limit: Limit = 20,
) -> dict[str, Any]:
    return posts.feed(session, actor, slug, kind=kind, after=after, limit=limit)


@router.post("/communities/{slug}/posts", status_code=201)
def create_post(slug: Slug, body: S.PostCreate, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_POST_CREATE, {"slug": slug}, body, lambda actor: posts.create(write.session, actor, write.meter, slug, body))


@router.get("/communities/{slug}/my-posts")
@limiter.limit(READ_LIMIT)
def my_posts(request: Request, response: Response, slug: Slug, actor: Reader, session: DbSession, after: After = None, limit: Limit = 20) -> dict[str, Any]:
    return posts.mine(session, actor, slug, after=after, limit=limit)


@router.get("/community-posts/{post_id}")
@limiter.limit(READ_LIMIT)
def get_post(request: Request, response: Response, post_id: uuid.UUID, actor: Reader, session: DbSession) -> dict[str, Any]:
    return posts.detail(session, actor, post_id)


@router.patch("/community-posts/{post_id}/pending")
def edit_post(post_id: uuid.UUID, body: S.PostEdit, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_POST_EDIT, {"post_id": post_id}, body, lambda actor: (posts.edit_pending(write.session, actor, post_id, body), 200))


@router.post("/community-posts/{post_id}/withdraw")
def withdraw_post(post_id: uuid.UUID, body: S.VersionIn, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_POST_WITHDRAW, {"post_id": post_id}, body, lambda actor: (posts.withdraw(write.session, actor, post_id, body), 200))


@router.put("/community-posts/{post_id}/accepted-reply")
def accept_reply(post_id: uuid.UUID, body: S.AcceptedReplyIn, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_ANSWER_ACCEPT, {"post_id": post_id}, body, lambda actor: (posts.accept_reply(write.session, actor, post_id, body), 200))


# ---------------------------------------------------------------- replies


@router.get("/community-posts/{post_id}/replies")
@limiter.limit(READ_LIMIT)
def list_replies(request: Request, response: Response, post_id: uuid.UUID, actor: Reader, session: DbSession, after: After = None, limit: Limit = 50) -> dict[str, Any]:
    return replies.listing(session, actor, post_id, after=after, limit=limit)


@router.post("/community-posts/{post_id}/replies", status_code=201)
def create_reply(post_id: uuid.UUID, body: S.ReplyCreate, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_REPLY_CREATE, {"post_id": post_id}, body, lambda actor: replies.create(write.session, actor, write.meter, post_id, body))


@router.post("/community-replies/{reply_id}/withdraw")
def withdraw_reply(reply_id: uuid.UUID, body: S.VersionIn, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_REPLY_WITHDRAW, {"reply_id": reply_id}, body, lambda actor: (replies.withdraw(write.session, actor, reply_id, body), 200))


# ---------------------------------------------------------------- photos


@router.post("/community-posts/{post_id}/media-intents", status_code=201)
def create_media_intent(post_id: uuid.UUID, body: S.MediaIntentIn, write: Write, storage: StorageDep) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_MEDIA_INTENT, {"post_id": post_id}, body, lambda actor: (media.create_intent(write.session, storage, actor, post_id, body), 201))


@router.post("/community-posts/{post_id}/media/{media_id}/complete")
def complete_media(post_id: uuid.UUID, media_id: uuid.UUID, body: S.EmptyIn, write: Write, storage: StorageDep) -> Any:
    return write.plain(lambda actor: media.complete(write.session, storage, actor, post_id, media_id))


@router.post("/community-posts/{post_id}/media/{media_id}/remove", status_code=204, response_model=None)
def remove_media(post_id: uuid.UUID, media_id: uuid.UUID, body: S.EmptyIn, write: Write) -> Any:
    return write.plain(lambda actor: media.remove(write.session, actor, post_id, media_id), 204)


@router.get("/community-posts/{post_id}/media/{media_id}")
@limiter.limit(READ_LIMIT)
def read_media(request: Request, response: Response, post_id: uuid.UUID, media_id: uuid.UUID, actor: Reader, session: DbSession, storage: StorageDep) -> dict[str, Any]:
    return media.member_read(session, storage, actor, post_id, media_id)


# ---------------------------------------------------------------- reports and blocks


@router.post("/community-reports", status_code=201)
def create_report(body: S.ReportCreate, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_REPORT_CREATE, {}, body, lambda actor: (reports.create(write.session, actor, write.meter, body), 201))


@router.get("/community-blocks")
@limiter.limit(READ_LIMIT)
def list_blocks(request: Request, response: Response, actor: Reader, session: DbSession) -> dict[str, Any]:
    return blocks.listing(session, actor)


@router.post("/community-blocks")
def block_member(body: S.BlockIn, write: Write) -> Any:
    def work(actor: Actor) -> tuple[dict[str, Any], int]:
        policy.require_verified(actor)
        return blocks.block(write.session, actor, body.user_id), 200

    return write.run(idem.Endpoint.COMMUNITY_BLOCK, {}, body, work)


@router.post("/community-blocks/{user_id}/remove")
def unblock_member(user_id: uuid.UUID, body: S.EmptyIn, write: Write) -> Any:
    def work(actor: Actor) -> tuple[dict[str, Any], int]:
        policy.require_verified(actor)
        return blocks.unblock(write.session, actor, user_id), 200

    return write.run(idem.Endpoint.COMMUNITY_UNBLOCK, {"user_id": user_id}, body, work)


# ---------------------------------------------------------------- invitations

InvitationStatus = Literal["PENDING", "ACCEPTED", "DECLINED", "REVOKED", "EXPIRED"]


@router.get("/community-invitations")
@limiter.limit(READ_LIMIT)
def my_invitations(
    request: Request, response: Response, actor: Reader, session: DbSession, status: InvitationStatus = "PENDING", after: After = None, limit: Limit = 20
) -> dict[str, Any]:
    return invitations.mine(session, actor, status=status, after=after, limit=limit)


@router.post("/community-invitations/{invitation_id}/accept")
def accept_invitation(invitation_id: uuid.UUID, body: S.EmptyIn, write: Write) -> Any:
    return write.run(
        idem.Endpoint.COMMUNITY_INVITATION_ACCEPT, {"invitation_id": invitation_id}, body, lambda actor: (invitations.accept(write.session, actor, invitation_id), 200)
    )


@router.post("/community-invitations/{invitation_id}/decline")
def decline_invitation(invitation_id: uuid.UUID, body: S.EmptyIn, write: Write) -> Any:
    return write.run(
        idem.Endpoint.COMMUNITY_INVITATION_DECLINE, {"invitation_id": invitation_id}, body, lambda actor: (invitations.decline(write.session, actor, invitation_id), 200)
    )


@router.post("/community-invitations/{invitation_id}/revoke")
def revoke_invitation(invitation_id: uuid.UUID, body: S.EmptyIn, write: Write) -> Any:
    return write.run(
        idem.Endpoint.COMMUNITY_INVITATION_REVOKE, {"invitation_id": invitation_id}, body, lambda actor: (invitations.revoke(write.session, actor, invitation_id), 200)
    )


@router.get("/communities/{slug}/invitations")
@limiter.limit(READ_LIMIT)
def community_invitations(request: Request, response: Response, slug: Slug, actor: Reader, session: DbSession, after: After = None, limit: Limit = 20) -> dict[str, Any]:
    return invitations.of_community(session, actor, slug, after=after, limit=limit)


@router.post("/communities/{slug}/invitations", status_code=201)
def send_invitation(slug: Slug, body: S.CommunityInvitationCreate, write: Write) -> Any:
    return write.run(
        idem.Endpoint.COMMUNITY_INVITATION_SEND, {"slug": slug}, body, lambda actor: invitations.send(write.session, actor, write.meter, slug, body.invitee_user_id)
    )


# ---------------------------------------------------------------- join requests


@router.post("/communities/{slug}/join-requests", status_code=201)
def create_join_request(slug: Slug, body: S.JoinRequestCreate, write: Write) -> Any:
    return write.run(idem.Endpoint.COMMUNITY_JOIN_REQUEST, {"slug": slug}, body, lambda actor: join_requests.create(write.session, actor, write.meter, slug, body))


@router.post("/communities/{slug}/share-link/preview")
def preview_share_link(slug: Slug, body: S.SharePreviewIn, write: Write) -> Any:
    """Reads only. It is a POST so the token stays in the body and out of every log and browser history (CM 6)."""
    return write.plain(lambda actor: join_requests.preview(write.session, actor, write.meter, slug, body))


@router.get("/communities/{slug}/join-requests")
@limiter.limit(READ_LIMIT)
def list_join_requests(
    request: Request, response: Response, slug: Slug, actor: Reader, session: DbSession,
    status: Literal["PENDING", "APPROVED", "REJECTED", "WITHDRAWN"] = "PENDING", after: After = None, limit: Limit = 20,
) -> dict[str, Any]:
    return join_requests.of_community(session, actor, slug, status=status, after=after, limit=limit)


@router.get("/community-join-requests/mine")
@limiter.limit(READ_LIMIT)
def my_join_requests(request: Request, response: Response, actor: Reader, session: DbSession) -> dict[str, Any]:
    return join_requests.mine(session, actor)


@router.post("/community-join-requests/{request_id}/withdraw")
def withdraw_join_request(request_id: uuid.UUID, body: S.EmptyIn, write: Write) -> Any:
    return write.run(
        idem.Endpoint.COMMUNITY_JOIN_REQUEST_WITHDRAW, {"request_id": request_id}, body, lambda actor: (join_requests.withdraw(write.session, actor, request_id), 200)
    )


@router.post("/community-join-requests/{request_id}/decisions")
def decide_join_request(request_id: uuid.UUID, body: S.JoinDecisionIn, write: Write) -> Any:
    return write.run(
        idem.Endpoint.COMMUNITY_JOIN_REQUEST_DECIDE, {"request_id": request_id}, body, lambda actor: (join_requests.decide(write.session, actor, request_id, body), 200)
    )


# ---------------------------------------------------------------- moderation


@router.get("/communities/{slug}/moderation/queue")
@limiter.limit(READ_LIMIT)
def moderation_queue(
    request: Request, response: Response, slug: Slug, actor: Reader, session: DbSession,
    reason: Literal["PRE_MODERATION", "REPORTED", "AUTO_HIDDEN"] | None = None, after: After = None, limit: Limit = 20,
) -> dict[str, Any]:
    return moderation.queue(session, actor, slug, reason=reason, after=after, limit=limit)


@router.post("/communities/{slug}/moderation/{target_kind}/{target_id}/decisions")
def decide(slug: Slug, target_kind: Literal["POST", "REPLY", "MEMBERSHIP"], target_id: uuid.UUID, body: S.DecisionIn, write: Write) -> Any:
    def work(actor: Actor) -> tuple[dict[str, Any], int]:
        if target_kind == "MEMBERSHIP":
            return moderation.decide_member(write.session, actor, member_id=target_id, body=body, slug=slug, request_id=write.request_id), 200
        return moderation.decide_content(write.session, actor, target_kind=target_kind, target_id=target_id, body=body, slug=slug, request_id=write.request_id), 200

    return write.run(idem.Endpoint.COMMUNITY_DECISION, {"slug": slug, "target_kind": target_kind, "target_id": target_id}, body, work)

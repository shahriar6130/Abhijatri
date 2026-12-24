"""#222: a join request tells the organiser enough to judge it, within the privacy rules (8.4 and 10.2.2)."""

import json
import uuid
from datetime import UTC, date, datetime
from typing import Any

import pytest
import test_auth as support
import test_tours as tours
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.community.models import Community, CommunityMembership
from app.models import User, Verification, VerificationAttributes
from app.tours.models import DiscoverySettings
from app.tours.search import age_band

auth_env = support.auth_env
fake = support.fake
redis_fake = support.redis_fake
client = support.client
_reset_limiter = support._reset_limiter  # noqa: SLF001
pytestmark = pytest.mark.integration


class Trip:
    """Asha organises, Nadia asks to join."""

    def __init__(self, client: TestClient, session: Session, fake: support.FakeGoTrue, policy_name: str = "OPEN") -> None:
        self.session = session
        self.asha = tours.verified(client, session, fake, "asha@example.com", "203.0.113.60")
        self.nadia = tours.verified(client, session, fake, "nadia@example.com", "203.0.113.61", birth_year=1998)
        self.asha_id, self.nadia_id = (uuid.UUID(str(fake.users[f"{n}@example.com"]["id"])) for n in ("asha", "nadia"))
        session.execute(update(User).where(User.id == self.nadia_id).values(display_name="Nadia Islam Chowdhury"))
        session.execute(update(VerificationAttributes).where(VerificationAttributes.user_id == self.nadia_id).values(home_district="Sylhet"))
        session.commit()
        self.tour = tours.create_and_publish(self.asha, tours.destination(session), policy_name=policy_name)
        asked = self.nadia.post(f"/api/v1/tours/{self.tour['public_id']}/requests", json={"accept_rules": True, "message": "I like slow walks."})
        assert asked.status_code == 201, asked.text

    def card(self) -> dict[str, Any]:
        self.session.expire_all()
        [on_tour] = self.asha.get(f"/api/v1/tours/{self.tour['public_id']}").json()["pending_requests"]
        [on_dashboard] = self.asha.get("/api/v1/me/tours").json()["requests"]["to_review"]
        assert {k: on_dashboard[k] for k in on_tour} == on_tour, "both places show the same card"
        return on_tour

    def find_me(self, audience: str, on: bool = True) -> None:
        self.session.merge(DiscoverySettings(user_id=self.nadia_id, discoverable=on, audience=audience, updated_at=datetime.now(UTC)))
        self.session.commit()

    def community(self, name: str, *members: uuid.UUID, kind: str = "PRIVATE", status: str = "ACTIVE", state: str = "ACTIVE") -> str:
        slug = f"p-{uuid.uuid4().hex[:10]}"
        row = Community(slug=slug, kind=kind, name_en=name, status=status, created_by=self.asha_id)
        self.session.add(row)
        self.session.flush()
        for member in members:
            self.session.add(CommunityMembership(community_id=row.id, user_id=member, role="MEMBER", status=state if member == self.nadia_id else "ACTIVE"))
        self.session.commit()
        return slug


@pytest.fixture()
def trip(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> Trip:
    return Trip(client, postgres_session, fake)


def test_the_card_says_who_is_asking(trip: Trip) -> None:
    card = trip.card()
    assert card["first_name"] == "Nadia" and card["verified"] is True and card["message"] == "I like slow walks."
    assert card["age_band"] == age_band(1998) and card["seats"] == 1 and card["companions"] == [] and card["completed_tours"] == 0
    assert datetime.fromisoformat(card["created_at"]) <= datetime.now(UTC)
    assert card["gender"] is None and card["home_division"] is None and card["shared_communities"] == []
    text = json.dumps(card)
    for hidden in ("Islam", "Chowdhury", "1998", "Sylhet", "nadia@", str(trip.nadia_id), str(date.today().year - 1998)):
        assert hidden not in text.replace(card["created_at"], "").replace(card["id"], "").replace(card["age_band"], ""), hidden


def test_the_gender_is_shown_only_where_the_policy_is_about_it(client: TestClient, postgres_session: Session, fake: support.FakeGoTrue) -> None:
    assert Trip(client, postgres_session, fake, "WOMEN").card()["gender"] == "FEMALE"


def test_the_home_division_follows_the_find_me_setting(trip: Trip) -> None:
    for audience, on, expected in (("ALL", True, "Sylhet"), ("WOMEN", True, "Sylhet"), ("MEN", True, None), ("ALL", False, None)):
        trip.find_me(audience, on)
        assert trip.card()["home_division"] == expected, (audience, on)


def test_only_private_communities_both_are_in_are_named(trip: Trip) -> None:
    both = trip.community("Slow walkers", trip.asha_id, trip.nadia_id)
    trip.community("Only Asha", trip.asha_id)
    trip.community("Only Nadia", trip.nadia_id)
    trip.community("Nadia left", trip.asha_id, trip.nadia_id, state="LEFT")
    trip.community("Closed", trip.asha_id, trip.nadia_id, status="ARCHIVED")
    trip.community("Open to all", trip.asha_id, trip.nadia_id, kind="TOPIC")
    assert trip.card()["shared_communities"] == [{"slug": both, "name_bn": None, "name_en": "Slow walkers"}]


def test_a_badge_lost_after_asking_is_not_shown(trip: Trip) -> None:
    trip.session.execute(update(Verification).where(Verification.user_id == trip.nadia_id).values(status="REVOKED", revoked_at=datetime.now(UTC)))
    trip.session.commit()
    card = trip.card()
    assert card["verified"] is False and card["can_be_approved"] is False and card["problem"] == "LOST_VERIFICATION"


def test_nobody_but_the_organisers_sees_the_card(trip: Trip) -> None:
    seen = trip.nadia.get(f"/api/v1/tours/{trip.tour['public_id']}/summary")
    assert seen.status_code == 200 and "pending_requests" not in seen.json()

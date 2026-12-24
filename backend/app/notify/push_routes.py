"""Member Web Push subscription routes (TM-F27): ``/me/push-subscriptions``.

The body is what a browser's ``PushSubscription.toJSON()`` returns, so the app can post it unchanged. The routes
answer 404 while the ``web_push`` flag is off or the server has no VAPID keys; ``GET`` always answers, so the app
knows whether to ask for permission at all.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.auth.sessions import MemberPrincipal, Principal, require_csrf
from app.db import get_session
from app.errors import ApiError
from app.notify import push


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/v1", tags=["notifications"], dependencies=[Depends(_no_store)])
DbSession = Annotated[Session, Depends(get_session)]
Writer = Annotated[Principal, Depends(require_csrf)]


class PushKeys(BaseModel):
    model_config = ConfigDict(extra="ignore")
    p256dh: str = Field(min_length=80, max_length=100)
    auth: str = Field(min_length=16, max_length=32)


class PushSubscriptionIn(BaseModel):
    model_config = ConfigDict(extra="ignore")  # expirationTime and future browser fields
    endpoint: str = Field(min_length=12, max_length=1000)
    keys: PushKeys


class PushEndpointIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    endpoint: str = Field(min_length=12, max_length=1000)


def _on() -> None:
    if not push.enabled():
        raise ApiError("NOT_FOUND")


@router.get("/me/push-subscriptions")
def push_status(principal: MemberPrincipal, session: DbSession) -> dict[str, Any]:
    keys = push.vapid() if push.enabled() else None
    return {
        "enabled": keys is not None, "public_key": keys.public_b64 if keys else None,
        "subscriptions": push.count(session, principal.user.id), "kinds": sorted(push.PUSH_KINDS),
    }


@router.post("/me/push-subscriptions", status_code=201)
def push_subscribe(body: PushSubscriptionIn, principal: Writer, session: DbSession, response: Response) -> dict[str, Any]:
    _on()
    row, created = push.subscribe(session, principal.user.id, body.endpoint, body.keys.p256dh, body.keys.auth)
    session.commit()
    if not created:
        response.status_code = 200
    return {"ok": True, "id": str(row.id), "created": created}


@router.delete("/me/push-subscriptions")
def push_unsubscribe(body: PushEndpointIn, principal: Writer, session: DbSession) -> dict[str, Any]:
    _on()
    push.unsubscribe(session, principal.user.id, body.endpoint)
    session.commit()
    return {"ok": True}

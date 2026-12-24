"""Writes that must survive a refused request.

A route's work runs in one transaction that also holds the idempotency claim (``idem.begin`` inserts a
placeholder ``200 {}`` row). Committing inside that work would store the placeholder for good, so a retry with
the same key would replay a false success. Some refusals still have to record a fact: accepting an invitation
to a tour that just filled up closes the invitation (spec 11.4); an expired one is marked expired.

Such a write is registered with ``after_rollback``. The route rolls the request back (claim included) and then
runs the registered writes in a fresh transaction of their own, which they must keep idempotent: each is a
conditional ``UPDATE`` on the row's current state.
"""

import logging
from collections.abc import Callable

from sqlalchemy.orm import Session

KEY = "tours.after_rollback"
logger = logging.getLogger(__name__)


def after_rollback(session: Session, write: Callable[[Session], None]) -> None:
    session.info.setdefault(KEY, []).append(write)


def discard(session: Session) -> None:
    session.info.pop(KEY, None)


def run_after_rollback(session: Session) -> None:
    """Call after ``session.rollback()``; never raises (the original error is the one the client sees)."""
    writes = session.info.pop(KEY, [])
    if not writes:
        return
    try:
        for write in writes:
            write(session)
        session.commit()
    except Exception:
        session.rollback()
        logger.exception("a write kept after a refused tour request failed")

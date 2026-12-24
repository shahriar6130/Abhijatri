import asyncio
import logging
import re
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app import fieldcrypt
from app.accounts.routes import router as accounts_router
from app.admin.routes import member_router as reports_router
from app.admin.routes import router as admin_router
from app.api import router
from app.auth.routes import router as auth_router
from app.community.admin_routes import router as community_admin_router
from app.community.routes import router as community_router
from app.config import get_settings
from app.db import SessionLocal
from app.destination_api import router as destination_router
from app.errors import ApiError, error_response, install_error_handlers
from app.guest_tag import DISPLAY_PATTERN
from app.ledgers.routes import router as ledgers_router
from app.limits import limiter
from app.member_routes import router as member_router
from app.notify.admin_routes import router as notification_admin_router
from app.notify.push_routes import router as push_router
from app.notify.webhooks import router as webhook_router
from app.notify.worker import NotificationWorker
from app.offline.routes import router as offline_router
from app.ops import events
from app.ops.routes import router as ops_router
from app.planner.admin_routes import router as planner_admin_router
from app.planner.brief_routes import router as trip_brief_router
from app.planner.routes import router as planner_router
from app.public_reports import router as public_reports_router
from app.scheduler import Scheduler
from app.staff_site import ROUTE_NAMES as STAFF_ROUTE_NAMES
from app.staff_site import gate_is_open, is_staff_api, mount_staff_site
from app.tours.admin_routes import router as tour_admin_router
from app.tours.realtime import router as realtime_router
from app.tours.routes import router as tours_router
from app.verification.routes import router as verification_router

logger = logging.getLogger(__name__)

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
}
API_CSP = "default-src 'none'; frame-ancestors 'none'"
DOCS_PATHS = frozenset({"/docs", "/docs/oauth2-redirect", "/openapi.json"})


RECEIPT_PATTERN = re.compile(r"abr1_[A-Za-z0-9_-]+")


class RedactIdentifiers(logging.Filter):
    """Backstop: guest tags and receipts never reach the logs (Guest-Identity-and-Visits 6, PF 26)."""

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        redacted = RECEIPT_PATTERN.sub("[receipt]", DISPLAY_PATTERN.sub("[guest-tag]", message))
        if redacted != message:
            record.msg, record.args = redacted, None
        return True


def _install_log_filter() -> None:
    for handler in logging.getLogger().handlers:
        if not any(isinstance(f, RedactIdentifiers) for f in handler.filters):
            handler.addFilter(RedactIdentifiers())


def _count_response(request: Request, status_code: int) -> None:
    events.count(f"http.{status_code // 100}xx")
    if status_code == 429:
        events.count("http.429")
    if getattr(request.state, "error_code", None) == "CHALLENGE_FAILED":
        events.count("challenge_failed")
    if status_code >= 500:
        route = request.scope.get("route")
        template = getattr(route, "path", None) or "/(unmatched)"
        if getattr(route, "name", None) in STAFF_ROUTE_NAMES:
            template = "/(staff)"  # the staff page's address is a secret: never in the counters
        events.count(events.ROUTE_5XX_PREFIX + template)


def _warn_missing_field_encryption() -> None:
    """Without a field-encryption key, Verified Member applications (and anything else that seals a
    field) are refused with FIELD_ENCRYPTION_NOT_CONFIGURED. Say so at boot, not on the first user."""
    try:
        if not fieldcrypt.configured():
            logger.error(
                "FIELD_ENCRYPTION_KEYS is not set: Verified Member applications will be refused. "
                'Set FIELD_ENCRYPTION_KEYS={"k1": "<base64 of 32 random bytes>"} and FIELD_ENCRYPTION_KEY_CURRENT=k1.'
            )
    except ValueError as error:
        logger.error("FIELD_ENCRYPTION_KEYS is invalid: %s", error)


@asynccontextmanager
async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
    _warn_missing_field_encryption()
    flusher = events.Flusher()
    flusher.start()
    worker = NotificationWorker(SessionLocal)  # outbox relay and email sender (Moderation spec 6.7)
    worker.start()
    scheduler = Scheduler(SessionLocal)  # time-based transitions: drafts, renewals, tours (architecture 7)
    scheduler.start()
    try:
        yield
    finally:
        scheduler.stop()
        worker.stop()
        flusher.stop()


def create_app() -> FastAPI:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level.upper())
    _install_log_filter()
    docs = settings.docs_are_enabled
    application = FastAPI(
        title="Abhijatri API",
        version="0.1.0",
        description="Bangla-first, offline-ready travel platform API",
        docs_url="/docs" if docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if docs else None,
        lifespan=lifespan,
    )
    application.state.limiter = limiter
    install_error_handlers(application)

    @application.middleware("http")
    async def guardrails(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request.state.request_id = request_id = str(uuid.uuid4())
        declared = request.headers.get("content-length", "")
        response: Response
        if is_staff_api(request.url.path) and not gate_is_open(request, settings):
            # No gate cookie from the secret staff address: answer exactly like an unknown address.
            response = error_response(request, "NOT_FOUND")
        elif declared.isdigit() and int(declared) > settings.max_request_body_bytes:
            response = error_response(request, "PAYLOAD_TOO_LARGE")
        else:
            try:
                body = bytearray()
                async for chunk in request.stream():
                    body.extend(chunk)
                    if len(body) > settings.max_request_body_bytes:
                        raise ApiError("PAYLOAD_TOO_LARGE")

                # request.stream() consumes the ASGI body. Cache the validated body so
                # FastAPI can still parse JSON/form payloads in the downstream handler.
                request._body = bytes(body)
                response = await asyncio.wait_for(
                    call_next(request), timeout=settings.request_timeout_seconds
                )
            except ApiError as error:
                response = error_response(request, error.code)
            except TimeoutError:
                logger.error("request timed out: %s %s", request.method, request.url.path)
                response = error_response(request, "REQUEST_TIMEOUT")
        # Every response, success or early-return error, carries the same headers (audit F-06).
        response.headers["X-Request-ID"] = request_id
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        # A JSON API never needs to run scripts or be framed (audit F-09). The interactive docs
        # (development only) load Swagger UI, so they are left without the CSP.
        if request.url.path not in DOCS_PATHS:
            response.headers.setdefault("Content-Security-Policy", API_CSP)
        if settings.is_production:
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )
        return response

    @application.middleware("http")
    async def count_events(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        # Status classes and route templates only, never raw paths (Dashboard doc 6.3, PF 26).
        try:
            response = await call_next(request)
        except Exception:
            # An unhandled exception becomes a 500 in Starlette's outermost handler, after this
            # middleware; count it here or the dashboard's 5xx numbers would miss real failures.
            _count_response(request, 500)
            raise
        _count_response(request, response.status_code)
        return response

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "Idempotency-Key", "Authorization", "X-CSRF-Token"],
        # A cross-origin client may read whether a write was replayed (R16) and how long to wait.
        expose_headers=["Idempotent-Replayed", "Retry-After"],
        allow_credentials=True,  # cookie sessions (R04); origins stay an explicit list, never "*"
        max_age=600,
    )
    application.include_router(router)
    application.include_router(destination_router)
    application.include_router(offline_router)
    application.include_router(ops_router)
    application.include_router(auth_router)
    application.include_router(admin_router)
    application.include_router(tour_admin_router)
    application.include_router(reports_router)
    application.include_router(public_reports_router)
    application.include_router(notification_admin_router)
    application.include_router(webhook_router)
    application.include_router(member_router)
    application.include_router(accounts_router)
    application.include_router(verification_router)
    application.include_router(tours_router)
    application.include_router(realtime_router)
    application.include_router(planner_router)
    application.include_router(trip_brief_router)
    application.include_router(planner_admin_router)
    application.include_router(ledgers_router)
    application.include_router(community_router)
    application.include_router(community_admin_router)
    application.include_router(push_router)
    mount_staff_site(application)  # the staff dashboard at its secret address, when STAFF_PATH and the bundle exist
    return application


app = create_app()

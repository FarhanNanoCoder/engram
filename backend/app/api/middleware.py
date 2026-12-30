import time
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import HTTPException, Request, Response
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers
from starlette.middleware.base import RequestResponseEndpoint
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import settings
from app.core.logging import get_logger

log = get_logger(__name__)
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
MB = 1024 * 1024
TOO_LARGE = "Request body is too large"


async def request_context(request: Request, call_next: RequestResponseEndpoint) -> Response:
    request_id = uuid4().hex
    started = time.perf_counter()
    response = await call_next(request)
    latency_ms = int((time.perf_counter() - started) * 1000)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Response-Time-ms"] = str(latency_ms)
    log.info(
        "http_request",
        extra={
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status": response.status_code,
            "latency_ms": latency_ms,
        },
    )
    return response


class OriginGuard:
    """Block cross-site writes: CORS alone does not stop a browser from sending them."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] in UNSAFE_METHODS:
            headers = Headers(scope=scope)
            origin = headers.get("origin")
            # same-origin (e.g. /docs) is allowed; TrustedHost has already vetted Host
            if (
                origin is not None
                and origin not in settings.cors_origins
                and urlsplit(origin).netloc != headers.get("host")
            ):
                response = JSONResponse({"detail": "Origin not allowed"}, status_code=403)
                return await response(scope, receive, send)
        await self.app(scope, receive, send)


class BodyLimit:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)
        upload = headers.get("content-type", "").lower().startswith("multipart/")
        limit = (settings.max_upload_mb + 1) * MB if upload else MB
        length = headers.get("content-length", "")
        if length.isdigit() and int(length) > limit:
            response = JSONResponse({"detail": TOO_LARGE}, status_code=413)
            return await response(scope, receive, send)

        received = 0

        async def limited() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                raise HTTPException(413, TOO_LARGE)
            return message

        await self.app(scope, limited, send)

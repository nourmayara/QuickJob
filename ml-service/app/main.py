from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager
from time import perf_counter

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from config import Settings
from routers.matching import router as matching_router
from routers.skills import router as skills_router
from routers.system import router as system_router
from services.runtime import Runtime

LOGGER = logging.getLogger("quickjob.ml")


def create_app(settings: Settings | None = None, runtime_factory=Runtime) -> FastAPI:
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.settings = settings
        app.state.runtime = runtime_factory(settings)
        await run_in_threadpool(app.state.runtime.load)
        yield

    app = FastAPI(
        title=settings.service_name,
        version=settings.service_version,
        description="Experimental internal API for QuickJob skill extraction and semantic matching. No automatic decisions.",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    @app.middleware("http")
    async def request_limits_and_logging(request: Request, call_next):
        request_id = uuid.uuid4().hex[:12]
        length = request.headers.get("content-length")
        if length:
            try:
                if int(length) > settings.max_request_bytes:
                    return JSONResponse(status_code=413, content={"detail": "Request body too large", "request_id": request_id})
            except ValueError:
                return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length", "request_id": request_id})
        started = perf_counter()
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Process-Time-Ms"] = f"{(perf_counter() - started) * 1000:.3f}"
        LOGGER.info("request method=%s path=%s status=%s", request.method, request.url.path, response.status_code)
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError):
        errors = []
        for error in exc.errors():
            sanitized = {key: error[key] for key in ("type", "loc", "msg") if key in error}
            errors.append(sanitized)
        return JSONResponse(status_code=422, content={"detail": errors})

    @app.exception_handler(Exception)
    async def unhandled_error(request: Request, exc: Exception):
        request_id = request.headers.get("X-Request-ID", uuid.uuid4().hex[:12])
        LOGGER.exception("unhandled request_id=%s type=%s", request_id, type(exc).__name__)
        return JSONResponse(status_code=500, content={"detail": "Internal server error", "request_id": request_id})

    app.include_router(system_router)
    app.include_router(skills_router)
    app.include_router(matching_router)
    return app


app = create_app()

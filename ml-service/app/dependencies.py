from __future__ import annotations

import secrets

from fastapi import Header, HTTPException, Request, status


def get_runtime(request: Request):
    runtime = request.app.state.runtime
    if not runtime.ready:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Models are not ready")
    return runtime


def require_internal_api_key(request: Request, x_internal_api_key: str | None = Header(default=None)) -> None:
    configured = request.app.state.settings.internal_api_key
    if not configured:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Internal authentication is not configured")
    if not x_internal_api_key or not secrets.compare_digest(configured, x_internal_api_key):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid internal API key")

from __future__ import annotations

from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool

from dependencies import get_runtime, require_internal_api_key
from schemas import SkillExtractRequest, SkillExtractResponse

router = APIRouter(prefix="/api/v1/skills", tags=["skills"], dependencies=[Depends(require_internal_api_key)])


@router.post("/extract", response_model=SkillExtractResponse)
async def extract(payload: SkillExtractRequest, runtime=Depends(get_runtime)) -> dict:
    return await run_in_threadpool(runtime.skill_service.extract, payload.text, payload.top_k)

from __future__ import annotations

from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool

from dependencies import get_runtime, require_internal_api_key
from schemas import CandidatesRequest, MatchingResponse, MissionsRequest, ReplacementsRequest

router = APIRouter(prefix="/api/v1/matching", tags=["matching"], dependencies=[Depends(require_internal_api_key)])


@router.post("/missions", response_model=MatchingResponse)
async def missions(payload: MissionsRequest, runtime=Depends(get_runtime)) -> dict:
    return await run_in_threadpool(runtime.matching_service.recommend_missions, payload)


@router.post("/candidates", response_model=MatchingResponse)
async def candidates(payload: CandidatesRequest, runtime=Depends(get_runtime)) -> dict:
    return await run_in_threadpool(runtime.matching_service.rank_candidates, payload, False)


@router.post("/replacements", response_model=MatchingResponse)
async def replacements(payload: ReplacementsRequest, runtime=Depends(get_runtime)) -> dict:
    return await run_in_threadpool(runtime.matching_service.rank_candidates, payload, True)

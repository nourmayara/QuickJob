from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from dependencies import require_internal_api_key
from schemas import HealthResponse, ModelInfo, ModelsResponse, ReadyResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["system"])
def health() -> dict:
    return {"status": "ok"}


@router.get("/ready", response_model=ReadyResponse, tags=["system"])
def ready(request: Request) -> dict:
    runtime = request.app.state.runtime
    return {
        "ready": runtime.ready,
        "status": runtime.status,
        "models": {
            "skill_extractor": bool(runtime.skill_service and runtime.skill_service.ready),
            "semantic_matcher": bool(runtime.matching_service and runtime.matching_service.ready),
        },
        "startup_ms": runtime.startup_ms,
        "load_error": runtime.load_error,
    }


@router.get("/api/v1/models", response_model=ModelsResponse, tags=["models"], dependencies=[Depends(require_internal_api_key)])
def models(request: Request) -> dict:
    runtime = request.app.state.runtime
    available = []
    if runtime.skill_service:
        artifact = runtime.skill_service.artifact
        available.append(ModelInfo(
            id="skill-extractor-model-1",
            version=str(artifact["catalog_version"]),
            architecture="TF-IDF + multilabel logistic regression",
            limits=["Experimental", "Human confirmation required", "French and Arabic gold evaluation pending"],
        ))
    if runtime.matching_service:
        available.append(ModelInfo(
            id="semantic-matcher-model-2",
            version="pretrained",
            architecture=runtime.matching_service.model_name + " + cosine similarity + hard eligibility filters",
            limits=["Experimental", "Similarity is not a success probability", "No automatic assignment", "128-token encoder limit"],
        ))
    return {"models": available}

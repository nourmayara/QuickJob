from __future__ import annotations

import sys
from pathlib import Path
from threading import RLock

import numpy as np

MODEL2_DIR = Path(__file__).resolve().parents[2] / "training" / "model2"
if str(MODEL2_DIR) not in sys.path:
    sys.path.insert(0, str(MODEL2_DIR))

from data_access import Experience, Mission, Worker  # noqa: E402
from eligibility import check_eligibility  # noqa: E402
from explain_matching import explain  # noqa: E402
from semantic_encoder import MODEL_NAME, SemanticEncoder  # noqa: E402


class MatchingService:
    model_name = MODEL_NAME

    def __init__(self, cache_path: Path, encoder_factory=SemanticEncoder):
        self.cache_path = cache_path
        self.encoder_factory = encoder_factory
        self.encoder = None
        self._lock = RLock()

    def load(self) -> None:
        self.encoder = self.encoder_factory(cache_path=self.cache_path)
        self.model_name = getattr(self.encoder, "name", MODEL_NAME)

    @property
    def ready(self) -> bool:
        return self.encoder is not None

    def warm_up(self) -> None:
        self._encode(["profil professionnel", "mission professionnelle", "مهارات مهنية"])

    def _encode(self, texts: list[str]) -> np.ndarray:
        if self.encoder is None:
            raise RuntimeError("Semantic model is not loaded")
        with self._lock:
            return self.encoder.encode(texts)

    @staticmethod
    def _worker(value) -> Worker:
        return Worker(
            id=value.id,
            city=value.city,
            suspended=value.suspended,
            recommendation_opt_in=value.recommendation_opt_in,
            skill_names=list(value.skills),
            skill_ids=list(value.skill_ids),
            preferences=list(value.preferences),
            experiences=[Experience(x.title, x.category, x.description) for x in value.experiences],
            availabilities=[(x.start_at, x.end_at, x.kind) for x in value.availabilities],
        )

    @staticmethod
    def _mission(value) -> Mission:
        return Mission(
            id=value.id,
            title=value.title,
            description=value.description,
            status=value.status,
            category=value.category,
            city=value.city,
            start_at=value.start_at,
            end_at=value.end_at,
            capacity=value.capacity,
            accepted_count=value.accepted_count,
            required_skills=list(value.required_skills),
            required_skill_ids=list(value.required_skill_ids),
            optional_skills=list(value.optional_skills),
            optional_skill_ids=list(value.optional_skill_ids),
        )

    @staticmethod
    def _engagements(value) -> list[tuple]:
        return [(x.start_at, x.end_at, x.status) for x in value.engagements]

    def recommend_missions(self, request) -> dict:
        worker = self._worker(request.worker)
        eligible, excluded = [], []
        for raw in request.missions:
            mission = self._mission(raw)
            check = check_eligibility(worker, mission, self._engagements(request.worker))
            if check.eligible:
                eligible.append((raw.id, mission, check))
            else:
                excluded.append({"item_id": raw.id, "reasons": check.reasons})
        return self._rank("missions", worker, eligible, excluded, request.top_k)

    def rank_candidates(self, request, replacement: bool = False) -> dict:
        mission = self._mission(request.mission)
        eligible, excluded = [], []
        cancelled_id = request.cancelled_worker_id if replacement else None
        for raw in request.candidates:
            worker = self._worker(raw)
            check = check_eligibility(worker, mission, self._engagements(raw), cancelled_id)
            if check.eligible:
                eligible.append((raw.id, worker, check))
            else:
                excluded.append({"item_id": raw.id, "reasons": check.reasons})
        scenario = "replacements" if replacement else "candidates"
        return self._rank(scenario, mission, eligible, excluded, request.top_k)

    def _rank(self, scenario: str, query, eligible: list[tuple], excluded: list[dict], top_k: int) -> dict:
        results = []
        if eligible:
            query_text = query.text()
            target_texts = [target.text() for _, target, _ in eligible]
            vectors = self._encode([query_text, *target_texts])
            scores = vectors[1:] @ vectors[0]
            ordered = sorted(zip(eligible, scores), key=lambda value: float(value[1]), reverse=True)
            for rank, ((item_id, target, check), score) in enumerate(ordered[:top_k], 1):
                worker, mission = (query, target) if scenario == "missions" else (target, query)
                explanation = explain(worker, mission, float(score), check.availability_compatible, "semantic")
                results.append({
                    "rank": rank,
                    "item_id": item_id,
                    "similarity_score": round(float(score), 6),
                    "explanation": explanation,
                })
        return {
            "scenario": scenario,
            "model": self.model_name,
            "score_semantics": "cosine similarity; not a success probability",
            "results": results,
            "excluded": excluded,
            "automatic_assignment": False,
        }

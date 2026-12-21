from __future__ import annotations

from pathlib import Path
from threading import RLock

import joblib


class SkillExtractionService:
    def __init__(self, artifact_path: Path):
        self.artifact_path = artifact_path
        self.artifact = None
        self._lock = RLock()

    def load(self) -> None:
        self.artifact = joblib.load(self.artifact_path)

    @property
    def ready(self) -> bool:
        return self.artifact is not None

    def warm_up(self) -> None:
        self.extract("Expérience professionnelle", 1)

    def extract(self, text: str, top_k: int) -> dict:
        if self.artifact is None:
            raise RuntimeError("Skill extraction model is not loaded")
        with self._lock:
            scores = self.artifact["pipeline"].predict_proba([text])[0]
        threshold = float(self.artifact["threshold"])
        ranked = sorted(zip(self.artifact["classes"], scores), key=lambda item: item[1], reverse=True)
        selected = [item for item in ranked if float(item[1]) >= threshold][:top_k]

        def item(skill_id, score):
            return {
                "skill_id": str(skill_id),
                "name": self.artifact["skill_names"][skill_id],
                "suggestion_score": round(float(score), 6),
                "above_threshold": bool(float(score) >= threshold),
            }

        return {
            "threshold": threshold,
            "skills": [item(*entry) for entry in selected],
            "top_candidates": [item(*entry) for entry in ranked[:top_k]],
            "catalog_version": self.artifact["catalog_version"],
            "score_semantics": "uncalibrated suggestion score; not a success probability",
            "human_confirmation_required": True,
            "warning": self.artifact["language_warning"] + " French and Arabic predictions are unvalidated.",
        }

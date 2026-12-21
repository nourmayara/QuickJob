from __future__ import annotations

from dataclasses import dataclass, field
from time import perf_counter
from threading import Lock
from typing import TYPE_CHECKING, Any

from config import Settings
from services.memory_logging import log_memory

if TYPE_CHECKING:
    from services.matching_service import MatchingService
    from services.skill_service import SkillExtractionService


@dataclass
class Runtime:
    settings: Settings
    skill_service: SkillExtractionService | Any | None = None
    matching_service: MatchingService | Any | None = None
    startup_ms: float | None = None
    load_count: int = 0
    loading: bool = False
    load_error: str | None = None
    _load_lock: Lock = field(default_factory=Lock, repr=False)

    def load(self) -> None:
        with self._load_lock:
            if self.load_count or self.loading:
                return
            self.loading = True
            self.load_error = None
            started = perf_counter()
            try:
                if self.settings.ml1_enabled:
                    from services.skill_service import SkillExtractionService

                    self.skill_service = SkillExtractionService(self.settings.model1_artifact)
                    self.skill_service.load()
                    self.skill_service.warm_up()
                if self.settings.ml2_enabled:
                    from services.matching_service import MatchingService
                    if self.settings.model2_encoder_backend == "granite_onnx":
                        from services.granite_onnx_encoder import GraniteOnnxEncoder

                        self.matching_service = MatchingService(
                            self.settings.model2_granite_cache,
                            encoder_factory=lambda cache_path: GraniteOnnxEncoder(
                                self.settings.model2_onnx_model,
                                self.settings.model2_onnx_tokenizer,
                                cache_path,
                            ),
                        )
                    elif self.settings.model2_encoder_backend == "sentence_transformer":
                        self.matching_service = MatchingService(self.settings.model2_cache)
                    else:
                        raise ValueError("Unsupported ML2_ENCODER_BACKEND")
                    self.matching_service.load()
                    self.matching_service.warm_up()
                self.load_count = 1
                self.startup_ms = round((perf_counter() - started) * 1000, 3)
                log_memory("model_loaded")
            except Exception as error:
                self.load_error = type(error).__name__
                raise
            finally:
                self.loading = False

    @property
    def ready(self) -> bool:
        ml1_ready = not self.settings.ml1_enabled or bool(self.skill_service and self.skill_service.ready)
        ml2_ready = not self.settings.ml2_enabled or bool(self.matching_service and self.matching_service.ready)
        return ml1_ready and ml2_ready

    @property
    def status(self) -> str:
        if self.ready:
            return "ready"
        if self.loading:
            return "loading"
        return "error" if self.load_error else "starting"

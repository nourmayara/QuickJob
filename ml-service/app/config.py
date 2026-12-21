from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
ML_SERVICE_DIR = APP_DIR.parent
TRAINING_DIR = ML_SERVICE_DIR / "training"


@dataclass(frozen=True)
class Settings:
    service_name: str = "QuickJob ML Service"
    service_version: str = "0.1.0"
    host: str = "127.0.0.1"
    port: int = 8000
    internal_api_key: str = ""
    max_request_bytes: int = 1_000_000
    max_top_k: int = 20
    model1_artifact: Path = TRAINING_DIR / "model1" / "artifacts" / "skill_extractor_tfidf.joblib"
    model2_cache: Path = TRAINING_DIR / "model2" / "artifacts" / "semantic_embedding_cache.json"
    model2_granite_cache: Path = TRAINING_DIR / "model2" / "artifacts" / "granite_embedding_cache.json"
    model2_encoder_backend: str = "sentence_transformer"
    model2_onnx_model: Path = ML_SERVICE_DIR / "models" / "granite-embedding-97m-multilingual-r2" / "model_int8.onnx"
    model2_onnx_tokenizer: Path = ML_SERVICE_DIR / "models" / "granite-embedding-97m-multilingual-r2" / "tokenizer.json"
    ml1_enabled: bool = False
    ml2_enabled: bool = False

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            host=os.getenv("ML_HOST", "127.0.0.1"),
            port=int(os.getenv("ML_PORT", "8000")),
            internal_api_key=os.getenv("ML_INTERNAL_API_KEY", ""),
            max_request_bytes=int(os.getenv("ML_MAX_REQUEST_BYTES", "1000000")),
            max_top_k=int(os.getenv("ML_MAX_TOP_K", "20")),
            model1_artifact=Path(os.getenv("ML_MODEL1_ARTIFACT", str(cls.model1_artifact))),
            model2_cache=Path(os.getenv("ML_MODEL2_CACHE", str(cls.model2_cache))),
            model2_granite_cache=Path(os.getenv("ML_MODEL2_GRANITE_CACHE", str(cls.model2_granite_cache))),
            model2_encoder_backend=os.getenv("ML2_ENCODER_BACKEND", "sentence_transformer").strip().lower(),
            model2_onnx_model=Path(os.getenv("ML2_ONNX_MODEL", str(cls.model2_onnx_model))),
            model2_onnx_tokenizer=Path(os.getenv("ML2_ONNX_TOKENIZER", str(cls.model2_onnx_tokenizer))),
            ml1_enabled=os.getenv("ML1_ENABLED", "false").strip().lower() == "true",
            ml2_enabled=os.getenv("ML2_ENABLED", "false").strip().lower() == "true",
        )

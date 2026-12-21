"""Granite multilingual embeddings through ONNX Runtime CPU only."""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
from pathlib import Path
from threading import Lock

import numpy as np

MODEL_NAME = "ibm-granite/granite-embedding-97m-multilingual-r2-int8"


class GraniteOnnxEncoder:
    name = MODEL_NAME

    def __init__(self, model_path: Path, tokenizer_path: Path, cache_path: Path | None = None):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        if not model_path.is_file() or not tokenizer_path.is_file():
            raise FileNotFoundError("Granite ONNX model or tokenizer is missing")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        options.enable_cpu_mem_arena = True
        self.session = ort.InferenceSession(str(model_path), sess_options=options, providers=["CPUExecutionProvider"])
        self.tokenizer = Tokenizer.from_file(str(tokenizer_path))
        self.cache_path = cache_path
        self.cache = self._load_cache()
        self._cache_lock = Lock()

    @staticmethod
    def _key(text: str) -> str:
        return hashlib.sha256(f"{MODEL_NAME}\0{text}".encode()).hexdigest()

    def _load_cache(self) -> dict[str, list[float]]:
        if self.cache_path and self.cache_path.is_file():
            return json.loads(self.cache_path.read_text(encoding="utf-8"))
        return {}

    def _save_cache(self) -> None:
        if not self.cache_path:
            return
        self.cache_path.parent.mkdir(parents=True, exist_ok=True)
        descriptor, temporary = tempfile.mkstemp(dir=self.cache_path.parent, suffix=".tmp")
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
                json.dump(self.cache, handle, separators=(",", ":"))
            os.replace(temporary, self.cache_path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def _infer(self, texts: list[str]) -> np.ndarray:
        encoded = self.tokenizer.encode_batch(texts)
        length = min(128, max(len(item.ids) for item in encoded))
        input_ids, attention_mask = [], []
        for item in encoded:
            ids = item.ids[:length]
            padding = length - len(ids)
            input_ids.append(ids + [0] * padding)
            attention_mask.append([1] * len(ids) + [0] * padding)
        hidden = self.session.run(None, {
            "input_ids": np.asarray(input_ids, dtype="int64"),
            "attention_mask": np.asarray(attention_mask, dtype="int64"),
        })[0]
        vectors = hidden[:, 0, :].astype("float32")
        return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)

    def encode(self, texts: list[str], **_: object) -> np.ndarray:
        keys = [self._key(text) for text in texts]
        missing = [(key, text) for key, text in zip(keys, texts) if key not in self.cache]
        if missing:
            vectors = self._infer([text for _, text in missing])
            with self._cache_lock:
                for (key, _), vector in zip(missing, vectors):
                    self.cache[key] = vector.tolist()
                self._save_cache()
        matrix = np.asarray([self.cache[key] for key in keys], dtype="float32")
        return matrix / np.maximum(np.linalg.norm(matrix, axis=1, keepdims=True), 1e-12)

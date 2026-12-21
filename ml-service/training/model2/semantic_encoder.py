"""CPU Sentence Transformer encoder with a text-free persistent cache."""

from __future__ import annotations
import hashlib
import json
import os
import tempfile
from pathlib import Path
import numpy as np

MODEL_NAME="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"

class SemanticEncoder:
    name=MODEL_NAME
    def __init__(self,cache_path:Path|None=None,model_name:str=MODEL_NAME):
        from sentence_transformers import SentenceTransformer
        self.model_name=model_name
        try:self.model=SentenceTransformer(model_name,device="cpu",local_files_only=True)
        except OSError:self.model=SentenceTransformer(model_name,device="cpu")
        self.cache_path=cache_path;self.cache=self._load_cache()
    def _key(self,text:str)->str:return hashlib.sha256(f"{self.model_name}\0{text}".encode()).hexdigest()
    def _load_cache(self):
        if self.cache_path and self.cache_path.exists(): return json.loads(self.cache_path.read_text(encoding="utf-8"))
        return {}
    def _save(self):
        if not self.cache_path:return
        self.cache_path.parent.mkdir(parents=True,exist_ok=True)
        fd,temp=tempfile.mkstemp(dir=self.cache_path.parent,suffix=".tmp")
        try:
            with os.fdopen(fd,"w",encoding="utf-8") as handle:json.dump(self.cache,handle,separators=(",",":"))
            os.replace(temp,self.cache_path)
        finally:
            if os.path.exists(temp):os.unlink(temp)
    def encode(self,texts:list[str],**_:object)->np.ndarray:
        keys=[self._key(x) for x in texts];missing=[(k,x) for k,x in zip(keys,texts) if k not in self.cache]
        if missing:
            vectors=self.model.encode([x for _,x in missing],batch_size=32,show_progress_bar=False,normalize_embeddings=True,convert_to_numpy=True)
            for (key,_),vector in zip(missing,vectors):self.cache[key]=vector.astype("float32").tolist()
            self._save()
        matrix=np.asarray([self.cache[key] for key in keys],dtype="float32")
        norms=np.linalg.norm(matrix,axis=1,keepdims=True);return matrix/np.maximum(norms,1e-12)

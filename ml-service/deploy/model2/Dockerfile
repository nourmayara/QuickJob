FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    ML1_ENABLED=false \
    ML2_ENABLED=true \
    ML2_ENCODER_BACKEND=granite_onnx \
    ML_HOST=0.0.0.0 \
    ML_PORT=8080

WORKDIR /srv/quickjob-ml

COPY ml-service/deploy/model2/requirements.txt /tmp/requirements.txt
RUN pip install -r /tmp/requirements.txt

COPY ml-service/app/ ./app/
COPY ml-service/training/model2/ ./training/model2/

ARG GRANITE_REVISION=536a9f241cb3f02a9c5995a1e708c784bd274859
RUN mkdir -p /srv/quickjob-ml/models/granite-embedding-97m-multilingual-r2 \
    && python -c "from pathlib import Path; from urllib.request import urlretrieve; base='https://huggingface.co/onnx-community/granite-embedding-97m-multilingual-r2-ONNX/resolve/${GRANITE_REVISION}'; out=Path('/srv/quickjob-ml/models/granite-embedding-97m-multilingual-r2'); [(urlretrieve(f'{base}/{remote}', out/local)) for remote,local in [('onnx/model_int8.onnx','model_int8.onnx'),('tokenizer.json','tokenizer.json')]]"

RUN useradd --create-home --uid 10001 quickjob \
    && mkdir -p /srv/quickjob-ml/runtime-cache \
    && chown -R quickjob:quickjob /srv/quickjob-ml

ENV ML2_ONNX_MODEL=/srv/quickjob-ml/models/granite-embedding-97m-multilingual-r2/model_int8.onnx \
    ML2_ONNX_TOKENIZER=/srv/quickjob-ml/models/granite-embedding-97m-multilingual-r2/tokenizer.json \
    ML_MODEL2_GRANITE_CACHE=/srv/quickjob-ml/runtime-cache/granite_embedding_cache.json \
    PYTHONPATH=/srv/quickjob-ml/app:/srv/quickjob-ml/training/model2

WORKDIR /srv/quickjob-ml/app
USER quickjob
EXPOSE 8080

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8080} --workers 1"]

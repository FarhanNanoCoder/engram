FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 TIKTOKEN_CACHE_DIR=/opt/tiktoken

ARG INSTALL_DEV=false

WORKDIR /app

COPY requirements.txt requirements-dev.txt ./
RUN if [ "$INSTALL_DEV" = "true" ]; then pip install -r requirements-dev.txt; else pip install -r requirements.txt; fi
RUN python -c "import tiktoken; tiktoken.get_encoding('cl100k_base')" && chmod -R a+r /opt/tiktoken

RUN useradd --create-home app && mkdir -p /data/uploads && chown -R app:app /data

COPY --chown=app:app . .

USER app
EXPOSE 8000
CMD ["scripts/entrypoint.sh"]

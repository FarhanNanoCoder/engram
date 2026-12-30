PYTHON ?= python3.12
PY := .venv/bin/python

.PHONY: help install infra run worker migrate migration test eval seed lint format
.DEFAULT_GOAL := help

help: ## Show targets
	@grep -E '^[a-z]+:.*##' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  %-10s %s\n", $$1, $$2}'

install: ## Create venv and install dependencies
	$(PYTHON) -m venv --clear .venv
	$(PY) -m pip install -r requirements-dev.txt

infra: ## Start Postgres and Qdrant in docker
	docker compose -f ../docker-compose.yml up -d postgres qdrant

run: ## Run the API with reload
	$(PY) -m uvicorn app.main:app --reload --port 8000

worker: ## Run the ingestion worker
	$(PY) -m app.workers.ingestion_worker

migrate: ## Apply database migrations
	$(PY) -m alembic upgrade head

migration: ## Autogenerate a migration (m=message)
	$(PY) -m alembic revision --autogenerate -m "$(m)"

test: ## Run unit tests
	$(PY) -m pytest tests/unit

eval: ## Run retrieval evaluation
	$(PY) -m tests.evaluation.run_eval

seed: ## Index sample documents
	$(PY) scripts/seed.py

lint: ## Lint
	$(PY) -m ruff check .

format: ## Format
	$(PY) -m ruff format .

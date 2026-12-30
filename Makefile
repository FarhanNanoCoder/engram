COMPOSE := docker compose
PROD := $(COMPOSE) -f docker-compose.yml -f docker-compose.prod.yml

OLLAMA_CHAT_MODEL ?= qwen3:30b-a3b
OLLAMA_EMBED_MODEL ?= qwen3-embedding:0.6b

.PHONY: help setup models ollama dev up down logs ps restart migrate seed eval test shell prod prod-down clean

help:
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-12s %s\n", $$1, $$2}'

setup: ## Create backend/.env from the example
	@test -f backend/.env || sed "s/^SECRET_KEY=change-me/SECRET_KEY=$$(openssl rand -hex 32)/" backend/.env.example > backend/.env
	@echo "backend/.env ready (OpenRouter key can be added from the Settings page)"

models: ## Pull the default local Ollama models
	ollama pull $(OLLAMA_EMBED_MODEL)
	ollama pull $(OLLAMA_CHAT_MODEL)

ollama: ## Start Ollama on the host if it is not running
	@pgrep -x ollama >/dev/null || (nohup ollama serve >/tmp/ollama.log 2>&1 &) && echo "ollama running"

dev: setup ollama ## Build and run the full stack in the foreground
	$(COMPOSE) up --build

up: setup ollama ## Run the full stack in the background
	$(COMPOSE) up --build -d

down: ## Stop the stack
	$(COMPOSE) down

logs: ## Tail logs
	$(COMPOSE) logs -f

ps: ## Show service status
	$(COMPOSE) ps

restart: ## Restart api and worker
	$(COMPOSE) restart backend worker

migrate: ## Apply database migrations
	$(COMPOSE) exec backend alembic upgrade head

seed: ## Index sample documents
	$(COMPOSE) exec backend python scripts/seed.py

eval: ## Run retrieval evaluation
	$(COMPOSE) exec backend python -m tests.evaluation.run_eval

test: ## Run backend unit tests and frontend checks
	$(COMPOSE) run --rm --no-deps backend pytest tests/unit
	$(MAKE) -C frontend typecheck lint

shell: ## Open a shell in the backend container
	$(COMPOSE) exec backend bash

prod: setup ## Run the production build (frontend on :3000)
	$(PROD) up --build -d

prod-down: ## Stop the production stack
	$(PROD) down

clean: ## Stop the stack and remove volumes
	$(COMPOSE) down -v

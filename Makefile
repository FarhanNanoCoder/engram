COMPOSE := docker compose
PROD := $(COMPOSE) -f docker-compose.yml -f docker-compose.prod.yml

ENV_VALUE = $(shell sed -n 's/^$(1)=//p' backend/.env 2>/dev/null | tail -1)
OLLAMA_CHAT_MODEL ?= $(or $(call ENV_VALUE,OLLAMA_CHAT_MODEL),qwen3:30b-a3b)
OLLAMA_EMBED_MODEL ?= $(or $(call ENV_VALUE,EMBEDDING_MODEL),qwen3-embedding:0.6b)
TITLE_MODEL ?= $(or $(call ENV_VALUE,TITLE_MODEL),qwen3:0.6b)
MEMORY_MODEL ?= $(or $(call ENV_VALUE,MEMORY_MODEL),qwen3:1.7b)
OLLAMA_URL := http://localhost:11434/api/version
HOST_MEMORY_GB ?= $(shell (sysctl -n hw.memsize 2>/dev/null || awk '/MemTotal/ {print $$2 * 1024}' /proc/meminfo 2>/dev/null) | awk '{printf "%.1f", $$1 / 1073741824}')
export HOST_MEMORY_GB

.PHONY: help setup models ollama ollama-stop dev stop logs ps restart migrate seed eval eval-memory test shell sim prod prod-down clean

help:
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-12s %s\n", $$1, $$2}'

setup: ## Create backend/.env from the example
	@test -f backend/.env || sed "s/^SECRET_KEY=change-me/SECRET_KEY=$$(openssl rand -hex 32)/" backend/.env.example > backend/.env
	@echo "backend/.env ready (OpenRouter key can be added from the Settings page)"

models: ## Pull the default local Ollama models
	ollama pull $(OLLAMA_EMBED_MODEL)
	ollama pull $(OLLAMA_CHAT_MODEL)
	ollama pull $(TITLE_MODEL)
	ollama pull $(MEMORY_MODEL)

ollama: ## Start Ollama on the host if it is not running
	@command -v ollama >/dev/null || { echo "ollama is not installed - https://ollama.com/download"; exit 1; }
	@curl -sf -m 2 $(OLLAMA_URL) >/dev/null || { \
		ctx=$$(sed -n 's/^OLLAMA_CONTEXT_LENGTH=\([0-9]*\).*/\1/p' backend/.env 2>/dev/null); \
		keep=$$(sed -n 's/^OLLAMA_KEEP_ALIVE=\([^ #]*\).*/\1/p' backend/.env 2>/dev/null); \
		OLLAMA_CONTEXT_LENGTH=$${ctx:-32768} OLLAMA_KEEP_ALIVE=$${keep:-2m} nohup ollama serve >/tmp/ollama.log 2>&1 & }
	@for i in 1 2 3 4 5 6 7 8 9 10; do \
		curl -sf -m 1 $(OLLAMA_URL) >/dev/null && { echo "ollama running"; exit 0; }; sleep 1; \
	done; echo "ollama is not reachable on :11434 - see /tmp/ollama.log"; exit 1

ollama-stop: ## Unload every loaded Ollama model and quit the Ollama server
	@-command -v ollama >/dev/null && curl -sf -m 2 $(OLLAMA_URL) >/dev/null && \
		ollama ps | awk 'NR>1 {print $$1}' | xargs -n1 ollama stop 2>/dev/null; true
	@-pkill -x ollama 2>/dev/null; pkill -f "ollama serve" 2>/dev/null; pkill -x Ollama 2>/dev/null; true
	@sleep 1; curl -sf -m 1 $(OLLAMA_URL) >/dev/null && echo "ollama still running - quit the Ollama app manually" || echo "ollama stopped, models released"

dev: setup ollama ## Build and start the stack in the background, then print URLs
	@echo "Starting Engram..."
	@$(COMPOSE) --progress quiet up --build -d --wait --renew-anon-volumes || { echo "Startup failed - run 'make logs'"; exit 1; }
	@echo ""
	@echo "  Frontend   http://localhost:5173"
	@echo "  API docs   http://localhost:8000/docs"
	@echo "  Qdrant     http://localhost:6333/dashboard"
	@echo ""
	@echo "  make logs  follow logs   |   make stop  stop everything"

stop: ## Stop all services and unload local models from memory
	@$(PROD) --progress quiet down --remove-orphans
	@-pkill -f "$(CURDIR)/frontend/node_modules/.bin/vite" 2>/dev/null; true
	@-ollama stop $(OLLAMA_CHAT_MODEL) 2>/dev/null; ollama stop $(OLLAMA_EMBED_MODEL) 2>/dev/null; true
	@echo "Engram stopped"

logs: ## Tail logs
	$(COMPOSE) logs -f

ps: ## Show service status
	$(COMPOSE) ps

restart: ## Restart api and worker (worker has no hot reload)
	$(COMPOSE) restart backend worker

migrate: ## Apply database migrations
	$(COMPOSE) exec backend alembic upgrade head

seed: ## Index sample documents
	$(COMPOSE) exec backend python scripts/seed.py

eval: ## Run retrieval evaluation
	$(COMPOSE) exec backend python -m tests.evaluation.run_eval

eval-memory: ## Compare long-chat recall: last-10 window vs thread memory
	$(COMPOSE) exec backend python -m tests.evaluation.thread_recall

test: setup ## Run backend unit tests and frontend checks (in docker)
	$(COMPOSE) run --rm --build --no-deps backend pytest tests/unit
	$(COMPOSE) run --rm --build --no-deps frontend sh -c "npm run typecheck && npm run lint && npm test"

shell: ## Open a shell in the backend container
	$(COMPOSE) exec backend bash

sim: ## Run the architecture simulation on :5174
	$(MAKE) -C architecture-simulation dev

prod: setup ## Run the production build (frontend on :3000)
	$(PROD) up --build -d

prod-down: ## Stop the production stack
	$(PROD) down

clean: ## Stop the stack and remove volumes
	$(COMPOSE) down -v

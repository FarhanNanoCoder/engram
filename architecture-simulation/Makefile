.PHONY: help install dev build preview lint typecheck test

help:
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-12s %s\n", $$1, $$2}'

node_modules: package.json
	npm install
	@touch node_modules

install: node_modules ## Install dependencies

dev: node_modules ## Start the simulation on http://localhost:5174
	npm run dev

build: node_modules ## Production build into dist/
	npm run build

preview: build ## Serve the production build
	npm run preview

lint: node_modules ## ESLint
	npm run lint

typecheck: node_modules ## TypeScript check
	npm run typecheck

test: node_modules ## Engine tests
	npm test

.DEFAULT_GOAL := help
.PHONY: install dev build preview lint typecheck test clean help

install:
	npm ci

dev:
	npm run dev

build:
	npm run build

preview:
	npm run preview

lint:
	npm run lint

typecheck:
	npm run typecheck

test:
	npm test

clean:
	rm -rf dist node_modules *.tsbuildinfo

help:
	@echo "install  dev  build  preview  lint  typecheck  test  clean"

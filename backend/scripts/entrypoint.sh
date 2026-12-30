#!/bin/sh
set -e

alembic upgrade head

case "${APP_ENV:-dev}" in
  dev|local) reload="--reload" ;;
  *) reload="" ;;
esac

exec uvicorn app.main:app --host 0.0.0.0 --port 8000 $reload

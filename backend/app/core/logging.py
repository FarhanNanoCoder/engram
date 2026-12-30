import json
import logging
import sys
from datetime import UTC, datetime

from app.core.config import settings

_STANDARD_ATTRS = set(vars(logging.makeLogRecord({}))) | {"message", "asctime", "color_message"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "event": record.getMessage(),
            **{k: v for k, v in vars(record).items() if k not in _STANDARD_ATTRS},
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def configure_logging() -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=settings.log_level.upper(), handlers=[handler], force=True)

    for name in ("uvicorn", "uvicorn.error"):
        logger = logging.getLogger(name)
        logger.handlers.clear()
        logger.propagate = True
    # requests are logged by our own middleware
    logging.getLogger("uvicorn.access").disabled = True
    # these log request URLs, which can carry tokens
    for name in ("httpx", "httpx2", "httpcore", "httpcore2", "mcp", "client"):
        logging.getLogger(name).setLevel(logging.WARNING)
    if settings.weak_secret_key:
        get_logger(__name__).warning("weak_secret_key: set a random SECRET_KEY of 32+ characters")


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)

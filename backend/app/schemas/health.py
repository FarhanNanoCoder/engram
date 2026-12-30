from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["ok", "error"]
    qdrant: Literal["ok", "error"]
    ollama: Literal["ok", "error"]

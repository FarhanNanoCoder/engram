import re
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, HttpUrl, StringConstraints, TypeAdapter

from app.db.models import McpStatus, McpTransport

HEADER_NAME = re.compile(r"[!#$%&'*+.^_`|~0-9A-Za-z-]+")


def _http_url(value: str) -> str:
    TypeAdapter(HttpUrl).validate_python(value)
    return value


def _headers(value: dict[str, str]) -> dict[str, str]:
    # httpx echoes an illegal value in its exception, so reject it here without repeating it
    for name, content in value.items():
        if not HEADER_NAME.fullmatch(name):
            raise ValueError("invalid header name")
        if not (content.isascii() and content.isprintable()) or content != content.strip():
            raise ValueError(f"invalid value for header {name}")
    return value


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
Url = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=2048), AfterValidator(_http_url)
]
Headers = Annotated[dict[str, str], Field(max_length=20), AfterValidator(_headers)]


class McpServerCreate(BaseModel):
    name: Name
    url: Url
    transport: McpTransport = McpTransport.STREAMABLE_HTTP
    headers: Headers = Field(default_factory=dict, repr=False)
    enabled: bool = True


class McpServerUpdate(BaseModel):
    name: Name | None = None
    url: Url | None = None
    transport: McpTransport | None = None
    headers: Headers | None = Field(None, repr=False)
    enabled: bool | None = None
    disabled_tools: list[str] | None = None


class McpToolOut(BaseModel):
    name: str
    description: str
    input_schema: dict[str, Any]
    enabled: bool
    exposed_name: str


class McpServerOut(BaseModel):
    id: UUID
    name: str
    url: str
    transport: McpTransport
    enabled: bool
    status: McpStatus
    last_error: str | None
    last_checked_at: datetime | None
    auth_type: Literal["none", "header", "oauth"]
    header_names: list[str]
    tools: list[McpToolOut]
    created_at: datetime
    updated_at: datetime


class McpOAuthStart(BaseModel):
    authorization_url: str

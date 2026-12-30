from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, SecretStr


class ProviderCredentialIn(BaseModel):
    api_key: SecretStr = Field(min_length=8, max_length=500)


class ProviderCredentialOut(BaseModel):
    provider: Literal["openrouter"]
    configured: bool
    source: Literal["database", "env"] | None
    api_key_preview: str | None
    updated_at: datetime | None

import json

from app.core.crypto import decrypt, encrypt
from app.core.exceptions import UpstreamError


def seal(headers: dict[str, str]) -> str | None:
    return encrypt(json.dumps(headers)) if headers else None


def unseal(token: str | None) -> dict[str, str]:
    if token is None:
        return {}
    if (value := decrypt(token)) is None:
        raise UpstreamError("Stored headers could not be decrypted; re-enter them")
    return json.loads(value)

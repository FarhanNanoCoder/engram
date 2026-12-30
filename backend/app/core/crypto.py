from base64 import urlsafe_b64encode
from hashlib import sha256

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings
from app.core.logging import get_logger

log = get_logger(__name__)


def _fernet() -> Fernet:
    return Fernet(
        urlsafe_b64encode(sha256(settings.secret_key.get_secret_value().encode()).digest())
    )


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(token: str) -> str | None:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        log.warning("secret_decryption_failed")
        return None

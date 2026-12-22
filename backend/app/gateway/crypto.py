"""Application-layer AES-256-GCM authenticated field encryption for clinical PII at rest (P3-1)."""
from __future__ import annotations

import base64
import hashlib
import logging
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes
from sqlalchemy import String, Text
from sqlalchemy.types import TypeDecorator

from app.config import settings

logger = logging.getLogger("opencha.crypto")

ENC_PREFIX = "enc:v1:"
_NONCE_LEN = 12


def _derive_aes256_key() -> bytes:
    """Derive a 32-byte AES-256 key from OPENCHA_DATA_ENCRYPTION_KEY (or HKDF-isolated fallback)."""
    raw_cfg = (settings.data_encryption_key or "").strip()
    if raw_cfg:
        # Support 32-byte urlsafe/standard base64 or 64-char hex directly
        try:
            decoded = base64.urlsafe_b64decode(raw_cfg + "=" * (-len(raw_cfg) % 4))
            if len(decoded) == 32:
                return decoded
        except Exception:
            pass
        try:
            decoded_hex = bytes.fromhex(raw_cfg)
            if len(decoded_hex) == 32:
                return decoded_hex
        except ValueError:
            pass
        # Arbitrary passphrase -> HKDF-SHA256 to 32 bytes
        ikm = raw_cfg.encode("utf-8")
    else:
        if not settings.dev_fallback:
            logger.warning(
                "OPENCHA_DATA_ENCRYPTION_KEY not explicitly set; deriving isolated AES-256 key via HKDF. "
                "Set a dedicated 32-byte OPENCHA_DATA_ENCRYPTION_KEY in production."
            )
        ikm = hashlib.sha256(f"opencha-hkdf-seed:{settings.jwt_secret}".encode("utf-8")).digest()

    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b"opencha-cn-pii-at-rest-v1",
        info=b"aes-256-gcm-field-encryption",
    )
    return hkdf.derive(ikm)


_AES_KEY = _derive_aes256_key()
_AESGCM = AESGCM(_AES_KEY)


def is_encrypted(value: str | None) -> bool:
    return isinstance(value, str) and value.startswith(ENC_PREFIX)


def encrypt_field(value: str | None) -> str | None:
    """Encrypt plaintext string into authenticated `enc:v1:<b64(nonce+ct+tag)>` format (idempotent)."""
    if value is None or value == "":
        return value
    if is_encrypted(value):
        return value
    nonce = os.urandom(_NONCE_LEN)
    ct = _AESGCM.encrypt(nonce, value.encode("utf-8"), None)
    token = base64.urlsafe_b64encode(nonce + ct).decode("ascii")
    return f"{ENC_PREFIX}{token}"


def decrypt_field(value: str | None) -> str | None:
    """Decrypt `enc:v1:...` ciphertext; transparently returns legacy plaintext for zero-downtime migration."""
    if value is None or value == "":
        return value
    if not is_encrypted(value):
        return value
    b64_payload = value[len(ENC_PREFIX) :]
    try:
        raw = base64.urlsafe_b64decode(b64_payload.encode("ascii"))
        nonce, ct = raw[:_NONCE_LEN], raw[_NONCE_LEN:]
        plain = _AESGCM.decrypt(nonce, ct, None)
        return plain.decode("utf-8")
    except Exception as exc:
        logger.error("AES-256-GCM field decryption failed: %s", type(exc).__name__)
        raise ValueError("敏感字段解密失败：密钥不匹配或密文已被篡改") from exc


class EncryptedString(TypeDecorator):
    """Transparent AES-256-GCM encrypted VARCHAR column for structured PII (phone, id_card, medical_card_no)."""

    impl = String
    cache_ok = True

    def __init__(self, length: int = 256, **kwargs):
        super().__init__(length=length, **kwargs)

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return encrypt_field(str(value))

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return decrypt_field(str(value))


class EncryptedText(TypeDecorator):
    """Transparent AES-256-GCM encrypted TEXT column for clinical chat history content."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return encrypt_field(str(value))

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return decrypt_field(str(value))

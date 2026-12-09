"""Local PII Privacy Sanitizer with per-request reversible mapping & Fail-Closed guard (C06 / UC_08 / QA_04)."""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field


@dataclass
class SanitizeResult:
    sanitized_text: str
    mapping: dict[str, str] = field(default_factory=dict)  # placeholder -> original (request-scoped RAM only)
    entities: list[str] = field(default_factory=list)
    masked_count: int = 0
    latency_ms: int = 0
    fail_closed_triggered: bool = False


class PIISanitizer:
    """Detects and masks sensitive personal health identifiers before outbound LLM calls."""

    _ID_CARD_RE = re.compile(r"(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)")
    _PHONE_RE = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")
    _EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
    _MED_CARD_RE = re.compile(r"(?<![A-Za-z0-9])(?:YB|MR|EHR|CARD)[- ]?\d{6,12}(?![A-Za-z0-9])", re.IGNORECASE)
    _NAME_INTRO_RE = re.compile(r"(?:我叫|患者(?:姓名)?[是为：:]|本人(?:叫|是))([\u4e00-\u9fa5]{2,4})")
    _ADDRESS_RE = re.compile(
        r"[\u4e00-\u9fa5]{2,8}(?:省|市|区|县)[\u4e00-\u9fa5]{1,12}(?:路|街|大道|巷|小区|苑|号院)[\u4e00-\u9fa5\d\-号栋单元室]{0,16}"
    )

    def sanitize(self, text: str, known_names: list[str] | None = None) -> SanitizeResult:
        t0 = time.perf_counter()
        mapping: dict[str, str] = {}
        entities: list[str] = []
        counters: dict[str, int] = {}

        def _register(entity_type: str, original: str) -> str:
            for k, v in mapping.items():
                if v == original:
                    return k
            counters[entity_type] = counters.get(entity_type, 0) + 1
            placeholder = f"[{entity_type}_{counters[entity_type]}]"
            mapping[placeholder] = original
            if entity_type not in entities:
                entities.append(entity_type)
            return placeholder

        try:
            result = text

            # 1. Known patient names from local EHR dictionary
            for name in sorted(set(known_names or []), key=len, reverse=True):
                if name and len(name) >= 2 and name in result:
                    ph = _register("PATIENT_NAME", name)
                    result = result.replace(name, ph)

            # 2. Explicit self-introduced Chinese names
            def _sub_intro_name(m: re.Match) -> str:
                full = m.group(0)
                name = m.group(1)
                ph = _register("PATIENT_NAME", name)
                return full.replace(name, ph)

            result = self._NAME_INTRO_RE.sub(_sub_intro_name, result)

            # 3. 18-digit Chinese ID card
            result = self._ID_CARD_RE.sub(lambda m: _register("ID_CARD", m.group(0)), result)

            # 4. Chinese 11-digit mobile phone
            result = self._PHONE_RE.sub(lambda m: _register("PHONE", m.group(0)), result)

            # 5. Medical / EHR card numbers
            result = self._MED_CARD_RE.sub(lambda m: _register("MEDICAL_CARD", m.group(0)), result)

            # 6. Email
            result = self._EMAIL_RE.sub(lambda m: _register("EMAIL", m.group(0)), result)

            # 7. Detailed street addresses (mitigates ATAM Risk R2)
            result = self._ADDRESS_RE.sub(lambda m: _register("ADDRESS", m.group(0)), result)

            latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
            return SanitizeResult(
                sanitized_text=result,
                mapping=mapping,
                entities=entities,
                masked_count=len(mapping),
                latency_ms=latency_ms,
                fail_closed_triggered=False,
            )
        except Exception:
            # Fail-Closed principle (UC_08 Alt Flow A1 / ATAM NR4)
            latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
            return SanitizeResult(
                sanitized_text="[PRIVACY_BLOCKED_FAIL_CLOSED]",
                mapping={},
                entities=["FAIL_CLOSED"],
                masked_count=0,
                latency_ms=latency_ms,
                fail_closed_triggered=True,
            )

    def restore_safe_salutation(self, response_text: str, mapping: dict[str, str]) -> str:
        """Selectively restore only PATIENT_NAME inside trusted boundary; never restore ID/PHONE."""
        out = response_text
        for placeholder, original in mapping.items():
            if placeholder.startswith("[PATIENT_NAME_"):
                out = out.replace(placeholder, original)
        return out


pii_sanitizer = PIISanitizer()

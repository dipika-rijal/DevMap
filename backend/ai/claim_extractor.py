import re

_IDENT = r"[A-Za-z0-9_./:-]+"

_RELATION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("defined_in", re.compile(rf"({_IDENT})\s+(?:\([^)]+\)\s+)?(?:is\s+)?defined\s+in\s+({_IDENT})", re.IGNORECASE)),
    ("inherits", re.compile(rf"({_IDENT})\s+(?:inherits\s+from|inherits|extends|subclasses)\s+({_IDENT})", re.IGNORECASE)),
    ("instantiates", re.compile(rf"({_IDENT})\s+(?:instantiates|creates)\s+({_IDENT})", re.IGNORECASE)),
    ("imports", re.compile(rf"({_IDENT})\s+(?:imports|depends\s+on)\s+({_IDENT})", re.IGNORECASE)),
    ("contains", re.compile(rf"({_IDENT})\s+(?:contains|defines)\s+({_IDENT})", re.IGNORECASE)),
    ("calls", re.compile(rf"({_IDENT})\s+(?:calls|invokes)\s+({_IDENT})", re.IGNORECASE)),
]


def _clean_text(text: str) -> str:
    return text.replace("`", "").strip()


def _clean_ident(token: str) -> str:
    return token.strip(".,;:()[]{}\"'")


def extract_claims(response_text: str) -> list[dict]:
    """Extract structured relationship claims from an AI explanation."""
    if not response_text or not response_text.strip():
        return []

    claims: list[dict] = []
    seen: set[tuple[str, str, str]] = set()

    # Split on newlines and sentence boundaries without splitting dotted identifiers
    segments = re.split(r"[\r\n]+|(?<=[.!?])\s+", response_text)
    for raw_segment in segments:
        cleaned = _clean_text(raw_segment)
        if not cleaned:
            continue

        for rel_type, pattern in _RELATION_PATTERNS:
            for match in pattern.finditer(cleaned):
                source = _clean_ident(match.group(1))
                target = _clean_ident(match.group(2))
                if not source or not target:
                    continue
                key = (source, rel_type, target)
                if key in seen:
                    continue
                seen.add(key)
                claims.append(
                    {
                        "raw": cleaned,
                        "source": source,
                        "type": rel_type,
                        "target": target,
                    }
                )

    return claims

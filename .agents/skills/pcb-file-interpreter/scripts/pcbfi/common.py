"""Utilidades comunes: hashes, JSON canónico y registro de campos ausentes."""
from __future__ import annotations

import hashlib
import json
from typing import Any, Dict, List, Optional

TOOL_NAME = "pcb-file-interpreter"
TOOL_VERSION = "0.1.0"
SCHEMA_ID = "pcbfi.interpretation.v1"

DISCLAIMER = (
    "Interpretación estática de archivos. No es validación funcional, simulación, "
    "certificación ni garantía física. La ausencia de hallazgos no es aprobación. "
    "Los campos que no están en el archivo se reportan como ausentes y no se infieren."
)


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def sha256_canonical(obj: Any) -> str:
    return sha256_bytes(canonical_json(obj).encode("utf-8"))


class Missing:
    """Acumula campos ausentes con su motivo. Nunca rellena un valor."""

    def __init__(self) -> None:
        self.items: List[Dict[str, str]] = []

    def add(self, field: str, reason: str) -> None:
        self.items.append({"field": field, "reason": reason})

    def check(self, value: Any, field: str, reason: str = "no está declarado en el archivo") -> Any:
        if value is None or value == [] or value == {}:
            self.add(field, reason)
        return value

    def to_list(self) -> List[Dict[str, str]]:
        seen = set()
        out = []
        for it in self.items:
            k = (it["field"], it["reason"])
            if k not in seen:
                seen.add(k)
                out.append(it)
        return out


def decode_text(data: bytes) -> Optional[str]:
    """Decodifica UTF-8 (con o sin BOM). Si falla, prueba latin-1 solo si no hay bytes NUL."""
    if b"\x00" in data[:65536]:
        return None
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return data.decode("latin-1")
        except UnicodeDecodeError:  # pragma: no cover - latin-1 decodifica todo
            return None


def num(s: Optional[str]) -> Optional[float]:
    if s is None:
        return None
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


def xy(node, tag: str = "at") -> Optional[Dict[str, float]]:
    n = node.find(tag) if node is not None else None
    if n is None:
        return None
    a = n.atoms()
    out: Dict[str, float] = {}
    if len(a) >= 2 and num(a[0]) is not None and num(a[1]) is not None:
        out["x"] = float(a[0])
        out["y"] = float(a[1])
    else:
        return None
    if len(a) >= 3 and num(a[2]) is not None:
        out["rot"] = float(a[2])
    return out

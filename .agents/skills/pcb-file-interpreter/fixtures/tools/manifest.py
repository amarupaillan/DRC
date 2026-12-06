#!/usr/bin/env python3
"""Manifiesto sha256 de fixtures y evidencia.

  python3 -I -B fixtures/tools/manifest.py           escribe fixtures/MANIFEST.sha256
  python3 -I -B fixtures/tools/manifest.py --check   compara y devuelve 1 si algo cambió

Cubre fixtures/ (sin tools/ ni el propio manifiesto) y los reportes originales de
evidence/*/report.json. Los record.json quedan fuera porque guardan duraciones.
"""
from __future__ import annotations

import argparse
import hashlib
import sys
from pathlib import Path

FIX = Path(__file__).resolve().parent.parent
SKILL = FIX.parent
OUT = FIX / "MANIFEST.sha256"


def entries():
    rows = []
    for p in sorted(FIX.rglob("*")):
        rel = p.relative_to(SKILL).as_posix()
        if p.is_file() and not rel.startswith("fixtures/tools/") and p != OUT and "__pycache__" not in rel:
            rows.append((rel, hashlib.sha256(p.read_bytes()).hexdigest()))
    for p in sorted((SKILL / "evidence").glob("*/report.json")):
        rows.append((p.relative_to(SKILL).as_posix(), hashlib.sha256(p.read_bytes()).hexdigest()))
    return rows


def render(rows) -> str:
    return "".join(f"{h}  {rel}\n" for rel, h in rows)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    cur = render(entries())
    if not a.check:
        OUT.write_text(cur, encoding="utf-8")
        print(f"{len(cur.splitlines())} archivos -> {OUT.relative_to(SKILL)}")
        return 0
    old = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
    if old == cur:
        print(f"ok: {len(cur.splitlines())} archivos coinciden")
        return 0
    o = dict(l.split("  ", 1)[::-1] for l in old.splitlines())
    c = dict(l.split("  ", 1)[::-1] for l in cur.splitlines())
    for k in sorted(set(o) | set(c)):
        if o.get(k) != c.get(k):
            print(("cambió: " if k in o and k in c else "falta: " if k in o else "nuevo: ") + k, file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())

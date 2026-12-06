"""Lectura segura de ZIP: nunca extrae a disco ni ejecuta contenido.

Rechaza (con código estable): rutas absolutas o con '..', unidades de Windows, enlaces
simbólicos, cifrado, nombres duplicados, demasiadas entradas, miembros o total demasiado
grandes, y relaciones de compresión sospechosas (bomba ZIP). El tamaño real se controla
leyendo por bloques, sin confiar en la cabecera. Los ZIP anidados no se abren.
"""
from __future__ import annotations

import stat
import zipfile
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import PurePosixPath
from typing import Dict, List, Optional


@dataclass
class ZipLimits:
    max_entries: int = 2000
    max_member_bytes: int = 64 * 1024 * 1024
    max_total_bytes: int = 256 * 1024 * 1024
    max_ratio: float = 200.0
    ratio_floor_bytes: int = 1024 * 1024  # la relación solo se aplica por encima de este tamaño


@dataclass
class ZipResult:
    members: Dict[str, bytes] = field(default_factory=dict)
    rejected: List[Dict[str, str]] = field(default_factory=list)
    skipped: List[Dict[str, str]] = field(default_factory=list)
    error: Optional[Dict[str, str]] = None


def _bad_name(name: str) -> Optional[str]:
    if "\x00" in name:
        return "nul_in_name"
    n = name.replace("\\", "/")
    if n.startswith("/") or (len(n) > 1 and n[1] == ":"):
        return "absolute_path"
    if any(part == ".." for part in PurePosixPath(n).parts):
        return "path_traversal"
    return None


def read_zip(data: bytes, limits: Optional[ZipLimits] = None) -> ZipResult:
    lim = limits or ZipLimits()
    res = ZipResult()
    try:
        zf = zipfile.ZipFile(BytesIO(data))
    except zipfile.BadZipFile as e:
        res.error = {"code": "bad_zip", "message": str(e)}
        return res
    infos = zf.infolist()
    if len(infos) > lim.max_entries:
        res.error = {"code": "too_many_entries", "message": f"{len(infos)} entradas > {lim.max_entries}"}
        return res
    total = 0
    seen = set()
    for info in infos:
        name = info.filename
        if info.is_dir():
            continue
        bad = _bad_name(name)
        mode = (info.external_attr >> 16) & 0xFFFF
        if bad:
            res.rejected.append({"name": name, "code": bad})
            continue
        if stat.S_ISLNK(mode):
            res.rejected.append({"name": name, "code": "symlink"})
            continue
        if info.flag_bits & 0x1:
            res.rejected.append({"name": name, "code": "encrypted"})
            continue
        norm = name.replace("\\", "/")
        if norm in seen:
            res.rejected.append({"name": name, "code": "duplicate_name"})
            continue
        seen.add(norm)
        if info.file_size > lim.max_member_bytes:
            res.rejected.append({"name": name, "code": "member_too_large_declared"})
            continue
        if info.file_size > lim.ratio_floor_bytes and info.compress_size > 0 and \
                info.file_size / info.compress_size > lim.max_ratio:
            res.rejected.append({"name": name, "code": "compression_ratio"})
            continue
        if norm.lower().endswith((".zip", ".7z", ".rar", ".tar", ".gz")):
            res.skipped.append({"name": name, "code": "nested_archive_not_expanded"})
            continue
        buf = bytearray()
        try:
            with zf.open(info) as fh:
                while True:
                    chunk = fh.read(65536)
                    if not chunk:
                        break
                    buf.extend(chunk)
                    if len(buf) > lim.max_member_bytes:
                        raise ValueError("member_too_large_actual")
                    if total + len(buf) > lim.max_total_bytes:
                        raise ValueError("total_too_large")
                    if len(buf) > lim.ratio_floor_bytes and info.compress_size and \
                            len(buf) / info.compress_size > lim.max_ratio:
                        raise ValueError("compression_ratio")
        except ValueError as e:
            code = str(e)
            res.rejected.append({"name": name, "code": code})
            if code == "total_too_large":
                res.error = {"code": "total_too_large", "message": f"supera {lim.max_total_bytes} bytes"}
                return res
            continue
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError) as e:
            res.rejected.append({"name": name, "code": "unreadable_member", "detail": str(e)[:200]})
            continue
        total += len(buf)
        res.members[norm] = bytes(buf)
    return res

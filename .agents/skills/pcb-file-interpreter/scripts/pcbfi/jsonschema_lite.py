"""Validador JSON Schema mínimo (subconjunto de draft 2020-12) sin dependencias.

Soporta: type, properties, required, additionalProperties, items, enum, const, $ref
local (#/$defs/…), anyOf, oneOf, minimum, maximum, minItems, minLength, pattern.
Si `jsonschema` está instalado, las pruebas lo usan además como segunda opinión.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

SCHEMA_FILES = {
    "pcbfi.interpretation.v1": "pcb-interpretation.v1.schema.json",
    "pcbfi.simmodel.v1": "sim-model.v1.schema.json",
    "pcbfi.simresult.v1": "sim-result.v1.schema.json",
    "pcbfi.editplan.v1": "edit-plan.v1.schema.json",
}

_TYPES = {
    "object": lambda v: isinstance(v, dict), "array": lambda v: isinstance(v, list),
    "string": lambda v: isinstance(v, str), "boolean": lambda v: isinstance(v, bool),
    "null": lambda v: v is None, "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
    "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool),
}


def validate(inst: Any, schema: Dict[str, Any], root: Optional[Dict[str, Any]] = None, path: str = "") -> List[str]:
    root = root or schema
    errs: List[str] = []
    if schema is True or schema == {}:
        return errs
    if schema is False:
        return [f"{path or '/'}: no permitido"]
    if "$ref" in schema:
        ref = schema["$ref"]
        if not ref.startswith("#/"):
            return [f"{path}: $ref no local {ref}"]
        node: Any = root
        for part in ref[2:].split("/"):
            node = node[part]
        errs += validate(inst, node, root, path)
    t = schema.get("type")
    if t is not None:
        types = t if isinstance(t, list) else [t]
        if not any(_TYPES[x](inst) for x in types):
            return errs + [f"{path or '/'}: tipo {type(inst).__name__}, se esperaba {types}"]
    if "enum" in schema and inst not in schema["enum"]:
        errs.append(f"{path or '/'}: {inst!r} no está en {schema['enum']}")
    if "const" in schema and inst != schema["const"]:
        errs.append(f"{path or '/'}: se esperaba {schema['const']!r}")
    if isinstance(inst, (int, float)) and not isinstance(inst, bool):
        if "minimum" in schema and inst < schema["minimum"]:
            errs.append(f"{path}: {inst} < {schema['minimum']}")
        if "maximum" in schema and inst > schema["maximum"]:
            errs.append(f"{path}: {inst} > {schema['maximum']}")
    if isinstance(inst, str):
        if "minLength" in schema and len(inst) < schema["minLength"]:
            errs.append(f"{path}: cadena más corta que {schema['minLength']}")
        if "pattern" in schema and not re.search(schema["pattern"], inst):
            errs.append(f"{path}: no cumple {schema['pattern']}")
    if isinstance(inst, dict):
        for r in schema.get("required", []):
            if r not in inst:
                errs.append(f"{path or '/'}: falta '{r}'")
        props = schema.get("properties", {})
        addl = schema.get("additionalProperties", True)
        for k, v in inst.items():
            if k in props:
                errs += validate(v, props[k], root, f"{path}/{k}")
            elif addl is False:
                errs.append(f"{path or '/'}: propiedad no permitida '{k}'")
            elif isinstance(addl, dict):
                errs += validate(v, addl, root, f"{path}/{k}")
    if isinstance(inst, list):
        if "minItems" in schema and len(inst) < schema["minItems"]:
            errs.append(f"{path}: menos de {schema['minItems']} elementos")
        if "items" in schema:
            for i, v in enumerate(inst):
                errs += validate(v, schema["items"], root, f"{path}/{i}")
    for key in ("anyOf", "oneOf"):
        if key in schema:
            ok = [not validate(inst, s, root, path) for s in schema[key]]
            n = sum(ok)
            if (key == "anyOf" and n == 0) or (key == "oneOf" and n != 1):
                errs.append(f"{path or '/'}: no cumple {key} ({n} coincidencias)")
    return errs


def validate_file(path: Path, schema_path: Optional[Path], schema_dir: Path) -> List[str]:
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    if schema_path is None:
        sid = doc.get("schema") if isinstance(doc, dict) else None
        if sid not in SCHEMA_FILES:
            return [f"no hay esquema para {sid!r}"]
        schema_path = schema_dir / SCHEMA_FILES[sid]
    schema = json.loads(Path(schema_path).read_text(encoding="utf-8"))
    return validate(doc, schema)

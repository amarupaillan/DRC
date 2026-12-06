"""Parser de S-expressions de KiCad, seguro y con límites.

- No evalúa nada: solo tokeniza texto. No hay `eval`, ni import dinámico.
- Límites explícitos de tamaño, profundidad y número de nodos (entradas hostiles).
- Es iterativo (sin recursión): un anidamiento profundo no agota la pila.
- Cada nodo guarda su desplazamiento de inicio y fin en el texto original, para que
  las ediciones sobre una copia cambien solo los caracteres necesarios (diff mínimo).
"""
from __future__ import annotations

import re
from typing import Iterator, List, Optional, Union

DEFAULT_MAX_BYTES = 64 * 1024 * 1024
DEFAULT_MAX_DEPTH = 256
DEFAULT_MAX_NODES = 5_000_000

# espacio | ( | ) | "cadena" | átomo
_TOKEN = re.compile(r'[ \t\r\n\f\v]+|(\()|(\))|"([^"\\]*(?:\\.[^"\\]*)*)"|([^ \t\r\n\f\v()"]+)', re.S)
_ESC = {"n": "\n", "t": "\t", "r": "\r", '"': '"', "\\": "\\"}
_ESC_RE = re.compile(r"\\(.)", re.S)


class SExprError(ValueError):
    """Entrada que no es una S-expression válida o que supera un límite."""

    def __init__(self, code: str, message: str, offset: Optional[int] = None):
        super().__init__(message)
        self.code = code
        self.offset = offset


class Atom:
    __slots__ = ("value", "quoted", "start", "end")

    def __init__(self, value: str, quoted: bool, start: int, end: int):
        self.value = value
        self.quoted = quoted
        self.start = start
        self.end = end

    def __repr__(self) -> str:  # pragma: no cover - ayuda de depuración
        return f"Atom({self.value!r})"


class Node:
    __slots__ = ("children", "start", "end")

    def __init__(self, start: int = 0):
        self.children: List[Union["Node", Atom]] = []
        self.start = start
        self.end = 0

    # --- acceso ---------------------------------------------------------
    @property
    def tag(self) -> Optional[str]:
        if self.children:
            c = self.children[0]
            if isinstance(c, Atom) and not c.quoted:
                return c.value
        return None

    def atoms(self) -> List[str]:
        """Valores de los átomos directos después de la etiqueta."""
        return [c.value for c in self.children[1:] if isinstance(c, Atom)]

    def atom(self, i: int = 0) -> Optional[str]:
        a = self.atoms()
        return a[i] if i < len(a) else None

    def find(self, tag: str) -> Optional["Node"]:
        for c in self.children:
            if isinstance(c, Node) and c.tag == tag:
                return c
        return None

    def find_all(self, tag: str) -> List["Node"]:
        return [c for c in self.children if isinstance(c, Node) and c.tag == tag]

    def subnodes(self) -> List["Node"]:
        return [c for c in self.children if isinstance(c, Node)]

    def walk(self) -> Iterator["Node"]:
        stack = [self]
        while stack:
            n = stack.pop()
            yield n
            stack.extend(reversed(n.subnodes()))

    def has_flag(self, word: str) -> bool:
        return any(isinstance(c, Atom) and not c.quoted and c.value == word for c in self.children[1:])


def _unescape(s: str) -> str:
    if "\\" not in s:
        return s
    return _ESC_RE.sub(lambda m: _ESC.get(m.group(1), m.group(1)), s)


# Límites vigentes del proceso. La CLI puede subir `max_nodes` con --max-nodes para placas muy grandes.
LIMITS = {"max_bytes": DEFAULT_MAX_BYTES, "max_depth": DEFAULT_MAX_DEPTH, "max_nodes": DEFAULT_MAX_NODES}


def parse(
    text: str,
    *,
    max_bytes: Optional[int] = None,
    max_depth: Optional[int] = None,
    max_nodes: Optional[int] = None,
) -> Node:
    """Devuelve el nodo raíz (la única lista de nivel superior).

    Lanza SExprError con un código estable: too_large, too_deep, too_many_nodes,
    unbalanced, unterminated_string, empty, trailing_data, not_a_list.
    """
    max_bytes = LIMITS["max_bytes"] if max_bytes is None else max_bytes
    max_depth = LIMITS["max_depth"] if max_depth is None else max_depth
    max_nodes = LIMITS["max_nodes"] if max_nodes is None else max_nodes
    if len(text) > max_bytes:
        raise SExprError("too_large", f"entrada de {len(text)} caracteres supera el límite {max_bytes}")
    n = len(text)
    i = 0
    stack: List[Node] = []
    root: Optional[Node] = None
    count = 0
    match = _TOKEN.match
    while i < n:
        m = match(text, i)
        if m is None:
            if text[i] == '"':
                raise SExprError("unterminated_string", "cadena sin cerrar", i)
            raise SExprError("not_a_list", "carácter inesperado", i)  # pragma: no cover - el patrón cubre el resto
        end = m.end()
        kind = m.lastindex
        if kind is None:  # espacio
            i = end
            continue
        count += 1
        if count > max_nodes:
            raise SExprError("too_many_nodes", f"más de {max_nodes} nodos", i)
        if kind == 1:  # (
            if root is not None and not stack:
                raise SExprError("trailing_data", "hay datos después de la lista raíz", i)
            if len(stack) >= max_depth:
                raise SExprError("too_deep", f"profundidad mayor que {max_depth}", i)
            node = Node(i)
            if stack:
                stack[-1].children.append(node)
            stack.append(node)
        elif kind == 2:  # )
            if not stack:
                raise SExprError("unbalanced", "paréntesis de cierre sin apertura", i)
            node = stack.pop()
            node.end = end
            if not stack:
                root = node
        else:
            if not stack:
                if root is None:
                    raise SExprError("not_a_list", "el contenido no empieza con '('", i)
                raise SExprError("trailing_data", "hay datos después de la lista raíz", i)
            if kind == 3:
                stack[-1].children.append(Atom(_unescape(m.group(3)), True, i, end))
            else:
                stack[-1].children.append(Atom(m.group(4), False, i, end))
        i = end
    if stack:
        raise SExprError("unbalanced", f"faltan {len(stack)} paréntesis de cierre", n)
    if root is None:
        raise SExprError("empty", "no hay ninguna lista")
    return root


def peek_tag(text: str, limit: int = 4096) -> Optional[str]:
    """Etiqueta de la lista raíz sin parsear todo el archivo (para detección)."""
    head = text[:limit].lstrip("﻿ \t\r\n")
    if not head.startswith("("):
        return None
    j = 1
    while j < len(head) and head[j] in " \t\r\n":
        j += 1
    k = j
    while k < len(head) and head[k] not in ' \t\r\n()"':
        k += 1
    return head[j:k] or None


def to_float(s: Optional[str]) -> Optional[float]:
    if s is None:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def fmt_num(v: float) -> str:
    """Formato de número como lo escribe KiCad (hasta 6 decimales, sin ceros finales)."""
    s = f"{v:.6f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s

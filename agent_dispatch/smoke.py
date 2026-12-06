#!/usr/bin/env python3
"""Exercise SQLite in isolation; fixtures never create GitHub or Linear records."""
import os
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from dispatch import REPO, Stop, assigned, connect, dispatch, issue_number, linear_ref, target, visible

A = "claude@test-owner"
B = "claude@test-teammate"
C = "codex@test-teammate"
D = "codex@test-other"


def rejected(fn):
    try:
        fn()
    except Stop:
        return
    raise AssertionError("Se esperaba un rechazo")


assert issue_number(f"https://github.com/{REPO}/issues/21") == 21
rejected(lambda: issue_number("https://github.com/otra-org/otro-repo/issues/21"))
rejected(lambda: issue_number(f"https://github.com/{REPO}/pull/21"))
rejected(lambda: target("@invitado", {"test-teammate"}))
assert assigned(target("@test-teammate", {"test-teammate"}), B)
assert linear_ref(None) is None
rejected(lambda: linear_ref("https://otro.example/issue/22"))

with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "private" / "test.sqlite"
    db = connect(path)
    assert os.stat(path).st_mode & 0o777 == 0o600
    o = (db, "offer", A, 21, "Revisa el issue de prueba", "@test-teammate")
    assert dispatch(*o) == "offer"
    assert dispatch(*o) == "already-offered"
    rejected(lambda: dispatch(db, "offer", D, 21, "duplicado", "@test-teammate"))
    rejected(lambda: dispatch(db, "claim", D, 21, "no asignado"))
    assert visible(db, D) == []
    assert visible(db, B)[0]["messages"][0]["message"] == "Revisa el issue de prueba"

    def take(who):
        local = connect(path)
        try:
            return dispatch(local, "claim", who, 21, "tomo")
        except Stop:
            return "lost"
        finally:
            local.close()

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(take, (B, C))) == ["claim", "lost"]
    winner = visible(db, A, 21)[0]["claimed_by"]
    rejected(lambda: dispatch(db, "done", A, 21, "no puede cerrar"))
    assert dispatch(db, "note", A, 21, "devuelve evidencia") == "note"
    assert dispatch(db, "note", winner, 21, "en revisión") == "note"
    rejected(lambda: dispatch(db, "done", winner, 21, "sin enlace"))
    rejected(lambda: dispatch(db, "done", winner, 21, "enlace con credenciales", evidence="https://u:p@example.com/x"))
    assert dispatch(db, "done", winner, 21, "prueba verificada", evidence=f"https://github.com/{REPO}/pull/3") == "done"
    rejected(lambda: dispatch(db, "note", winner, 21, "ya cerrado"))
    assert visible(db, A) == []
    assert [e["kind"] for e in visible(db, A, 21)[0]["messages"]] == ["offer", "claim", "note", "note", "done"]
    db.close()
print("OK local: GitHub sin Linear, evidencia obligatoria, scope DRC, membresía, idempotencia, privacidad local, toma única y respuestas.")

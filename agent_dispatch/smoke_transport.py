#!/usr/bin/env python3
"""Exercise the cross-machine transport in isolation.

A local bare repository stands in for the private GitHub repo, and FakeGitHub
stands in for the collaborator roster, the transport's access list and the
published signing keys. Git, the SSH signatures and the push compare-and-swap
are real. Nothing touches the network, GitHub or Linear.
"""
import json
import os
import subprocess
import tempfile
import threading
from pathlib import Path

os.environ.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")

import dispatch as core  # noqa: E402
import transport  # noqa: E402

ROSTER = {"owner", "teammate", "spoofer"}
OPEN = {21, 22, 23, 24, 25, 26, 27, 28, 29}


def rejected(fn, contains=""):
    try:
        fn()
    except core.Stop as e:
        assert contains in str(e), (contains, str(e))
        return str(e)
    raise AssertionError("Se esperaba un rechazo")


def run(*args, **kw):
    return subprocess.run(args, check=True, capture_output=True, text=True, **kw).stdout


class FakeGitHub:
    def __init__(self, user, keys, private=True, push=True, members=ROSTER):
        self.user, self.keys, self.private, self.push, self.members = user, keys, private, push, members

    def login(self):
        return self.user

    def roster(self):
        return set(ROSTER)

    def check_issue(self, n):
        if n not in OPEN:
            raise core.Stop("El issue debe estar abierto y pertenecer a DRC.")

    def signing_keys(self, user):
        return [self.keys[user]] if user in self.keys else []

    def transport(self, full_name):
        return {"private": self.private, "push": self.push}

    def transport_members(self, full_name):
        return set(self.members)


with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    bare = tmp / "private-remote.git"
    run("git", "init", "--bare", "--quiet", str(bare))
    keyfile, published = {}, {}
    for user in ("owner", "teammate", "spoofer", "outsider"):
        keyfile[user] = tmp / "keys" / user
        keyfile[user].parent.mkdir(exist_ok=True)
        run("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "test", "-f", str(keyfile[user]))
        published[user] = keyfile[user].with_suffix(".pub").read_text().strip()
    # The outsider has a key on its own account but is not a DRC collaborator.

    def agent(user, machine=None, key=None, cls=transport.Remote, **gh):
        return cls(str(bare), FakeGitHub(user, published, **gh), key=str(key or keyfile[user]),
                   store=tmp / "machines" / (machine or user), local=True)

    A, B1, B2, S = agent("owner"), agent("teammate", "teammate-mac"), agent("teammate", "teammate-pc"), agent("spoofer")
    a, b, c, s = "claude@owner", "claude@teammate", "codex@teammate", "codex@spoofer"

    # Transport guard: only a private GitHub repo that is not the public DRC repo.
    gh = FakeGitHub("owner", published)
    rejected(lambda: transport.Remote(f"https://github.com/{core.REPO}", gh), "público")
    rejected(lambda: transport.Remote(f"https://github.com/{core.REPO}.git", gh), "público")
    rejected(lambda: transport.Remote("http://github.com/team/dispatch", gh), "privado")
    rejected(lambda: transport.Remote("https://user:token@github.com/team/dispatch", gh), "privado")
    rejected(lambda: transport.Remote("https://github.com/team/dispatch",
                                      FakeGitHub("owner", published, private=False)), "privado")
    assert os.stat(A.store).st_mode & 0o777 == 0o700

    # Writes are refused before anything is pushed when the key, access or audience is wrong.
    rejected(lambda: agent("owner", "o2", keyfile["spoofer"]).append(a, ROSTER, "offer", 21, "x", "@teammate"),
             "Signing key")
    rejected(lambda: agent("owner", "o3", push=False).append(a, ROSTER, "offer", 21, "x", "@teammate"), "escritura")
    rejected(lambda: agent("owner", "o4", members=ROSTER | {"former"}).append(a, ROSTER, "offer", 21, "x", "@teammate"),
             "['former']")
    rejected(lambda: A.append(a, ROSTER, "offer", 99, "issue cerrado", "@teammate"), "abierto")
    turned = agent("owner", "o5")
    turned.github.private = False
    rejected(lambda: turned.append(a, ROSTER, "offer", 21, "x", "@teammate"), "privado")
    assert A.ok("ls-remote", str(bare)) == ""

    # Hostile Git config in the environment cannot redirect the push to another repository.
    decoy = tmp / "decoy.git"
    run("git", "init", "--bare", "--quiet", str(decoy))
    hostile = tmp / "hostile.gitconfig"
    hostile.write_text(f'[url "{decoy}"]\n\tinsteadOf = {bare}\n\tpushInsteadOf = {bare}\n')
    saved = dict(os.environ)
    os.environ.update(GIT_CONFIG_GLOBAL=str(hostile), GIT_CONFIG_COUNT="1",
                      GIT_CONFIG_KEY_0=f"url.{decoy}.pushInsteadOf", GIT_CONFIG_VALUE_0=str(bare))
    try:
        # Offer without Linear, idempotent repeat, duplicate from another sender.
        assert A.append(a, ROSTER, "offer", 21, "Revisa el issue de prueba", "@teammate") == "offer"
    finally:
        os.environ.clear()
        os.environ.update(saved)
    assert run("git", "--git-dir", str(decoy), "for-each-ref") == ""
    assert A.head(21) == A.ok("ls-remote", str(bare), "refs/heads/dispatch/21").split()[0]
    # A rewrite planted in the copy's own config is discarded when the tool opens it.
    with open(A.store / "config", "a") as f:
        f.write(f'[url "{decoy}"]\n\tpushInsteadOf = {bare}\n')
    A = agent("owner")
    assert A.append(a, ROSTER, "offer", 29, "Cierre durante la carrera", "@teammate") == "offer"
    assert run("git", "--git-dir", str(decoy), "for-each-ref") == ""
    # Agents opening a brand-new local copy at the same time do not trip over each other.
    for i in range(10):
        gate, errors = threading.Barrier(2), []

        def open_copy():
            gate.wait()
            try:
                agent("teammate", f"fresh-{i}")
            except Exception as e:  # noqa: BLE001 - the test reports any failure
                errors.append(e)

        pair = [threading.Thread(target=open_copy) for _ in range(2)]
        [t.start() for t in pair]
        [t.join() for t in pair]
        assert not errors, errors
    assert A.append(a, ROSTER, "offer", 21, "Revisa el issue de prueba", "@teammate") == "already-offered"
    rejected(lambda: S.append(s, ROSTER, "offer", 21, "duplicado", "@teammate"), "Ya existe")
    rejected(lambda: S.append(s, ROSTER, "claim", 21, "no asignado"), "destinatario")
    rejected(lambda: core.target("@outsider", ROSTER))
    assert S.visible(s, ROSTER) == []
    assert B1.visible(b, ROSTER)[0]["messages"][0]["message"] == "Revisa el issue de prueba"
    assert A.append(a, ROSTER, "offer", 22, "Con Linear opcional", "codex@teammate",
                    "https://linear.app/team/issue/DRC-1/demo") == "offer"
    rejected(lambda: core.linear_ref("https://linear.example/issue/1"))

    # Deterministic race: B2 replays, B1 claims first, B2's leased push loses and replays.
    class Racing(transport.Remote):
        before_push = None

        def push(self, *args):
            hook, self.before_push = self.before_push, None
            if hook:
                hook()
            return super().push(*args)

    B2r = agent("teammate", "teammate-pc", cls=Racing)
    B2r.before_push = lambda: B1.append(b, ROSTER, "claim", 21, "tomo desde el mac")
    rejected(lambda: B2r.append(c, ROSTER, "claim", 21, "tomo desde el pc"), "Ya lo tomó claude@teammate")
    assert B1.append(b, ROSTER, "claim", 21, "otra vez") == "already-claimed"

    # The issue closes while a claim retries after losing its lease: the retry checks again.
    closing = agent("teammate", "teammate-pc", cls=Racing)

    def close_and_bump():
        OPEN.discard(29)
        A.append(a, ROSTER, "note", 29, "cierro el issue")

    closing.before_push = close_and_bump
    rejected(lambda: closing.append(c, ROSTER, "claim", 29, "tomo"), "abierto")

    # Same for two senders creating the first dispatch of an issue.
    A2 = agent("owner", "owner-2", cls=Racing)
    A2.before_push = lambda: S.append(s, ROSTER, "offer", 23, "gano yo", "@owner")
    rejected(lambda: A2.append(a, ROSTER, "offer", 23, "llego tarde", "@teammate"), "Ya existe")

    # Concurrent race: Claude and Codex of the recipient on two machines (24, 25) and on the
    # same machine sharing one local copy (26, 27). Exactly one winner each time.
    B1b = agent("teammate", "teammate-mac")
    for n, (r1, r2) in ((24, (B1, B2)), (25, (B1, B2)), (26, (B1, B1b)), (27, (B1, B1b))):
        A.append(a, ROSTER, "offer", n, "carrera", "@teammate")
        gate, results = threading.Barrier(2), {}

        def take(remote, who):
            gate.wait()
            try:
                results[who] = remote.append(who, ROSTER, "claim", n, "tomo")
            except core.Stop as e:
                results[who] = str(e)

        threads = [threading.Thread(target=take, args=x) for x in ((r1, b), (r2, c))]
        [t.start() for t in threads]
        [t.join() for t in threads]
        wins = [w for w, r in results.items() if r == "claim"]
        assert len(wins) == 1 and any("Ya lo tomó" in r for r in results.values()), results

    # Conversation: sender and claimer talk; others cannot.
    assert A.append(a, ROSTER, "note", 21, "devuelve evidencia") == "note"
    assert B2.append(c, ROSTER, "note", 21, "en revisión") == "note"
    rejected(lambda: S.append(s, ROSTER, "note", 21, "me meto"), "participantes")
    rejected(lambda: A.append(a, ROSTER, "done", 21, "no lo tomé", evidence="https://github.com/x/y/pull/1"))
    rejected(lambda: B1.append(b, ROSTER, "done", 21, "sin evidencia"), "--evidence")

    # Forged events pushed straight to the remote, bypassing the tool.
    def forge(user, event, n=21, sign=True, message=None, parents=None, push=True):
        heads = A.ok("ls-remote", str(bare), f"refs/heads/dispatch/{n}").split()
        env = {"GIT_AUTHOR_NAME": user, "GIT_AUTHOR_EMAIL": "x@example.com",
               "GIT_COMMITTER_NAME": user, "GIT_COMMITTER_EMAIL": "x@example.com"}
        parents = heads[:1] if parents is None else parents
        args = ["-c", "gpg.format=ssh", "-c", f"user.signingkey={keyfile[user]}", "commit-tree",
                transport.EMPTY_TREE, *[x for p in parents for x in ("-p", p)]] + (["-S"] if sign else [])
        body = message or json.dumps({"v": 1, "issue": n, **event})
        new = A.ok(*args, "-F", "-", env=env, data=body).strip()
        if push:
            A.ok("push", "--quiet", str(bare), f"{new}:refs/heads/dispatch/{n}")
        return new

    forge("outsider", {"kind": "note", "actor": "codex@outsider", "text": "externo"})
    forge("spoofer", {"kind": "note", "actor": "claude@owner", "text": "me hago pasar por owner"})
    forge("owner", {"kind": "note", "actor": "claude@owner", "text": "sin firma"}, sign=False)
    forge("spoofer", {"kind": "done", "actor": "codex@spoofer", "text": "cierro ajeno",
                      "evidence": "https://github.com/x/y/pull/1"})
    forge("spoofer", {"kind": "note", "actor": "codex@spoofer", "text": 5})
    forge("spoofer", None, message="[" * 200000)
    # A message that tries to inject a second record with a forged "good signature by owner".
    fake = json.dumps({"v": 1, "issue": 21, "kind": "note", "actor": "claude@owner", "text": "inyectado"})
    forge("spoofer", None, message=json.dumps({"v": 1, "issue": 21, "kind": "note", "actor": "codex@spoofer",
                                                "text": "x"}) + f"\n\x1e{'0' * 40}\x1fG\x1fowner\x1f2026\x1f{fake}\x1e")
    thread = A.visible(a, ROSTER, 21)[0]
    texts = [m["message"] for m in thread["messages"]]
    assert texts == ["Revisa el issue de prueba", "tomo desde el mac", "devuelve evidencia", "en revisión"], texts
    assert len(thread["rechazados"]) == 7 and thread["closed"] == 0, thread["rechazados"]

    # The chain keeps working after forged events; the claimer closes with evidence.
    evidence = f"https://github.com/{core.REPO}/pull/3"
    assert B1.append(b, ROSTER, "done", 21, "prueba verificada", evidence=evidence) == "done"
    rejected(lambda: A.append(a, ROSTER, "note", 21, "tarde"), "cerrado")
    closed = B2.visible(c, ROSTER, 21)[0]
    assert closed["closed"] == 1 and closed["messages"][-1]["evidence"] == evidence
    assert [t["issue"] for t in A.visible(a, ROSTER)] == [22, 23, 24, 25, 26, 27, 29]

    # A signed offer for a closed issue, pushed around the tool, cannot be claimed.
    forge("owner", {"kind": "offer", "actor": "claude@owner", "text": "cerrado", "to": "@teammate"}, n=98)
    rejected(lambda: B1.append(b, ROSTER, "claim", 98, "tomo"), "abierto")

    # A fast-forward merge that would hide the accepted history makes the thread unreadable.
    A.append(a, ROSTER, "offer", 28, "merge", "@teammate")
    B1.append(b, ROSTER, "claim", 28, "tomo")
    side = forge("spoofer", {"kind": "offer", "actor": "codex@spoofer", "text": "otra", "to": "@spoofer"},
                 n=28, parents=[], push=False)
    A.fetch()
    head28 = A.head(28)
    forge("spoofer", {"kind": "claim", "actor": "codex@spoofer", "text": "mía"}, n=28, parents=[side, head28])
    assert A.visible(a, ROSTER, 28) == [{"issue": 28, "url": f"https://github.com/{core.REPO}/issues/28",
                                         "invalido": "Historia no lineal: el despacho no se puede leer con confianza."}]
    rejected(lambda: B1.append(b, ROSTER, "note", 28, "sigo"), "no lineal")

    # A rewritten or deleted remote branch is refused, not silently accepted.
    rewritten = A.ok("commit-tree", transport.EMPTY_TREE, "-m", "{}", env={
        "GIT_AUTHOR_NAME": "x", "GIT_AUTHOR_EMAIL": "x@example.com",
        "GIT_COMMITTER_NAME": "x", "GIT_COMMITTER_EMAIL": "x@example.com"}).strip()
    original = A.head(22)
    A.ok("push", "--quiet", "--force", str(bare), f"{rewritten}:refs/heads/dispatch/22")
    rejected(lambda: B1.visible(b, ROSTER, 22), "reescrito")
    A.ok("push", "--quiet", "--force", str(bare), f"{original}:refs/heads/dispatch/22")
    A.ok("push", "--quiet", str(bare), ":refs/heads/dispatch/27")
    rejected(lambda: A.visible(a, ROSTER), "borrados en el remoto: [27]")

    # What reaches the remote: only dispatch/<n> branches with empty trees, no files.
    refs = A.ok("ls-remote", str(bare)).split()[1::2]
    assert refs and all(r.startswith("refs/heads/dispatch/") for r in refs), refs
    trees = set(A.ok("log", "--format=%T", "--all").split())
    assert trees == {transport.EMPTY_TREE}, trees
    authors = set(A.ok("log", "--format=%ae", "--all").split())
    assert all(x.endswith("@users.noreply.github.com") or x == "x@example.com" for x in authors), authors

print("OK transporte: repo privado obligatorio, config de Git hostil sin efecto, firma GitHub por cuenta, "
      "acceso solo de colaboradores, oferta sin Linear, issue abierto al ofrecer y tomar, duplicados, "
      "carrera determinista y concurrente, issue cerrado durante la carrera, conversación, cierre con evidencia, rechazo de externos, "
      "suplantación, inyección y campos inválidos, historia no lineal, reescrita o borrada.")

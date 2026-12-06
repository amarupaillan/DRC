"""Share dispatches between collaborators' machines through a private Git remote.

Each issue is one branch, dispatch/<n>, in a private GitHub repository. Every
event is one commit with an empty tree, a JSON message and an SSH signature.
Readers replay the branch through dispatch.dispatch(), so local and remote
modes follow the same rules. Writers push one commit with a lease on the head
they replayed: the remote's compare-and-swap decides races (one claim wins,
one offer per issue), and the loser replays again and sees why it lost.

Trust does not come from the commit author. An event counts only when its SSH
signature matches a key that the author's GitHub account publishes today as a
signing key, and that account is a current DRC collaborator. Every reader
applies the same rule to the same GitHub state, so readers agree.
"""
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
from urllib.parse import urlsplit

import dispatch as core

Stop = core.Stop
KINDS = ("offer", "claim", "note", "done")
EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
ATTEMPTS = 8
# The copy's own config is rewritten by the tool, so no rewrite, include or helper can hide in it.
STORE_CONFIG = "[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = true\n"
KEY = re.compile(r"(ssh-[a-z0-9-]+|ecdsa-sha2-[a-z0-9-]+|sk-[a-z0-9@.-]+) [A-Za-z0-9+/]+={0,3}")


def remote_repo(url):
    p = urlsplit(url or "")
    m = re.fullmatch(r"/([A-Za-z0-9-]+)/([A-Za-z0-9._-]+?)(?:\.git)?/?", p.path)
    if p.scheme != "https" or p.netloc != "github.com" or p.query or p.fragment or not m:
        raise Stop("El transporte debe ser https://github.com/<dueño>/<repo> privado.")
    full = f"{m.group(1)}/{m.group(2)}"
    if full.lower() == core.REPO.lower():
        raise Stop("El transporte no puede ser el repo público de DRC.")
    return full


def last_line(text):
    return (text.strip().splitlines() or ["sin detalles"])[-1]


class Remote:
    def __init__(self, url, github, key=None, store=None, local=False):
        self.github = github
        # Git runs without the user's or system's config: no insteadOf can redirect the URL
        # checked below, no redirect is followed, and only one protocol is allowed.
        self.config = ["log.showSignature=false", "http.followRedirects=false", "protocol.allow=never"]
        if local:
            # Tests only: a local bare repository stands in for the private GitHub repo.
            self.url, self.full = str(Path(url).resolve()), "test/local"
            self.config.append("protocol.file.allow=always")
        else:
            self.full = remote_repo(url)
            self.url = f"https://github.com/{self.full}.git"
            # Git authenticates with the same gh account that dispatch.actor() verified.
            self.config += ["protocol.https.allow=always", "credential.helper=",
                            "credential.helper=!gh auth git-credential"]
        self.access()
        self.key = str(Path(key).expanduser()) if key else None
        name = hashlib.sha256(self.url.encode()).hexdigest()[:16]
        self.store = core.private_dir(Path(store) if store else core.HOME / "remote" / name)
        with self.locked():
            if not (self.store / "HEAD").exists():
                self.ok("init", "--bare", "--quiet", "--template=")
            (self.store / "config").write_text(STORE_CONFIG)

    def access(self):
        """Ask GitHub now, not at startup: visibility and permissions can change."""
        access = self.github.transport(self.full)
        if not access.get("private"):
            raise Stop("El repo de transporte debe ser privado y accesible con tu cuenta.")
        return bool(access.get("push"))

    def git(self, *args, env=None, data=None):
        clean = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        clean.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, GIT_TERMINAL_PROMPT="0", **(env or {}))
        options = [x for c in self.config for x in ("-c", c)]
        return subprocess.run(["git", "--git-dir", str(self.store), *options, *args],
                              capture_output=True, text=True, timeout=60, input=data, env=clean)

    def ok(self, *args, **kw):
        p = self.git(*args, **kw)
        if p.returncode:
            raise Stop("Git no confirmó la operación: " + last_line(p.stderr))
        return p.stdout

    @contextlib.contextmanager
    def locked(self):
        # Agents of the same user share this copy; the remote lease handles other machines.
        with open(self.store / "dispatch.lock", "a") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            yield

    def fetch(self):
        # No "+": a rewritten remote branch is refused instead of silently replacing history.
        p = self.git("fetch", "--no-tags", "--no-progress", self.url, "refs/heads/dispatch/*:refs/dispatch/*")
        if p.returncode:
            if "rejected" in p.stderr or "non-fast-forward" in p.stderr:
                raise Stop("El historial de un despacho fue reescrito en el remoto; revísalo con el equipo.")
            raise Stop("No se pudo leer el transporte: " + last_line(p.stderr))
        remote = {int(r.rsplit("/", 1)[1]) for r in self.ok("ls-remote", "--heads", self.url, "dispatch/*").split()
                  if re.fullmatch(r"refs/heads/dispatch/[1-9][0-9]{0,11}", r)}
        gone = sorted(set(self.issues()) - remote)
        if gone:
            raise Stop(f"Despachos borrados en el remoto: {gone}; revísalo con el equipo.")

    def head(self, n):
        p = self.git("rev-parse", "--verify", "--quiet", f"refs/dispatch/{n}^{{commit}}")
        return p.stdout.strip() or None

    def issues(self):
        out = self.ok("for-each-ref", "--format=%(refname)", "refs/dispatch/")
        return sorted(int(r.rsplit("/", 1)[1]) for r in out.split()
                      if re.fullmatch(r"refs/dispatch/[1-9][0-9]{0,11}", r))

    def signers(self, roster):
        lines = []
        for user in sorted(roster):
            for key in self.github.signing_keys(user):
                m = KEY.match(key.strip())
                if m:
                    lines.append(f'{user} namespaces="git" {m.group(0)}\n')
        path = self.store / "allowed_signers"
        path.write_text("".join(lines))
        return path

    def commits(self, head, signers):
        """Yield (sha, status, signer, date, message) one commit at a time.

        Signature fields and the message come from separate calls, so a message
        cannot impersonate another commit's signature verdict.
        """
        if self.ok("rev-list", "--merges", "--max-count=1", head).strip():
            raise Stop("Historia no lineal: el despacho no se puede leer con confianza.")
        for sha in self.ok("rev-list", "--reverse", head).split():
            meta = self.ok("-c", f"gpg.ssh.allowedSignersFile={signers}", "log", "-1",
                           "--format=%G?%n%GS%n%cI", sha).split("\n")
            yield (sha, *meta[:3], self.ok("log", "-1", "--format=%B", sha))

    def replay(self, db, n, head, signers, roster):
        """Apply every valid event of one issue; return the ones that do not count."""
        rejected = []
        for sha, status, signer, at, body in self.commits(head, signers) if head else ():
            try:
                if status != "G" or signer not in roster:
                    raise Stop("Firma ausente, ajena o de una cuenta que no es colaboradora de DRC.")
                e = json.loads(body)
                if not isinstance(e, dict) or e.get("v") != 1 or e.get("issue") != n or e.get("kind") not in KINDS:
                    raise Stop("Evento con formato inválido.")
                fields = {k: e.get(k) for k in ("actor", "text", "to", "linear", "evidence")}
                if not all(v is None or isinstance(v, str) for v in fields.values()):
                    raise Stop("Evento con campos de tipo inválido.")
                provider, _, user = (fields["actor"] or "").partition("@")
                if signer != user:
                    raise Stop("La firma no corresponde al autor declarado.")
                if provider not in ("claude", "codex"):
                    raise Stop("Agente desconocido.")
                kind = e["kind"]
                core.dispatch(db, kind, fields["actor"], n, fields["text"] or "",
                              core.target(fields["to"] or "", roster) if kind == "offer" else None,
                              core.linear_ref(fields["linear"]) if kind == "offer" else None,
                              fields["evidence"] if kind == "done" else None, at)
            except (Stop, ValueError, RecursionError) as err:
                rejected.append({"issue": n, "commit": sha[:12], "motivo": str(err)})
        return rejected

    def state(self, roster, issues):
        db = core.init(sqlite3.connect(":memory:"))
        signers = self.signers(roster)
        rejected, broken = [], {}
        for n in issues:
            try:
                rejected += self.replay(db, n, self.head(n), signers, roster)
            except Stop as err:
                broken[n] = str(err)
        return db, rejected, broken

    def commit(self, head, event, user):
        email = f"{user}@users.noreply.github.com"
        ident = {"GIT_AUTHOR_NAME": user, "GIT_AUTHOR_EMAIL": email,
                 "GIT_COMMITTER_NAME": user, "GIT_COMMITTER_EMAIL": email}
        parent = ["-p", head] if head else []
        return self.ok("-c", "gpg.format=ssh", "-c", f"user.signingkey={self.key}",
                       "commit-tree", EMPTY_TREE, *parent, "-S", "-F", "-",
                       env=ident, data=json.dumps(event, ensure_ascii=False, sort_keys=True)).strip()

    def push(self, n, head, new):
        ref = f"refs/heads/dispatch/{n}"
        p = self.git("push", "--porcelain", "--quiet", f"--force-with-lease={ref}:{head or ''}",
                     self.url, f"{new}:{ref}")
        if not p.returncode:
            return True
        # Lost the race: the client saw a newer head, or the server's compare-and-swap refused ours.
        if re.search(r"stale info|fetch first|non-fast-forward|incorrect old value|cannot lock ref|"
                     r"failed to update ref", p.stdout + p.stderr):
            return False
        raise Stop("No se pudo escribir en el transporte: " + last_line(p.stderr))

    def writable(self, user, roster):
        """Refuse to write unless the key, the access and the audience are all right."""
        if not self.key:
            raise Stop("Para escribir indica --signing-key (o DRC_DISPATCH_SIGNING_KEY).")
        pub = Path(self.key if self.key.endswith(".pub") else self.key + ".pub")
        m = KEY.match(pub.read_text().strip())
        published = {k.group(0) for k in map(KEY.match, self.github.signing_keys(user)) if k}
        if not m or m.group(0) not in published:
            raise Stop("Tu clave no está registrada en GitHub como Signing key de tu cuenta.")
        if not self.access():
            raise Stop("Tu cuenta no tiene escritura en el repo de transporte.")
        outside = sorted(self.github.transport_members(self.full) - roster)
        if outside:
            raise Stop(f"El transporte da acceso a cuentas que no son colaboradoras de DRC: {outside}.")

    def append(self, actor_id, roster, kind, n, text, to=None, linear=None, evidence=None):
        user = core.login(actor_id)
        with self.locked():
            seen = object()
            for _ in range(ATTEMPTS):
                self.fetch()
                head = self.head(n)
                if head == seen:
                    raise Stop("El remoto no coincide con la copia local (¿rama borrada o reescrita?).")
                db, _, broken = self.state(roster, [n])
                if n in broken:
                    raise Stop(broken[n])
                result = core.dispatch(db, kind, actor_id, n, text, to, linear, evidence)
                if result.startswith("already-"):
                    return result
                event = {"v": 1, "issue": n, "kind": kind, "actor": actor_id, "text": text.strip()}
                event.update({k: v for k, v in (("to", to), ("linear", linear), ("evidence", evidence)) if v})
                # Checked before every push: access, audience and the issue can change between tries.
                self.writable(user, roster)
                if kind in ("offer", "claim"):
                    self.github.check_issue(n)
                new = self.commit(head, event, user)
                if self.push(n, head, new):
                    self.ok("update-ref", f"refs/dispatch/{n}", new, head or "0" * 40)
                    return result
                seen = head
        raise Stop("El despacho cambió demasiadas veces seguidas; vuelve a intentarlo.")

    def visible(self, actor_id, roster, n=None):
        with self.locked():
            self.fetch()
            db, rejected, broken = self.state(roster, [n] if n else self.issues())
        result = core.visible(db, actor_id, n)
        for r in result:
            r["rechazados"] = [x for x in rejected if x["issue"] == r["issue"]]
        # Issue numbers are public; the reason carries no message content.
        return result + [{"issue": k, "url": f"https://github.com/{core.REPO}/issues/{k}", "invalido": v}
                         for k, v in sorted(broken.items())]

    def check(self, actor_id, roster):
        self.writable(core.login(actor_id), roster)
        with self.locked():
            self.fetch()
        return {"cuenta": core.login(actor_id), "transporte": self.url, "privado": True,
                "escritura": True, "firma": "registrada", "acceso": "solo colaboradores de DRC"}

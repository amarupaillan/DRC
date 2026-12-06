import { spawn } from "node:child_process";

export type ResultadoProceso = {
  /** `null` si el proceso no terminó por sí mismo (corte por tiempo o no arrancó). */
  exitCode: number | null;
  timedOut: boolean;
  /** `true` si el ejecutable no existe o no pudo arrancar. */
  spawnFailed: boolean;
  spawnError: string | null;
  stdout: string;
  stderr: string;
  outputTruncated: boolean;
  durationMs: number;
};

export type OpcionesProceso = {
  cwd: string;
  timeoutMs: number;
  maxOutputBytes?: number;
  /** Variables extra. El proceso NO hereda el entorno del servidor (RU-9). */
  env?: Record<string, string>;
  stdin?: string;
};

/** Entorno fijo: lo mínimo para que un binario arranque, sin credenciales del servidor. */
export function entornoFijo(extra: Record<string, string> = {}): Record<string, string> {
  const base: Record<string, string> = {
    PATH: "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin",
    LANG: "C",
    LC_ALL: "C",
    HOME: process.env.DRC_ENGINE_HOME ?? process.env.HOME ?? "/tmp",
    TMPDIR: process.env.TMPDIR ?? "/tmp",
  };
  if (process.platform === "win32") {
    for (const k of ["SystemRoot", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA"]) {
      if (process.env[k]) base[k] = process.env[k] as string;
    }
    base.PATH = process.env.PATH ?? "";
  }
  return { ...base, ...extra };
}

/**
 * Lanza un motor con argumentos fijos, sin shell (RU-7), con límite de tiempo y de salida (RU-8)
 * y con entorno fijo (RU-9). Nunca lanza una excepción por el resultado del proceso: el
 * adaptador traduce el resultado a `tool_error` cuando corresponde.
 */
export function ejecutarFijo(cmd: string, args: readonly string[], opts: OpcionesProceso): Promise<ResultadoProceso> {
  const max = opts.maxOutputBytes ?? 4 * 1024 * 1024;
  const inicio = Date.now();
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let truncated = false;
    let timedOut = false;
    let settled = false;
    const finish = (r: Partial<ResultadoProceso>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: null,
        timedOut,
        spawnFailed: false,
        spawnError: null,
        stdout,
        stderr,
        outputTruncated: truncated,
        durationMs: Date.now() - inicio,
        ...r,
      });
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cmd, [...args], {
        cwd: opts.cwd,
        env: entornoFijo(opts.env),
        shell: false,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (e) {
      const timerNoop = setTimeout(() => {}, 0);
      clearTimeout(timerNoop);
      settled = true;
      resolve({
        exitCode: null,
        timedOut: false,
        spawnFailed: true,
        spawnError: String((e as Error).message ?? e),
        stdout: "",
        stderr: "",
        outputTruncated: false,
        durationMs: Date.now() - inicio,
      });
      return;
    }
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, opts.timeoutMs);
    const take = (chunk: Buffer, which: "out" | "err") => {
      const text = chunk.toString("utf8");
      const used = stdout.length + stderr.length;
      if (used >= max) {
        truncated = true;
        return;
      }
      const room = max - used;
      const piece = text.length > room ? text.slice(0, room) : text;
      if (piece.length < text.length) truncated = true;
      if (which === "out") stdout += piece;
      else stderr += piece;
    };
    child.stdout?.on("data", (c: Buffer) => take(c, "out"));
    child.stderr?.on("data", (c: Buffer) => take(c, "err"));
    child.on("error", (e) => finish({ spawnFailed: true, spawnError: String(e.message ?? e) }));
    child.on("close", (code) => finish({ exitCode: timedOut ? null : code }));
    if (opts.stdin !== undefined) child.stdin?.end(opts.stdin);
    else child.stdin?.end();
  });
}

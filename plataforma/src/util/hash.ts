import { createHash } from "node:crypto";

/** sha256 en hexadecimal de un texto o de bytes. */
export function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * JSON canónico: claves ordenadas en todos los niveles y sin espacios.
 * Es la misma canonicalización que `docs/pcbqa/CONTRACT.md` fija para `rulesHash`.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return "[" + value.map((v) => canonicalJson(v === undefined ? null : v)).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(obj[k])).join(",") + "}";
}

export function hashJson(value: unknown): string {
  return sha256(canonicalJson(value));
}

/**
 * UUID determinista a partir de una semilla. El generador de placas lo usa para que el mismo
 * objeto lógico (el pad 3 de U1, la conexión «vdd-u1») conserve su identidad entre revisiones:
 * la huella de un hallazgo de KiCad se calcula con el `uuid` de sus items.
 */
export function uuidFrom(seed: string): string {
  const h = sha256("drc.uuid.v1\n" + seed);
  const variant = ((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}

/** Identificador corto, ordenable por fecha y único por ejecución. */
export function nuevoId(prefijo: string): string {
  const t = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  const r = createHash("sha256")
    .update(String(process.hrtime.bigint()) + Math.random())
    .digest("hex")
    .slice(0, 6);
  return `${prefijo}-${t}-${r}`;
}

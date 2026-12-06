const SECCIONES = ["violations", "unconnected_items", "schematic_parity"] as const;

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function esMarca(v: unknown): boolean {
  if (!esObjeto(v) || typeof v.type !== "string" || typeof v.description !== "string" || typeof v.severity !== "string") return false;
  if (v.excluded !== undefined && typeof v.excluded !== "boolean") return false;
  if (v.items === undefined) return true;
  return Array.isArray(v.items) && v.items.every((it: unknown) =>
    esObjeto(it) && typeof it.description === "string" && (it.uuid == null || typeof it.uuid === "string") &&
    (it.pos == null || (esObjeto(it.pos) && Number.isFinite(it.pos.x) && Number.isFinite(it.pos.y))));
}

/** Ambos flujos requieren la misma estructura antes de interpretar ausencia de hallazgos. */
export function parsearDrc(bytes: Uint8Array) {
  const r: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!esObjeto(r) || r.coordinate_units !== "mm" ||
      !SECCIONES.every(k => Array.isArray(r[k]) && r[k].every(esMarca)) ||
      !Array.isArray(r.ignored_checks) || !r.ignored_checks.every(v => esObjeto(v) && typeof v.key === "string" && typeof v.description === "string") ||
      !Array.isArray(r.included_severities) || !r.included_severities.every(v => typeof v === "string")) {
    throw new Error("Formato DRC inválido.");
  }
  return r;
}

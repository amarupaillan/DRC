const UUID = /^(?:[a-f0-9]{8}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;

export function uuidKiCad(...valores: string[]): string | null {
  return valores.find((valor) => UUID.test(valor))?.toLowerCase() ?? null;
}

export function asignarId(usados: Map<string, number>, base: string): string {
  const n = (usados.get(base) ?? 0) + 1;
  usados.set(base, n);
  return n === 1 ? base : `${base}~${n}`;
}

export function idHuella(usados: Map<string, number>, uuid: string | null, referencia: string | null, huella: string): string {
  return asignarId(usados, uuid ?? `huella:${JSON.stringify([referencia, referencia ? null : huella])}`);
}

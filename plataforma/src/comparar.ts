import type { Corrida, Hallazgo } from "./modelo/tipos.ts";

function mismasReferencias(a: Hallazgo, b: Hallazgo) {
  return (
    a.ruleCode === b.ruleCode &&
    a.references.length > 0 &&
    JSON.stringify([...a.references].sort()) ===
      JSON.stringify([...b.references].sort())
  );
}
function mismaPosicion(a: Hallazgo, b: Hallazgo) {
  function posiciones(h: Hallazgo) {
    return h.items
      .map((i) => JSON.stringify([i.identidad, i.posicion?.x, i.posicion?.y]))
      .sort();
  }
  return JSON.stringify(posiciones(a)) === JSON.stringify(posiciones(b));
}

export function compararCorridas(a: Corrida, b: Corrida) {
  const motivos: string[] = [];
  const engineVersionChanged = a.engine.version !== b.engine.version;
  if (a.projectId !== b.projectId || a.checkType !== b.checkType)
    motivos.push("origen_distinto");
  if (a.rulesHash !== b.rulesHash) motivos.push("rules_changed");
  if (
    a.rulesHash === null &&
    b.rulesHash === null &&
    (engineVersionChanged || !a.engine.version)
  )
    motivos.push("rules_unknown");
  if (
    ![a.result, b.result].every((r) => ["findings", "no_findings"].includes(r))
  )
    motivos.push("incompleta");
  const estados = {
    resolved: 0,
    new: 0,
    moved: 0,
    excluded: 0,
    still_present: 0,
  };
  const metricas: {
    nombre: string;
    unidad: string;
    antes: number;
    despues: number;
    delta: number;
  }[] = [];
  if (!motivos.length) {
    const pendientes = new Set(b.findings);
    const parejas = new Map<Hallazgo, Hallazgo>();
    // Primero reserva coincidencias fuertes para evitar que una identidad nueva consuma una exacta.
    for (const coincide of [
      (x: Hallazgo, y: Hallazgo) =>
        x.fingerprint === y.fingerprint && mismaPosicion(x, y),
      (x: Hallazgo, y: Hallazgo) => x.fingerprint === y.fingerprint,
      mismasReferencias,
    ]) {
      for (const x of a.findings) {
        if (parejas.has(x)) continue;
        const y = [...pendientes].find((c) => coincide(x, c));
        if (y) {
          parejas.set(x, y);
          pendientes.delete(y);
        }
      }
    }
    for (const x of a.findings) {
      const y = parejas.get(x);
      if (
        y?.excluded ||
        (!y && (x.excluded || b.coverage.ignoredChecks.includes(x.ruleCode)))
      )
        estados.excluded++;
      else if (!y) estados.resolved++;
      else if (x.excluded) estados.new++;
      else if (x.fingerprint !== y.fingerprint || !mismaPosicion(x, y))
        estados.moved++;
      else estados.still_present++;
    }
    for (const y of pendientes) estados[y.excluded ? "excluded" : "new"]++;
    for (const v of b.valores) {
      const antes = a.valores.find(
        (m) => m.id === v.id && m.unidad === v.unidad,
      )?.valor;
      if (antes != null && v.valor != null)
        metricas.push({
          nombre: v.nombre,
          unidad: v.unidad,
          antes,
          despues: v.valor,
          delta: v.valor - antes,
        });
    }
  }
  return {
    prueba: a.nombre,
    checkType: a.checkType,
    comparable: !motivos.length,
    motivos,
    engineVersionChanged,
    estados: motivos.length ? null : estados,
    metricas,
  };
}

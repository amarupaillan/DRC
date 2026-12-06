import type { Citado, Componente, Diseno, Fuente, Nivel, PuntoConsumo } from "./tipos.ts";

export type PotenciaComponente = {
  ref: string;
  /** Tensión de alimentación usada en el cálculo. */
  tension_V: number | null;
  corriente_activa_mA: number | null;
  potencia_activa_mW: number;
  potencia_reposo_mW: number;
  /** Promedio ponderado por el ciclo de trabajo. Es la que entra al cálculo térmico en régimen permanente. */
  potencia_media_mW: number;
  ciclo_trabajo: number;
  /** Peor nivel de confianza entre los datos usados. */
  nivel: Nivel;
  fuentes: { dato: string; nivel: Nivel; fuente: Fuente | null }[];
  /** Supuestos que el informe debe mostrar. */
  notas: string[];
};

const ORDEN: Nivel[] = ["normativo", "fabricante", "referencia", "requisito", "derivado", "heuristica"];
const peor = (a: Nivel, b: Nivel): Nivel => (ORDEN.indexOf(a) >= ORDEN.indexOf(b) ? a : b);

function potenciaPunto(
  p: PuntoConsumo,
  tension: number | null,
  escala: number,
  ref: string,
  etiqueta: string,
  acc: { nivel: Nivel; fuentes: PotenciaComponente["fuentes"]; notas: string[] },
): { mW: number; mA: number | null } | null {
  const reg = (dato: string, c: Citado) => {
    acc.fuentes.push({ dato: `${ref} ${dato}`, nivel: c.nivel, fuente: c.fuente });
    acc.nivel = peor(acc.nivel, c.nivel);
  };
  if (p.corriente_mA) {
    const v = tension ?? p.tension_medida_V?.valor ?? null;
    if (v === null) return null;
    reg(`corriente ${etiqueta} (${p.descripcion})`, p.corriente_mA);
    if (p.tension_medida_V) {
      reg(`tensión de la medición ${etiqueta}`, p.tension_medida_V);
      if (tension !== null && Math.abs(tension - p.tension_medida_V.valor) > 0.01 * p.tension_medida_V.valor) {
        acc.nivel = peor(acc.nivel, "heuristica");
        acc.notas.push(
          `${ref}: la corriente ${etiqueta} se midió a ${p.tension_medida_V.valor} V y el diseño alimenta a ${tension} V. Se asume la misma corriente (válido si el núcleo se alimenta por un regulador lineal interno).`,
        );
      }
    }
    const mA = p.corriente_mA.valor * escala;
    return { mW: mA * v, mA };
  }
  if (p.potencia_mW) {
    reg(`potencia ${etiqueta} (${p.descripcion})`, p.potencia_mW);
    return { mW: p.potencia_mW.valor * escala, mA: tension ? (p.potencia_mW.valor * escala) / tension : null };
  }
  return null;
}

/** Potencia disipada por un componente, o `null` si no declara operación o le falta un dato. */
export function potenciaDe(d: Diseno, c: Componente): PotenciaComponente | null {
  const op = c.operacion;
  if (!op) return null;
  const tension = c.alimentacion ? d.redes.find((r) => r.nombre === c.alimentacion!.red)?.tension_V ?? null : null;
  const acc = { nivel: "fabricante" as Nivel, fuentes: [] as PotenciaComponente["fuentes"], notas: [] as string[] };
  const escala = op.escala_frecuencia;
  const activo = potenciaPunto(op.activo, tension, escala, c.ref, "activa", acc);
  if (!activo) return null;
  if (escala !== 1) {
    acc.nivel = peor(acc.nivel, "heuristica");
    acc.notas.push(`${c.ref}: consumo activo escalado linealmente a ${Math.round(escala * 100)} % de la frecuencia del punto de hoja de datos. Ignora la parte estática del consumo.`);
  }
  let reposo = 0;
  if (op.ciclo_trabajo < 1) {
    if (!op.reposo) return null;
    const r = potenciaPunto(op.reposo, tension, 1, c.ref, "en reposo", acc);
    if (!r) return null;
    reposo = r.mW;
    acc.notas.push(`${c.ref}: la potencia media usa un ciclo de trabajo de ${op.ciclo_trabajo}. Vale para régimen térmico permanente solo si el periodo del ciclo es mucho menor que la constante de tiempo térmica.`);
  }
  const media = op.ciclo_trabajo * activo.mW + (1 - op.ciclo_trabajo) * reposo;
  return {
    ref: c.ref,
    tension_V: tension,
    corriente_activa_mA: activo.mA,
    potencia_activa_mW: activo.mW,
    potencia_reposo_mW: reposo,
    potencia_media_mW: media,
    ciclo_trabajo: op.ciclo_trabajo,
    nivel: acc.nivel === "fabricante" && (escala !== 1 || op.ciclo_trabajo < 1) ? "derivado" : acc.nivel,
    fuentes: acc.fuentes,
    notas: acc.notas,
  };
}

export function potencias(d: Diseno): Map<string, PotenciaComponente> {
  const out = new Map<string, PotenciaComponente>();
  for (const c of d.componentes) {
    const p = potenciaDe(d, c);
    if (p) out.set(c.ref, p);
  }
  return out;
}

/** Corriente que circula por una red: la declarada, o la suma de las corrientes activas de lo que alimenta. */
export function corrienteRed(d: Diseno, red: string, pots: Map<string, PotenciaComponente> = potencias(d)): { A: number; origen: string } | null {
  const r = d.redes.find((x) => x.nombre === red);
  if (r?.corriente_A) return { A: r.corriente_A.valor, origen: `declarada (${r.corriente_A.nivel})` };
  let total = 0;
  const refs: string[] = [];
  for (const c of d.componentes) {
    if (c.alimentacion?.red !== red) continue;
    const p = pots.get(c.ref);
    if (!p || p.corriente_activa_mA === null) return null;
    total += p.corriente_activa_mA / 1000;
    refs.push(c.ref);
  }
  return refs.length ? { A: total, origen: `suma de corrientes activas de ${refs.join(", ")}` } : null;
}

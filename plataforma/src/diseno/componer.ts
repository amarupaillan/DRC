// Compone una placa nueva con bloques probados: contorno y agujeros de una plantilla, cada bloque
// movido como cuerpo rígido con su ruteo, y las redes entre bloques listadas para el autorruteador.
import { createHash } from "node:crypto";
import {
  atomo, capa, clonar, escribir, esAtomo, esLista, fmt, hijo, hijos, leer, mover, moverPunto, nombre, num, poner, red, texto,
  MOVIDA_NULA, type Lista, type Movida, type Nodo, type Pt,
} from "./sexpr.ts";
import { cajaEnPlaca, extraerReferencia, leerHuella, type Borde, type Referencia } from "./referencia.ts";
import { claseDeRed, clasesDeInterfaz, type ClaseInterfaz } from "./clases.ts";
import { islas, leerPlaca } from "./evaluar.ts";
import { cobreJunto, podarColgantes } from "./colgantes.ts";

export interface PedidoBloque {
  id: string;
  /** Borde donde va el conector del bloque. Por defecto, el mismo que en la referencia. */
  borde?: Borde;
  /** Distancia en mm desde el inicio del borde (izquierda en N/S, arriba en E/O) al conector. */
  posicion?: number;
  /** Posición absoluta del ancla y giro, si se quiere fijar a mano. */
  x?: number;
  y?: number;
  giro?: number;
}
/** Agujero de montaje, en mm desde la esquina superior izquierda del contorno. */
export interface AgujeroFicha { x: number; y: number; diametro?: number }
export interface FichaPlaca {
  nombre: string;
  /** Referencia de la que salen bloques, encabezado, apilado y clases de red. */
  fuente: string;
  /**
   * "referencia" conserva el contorno, los agujeros y los textos de la fuente. Con contorno nuevo, cada
   * agujero copia la huella de agujero de montaje de la referencia; `diametro` (mm) cambia su taladro.
   */
  contorno: "referencia" | { ancho: number; alto: number; radio?: number; agujeros: AgujeroFicha[] };
  /** "todos" toma todos los bloques de la referencia (prueba de ida y vuelta). */
  bloques: "todos" | PedidoBloque[];
  notas?: string[];
}
export interface InformeComposicion {
  nombre: string;
  fuente: { id: string; sha256: string; version: string };
  contorno_mm: [number, number];
  bloques: { id: string; refs: number; movida: Movida | null; ubicacion: string }[];
  /** Pistas y vías copiadas de los bloques; `podadas` son las que quedaron colgando y se quitaron. */
  pistas: { conservadas: number; descartadas: number; podadas: number };
  vias: { podadas: number };
  /** Cobre que ya colgaba en la referencia: se deja como está (no lo creó la composición). */
  colgantesDeReferencia: number;
  agujeros: { ref: string; x: number; y: number; diametro: number; huella: string }[];
  /** Redes con dos o más islas de cobre después de copiar el ruteo de los bloques. */
  redesPorRutear: string[];
  /** Redes partidas que dependen del relleno de una zona (se confirman con el DRC). */
  redesPorZona: string[];
  ruteo: { redes: number; completas: number };
  clases: Record<string, number>;
  avisos: string[];
}

type Rect = [number, number, number, number];
const ANGULO: Record<Borde, number> = { E: 0, N: 90, O: 180, S: 270 };
const solapan = (a: Rect, b: Rect, m = 0) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;
const dentro = (a: Rect, b: Rect) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
/** Dentro de `b` salvo hacia el borde `borde`, por donde un conector puede asomar. */
const dentroSalvo = (a: Rect, b: Rect, borde: Borde) =>
  (borde === "O" || a[0] >= b[0]) && (borde === "N" || a[1] >= b[1]) && (borde === "E" || a[2] <= b[2]) && (borde === "S" || a[3] <= b[3]);
/** Dos movidas son la misma si llevan dos puntos cualesquiera al mismo lugar. */
const mismaMovida = (a: Movida | null, b: Movida | null) => [{ x: 0, y: 0 }, { x: 100, y: 37 }].every((p) => {
  const q = moverPunto(p, a ?? MOVIDA_NULA), r = moverPunto(p, b ?? MOVIDA_NULA);
  return Math.hypot(q.x - r.x, q.y - r.y) < 1e-6;
});

function rectMovido(r: Rect, m: Movida | null): Rect {
  if (!m) return r;
  const pts = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(([x, y]) => moverPunto({ x, y }, m));
  return [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y))];
}

function idEstable(semilla: string): string {
  const h = createHash("sha256").update(semilla).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
function renovarIds(n: Lista, semilla: string, k = { i: 0 }) {
  for (const c of n) {
    if (!esLista(c)) continue;
    if ((nombre(c) === "uuid" || nombre(c) === "tstamp") && esAtomo(c[1])) c[1] = { a: idEstable(`${semilla}:${k.i++}`), q: c[1].q };
    else renovarIds(c, semilla, k);
  }
}

function puntos(n: Lista): Pt[] {
  const out: Pt[] = [];
  for (const k of ["start", "end", "at", "mid"]) { const p = hijo(n, k); if (p) out.push({ x: num(p, 1), y: num(p, 2) }); }
  return out;
}

/** Nombres de la biblioteca MountingHole de KiCad para los taladros de tornillos métricos. */
const METRICA: Record<string, string> = { "2.2": "M2", "2.7": "M2.5", "3.2": "M3", "4.3": "M4", "5.3": "M5", "6.4": "M6" };
const taladroDe = (n: Lista) => Math.max(0, ...hijos(n, "pad").map((p) => num(hijo(p, "drill"), 1)));

/**
 * Cambia el taladro de una copia de la huella de agujero: pad NPTH, círculos de patio y de comentario
 * y nombre de biblioteca. Los radios de los círculos crecen lo mismo que el diámetro, como en la
 * biblioteca de KiCad (M2.5: taladro 2.7, cabeza 2.7, patio 2.95; M3: 3.2, 3.2, 3.45). Devuelve si hubo cambio.
 */
function ajustarDiametro(n: Lista, d: number): boolean {
  if (!Number.isFinite(d) || d < 1 || d > 8) throw new Error(`Diámetro de agujero fuera de rango: ${d} mm (1 a 8 mm).`);
  const d0 = taladroDe(n);
  if (!d0) throw new Error("La huella de agujero de montaje de la referencia no tiene taladro.");
  if (Math.abs(d - d0) < 1e-6) return false;
  for (const p of hijos(n, "pad")) {
    const sz = hijo(p, "size"), dr = hijo(p, "drill");
    poner(sz, 1, d); poner(sz, 2, d); poner(dr, 1, d);
  }
  for (const c of hijos(n, "fp_circle")) {
    const ce = hijo(c, "center"), en = hijo(c, "end");
    const r = Math.hypot(num(en, 1) - num(ce, 1), num(en, 2) - num(ce, 2));
    poner(en, 1, num(ce, 1) + r + (d - d0)); poner(en, 2, num(ce, 2));
  }
  const m = METRICA[fmt(d)];
  n[1] = atomo(`MountingHole:MountingHole_${fmt(d)}mm${m ? `_${m}` : ""}`, true);
  const descr = hijo(n, "descr"), tags = hijo(n, "tags");
  if (descr) descr[1] = atomo(`Mounting Hole ${fmt(d)}mm, no annular${m ? `, ${m}` : ""}`, true);
  if (tags) tags[1] = atomo(`mounting hole ${fmt(d)}mm no annular${m ? ` ${m.toLowerCase()}` : ""}`, true);
  return true;
}
/** Caja que ocupa un agujero: su patio (círculo CrtYd) o, si no tiene, el taladro. */
function cajaAgujero(n: Lista, x: number, y: number): Rect {
  let r = taladroDe(n) / 2;
  for (const c of hijos(n, "fp_circle")) if (/\.CrtYd$/.test(capa(c))) {
    const ce = hijo(c, "center"), en = hijo(c, "end");
    r = Math.max(r, Math.hypot(num(en, 1) - num(ce, 1), num(en, 2) - num(ce, 2)));
  }
  return [x - r, y - r, x + r, y + r];
}

/** Pistas y vías que ya colgaban en la placa probada, por su texto de origen. Se calcula una vez por referencia. */
const colgabanEn = new WeakMap<Referencia, Set<string>>();
function colgantesDeReferencia(ref: Referencia, tabla: Map<string, string>): Set<string> {
  const hecho = colgabanEn.get(ref);
  if (hecho) return hecho;
  const origen = new Map<Lista, string>();
  const nodos: Lista[] = [];
  for (const b of ref.bloques) {
    for (const s of [...b.huellas, ...b.zonas]) nodos.push(leer(s)[0] as Lista);
    for (const s of b.pistas) { const n = leer(s)[0] as Lista; origen.set(n, s); nodos.push(n); }
  }
  for (const s of ref.planos) nodos.push(leer(s)[0] as Lista);
  for (const m of ref.mecanicas) nodos.push(leer(m.nodo)[0] as Lista);
  const r = podarColgantes(nodos, tabla, ref.mecanica.capasCobre);
  const out = new Set([...r.quitar].map((n) => origen.get(n)!));
  colgabanEn.set(ref, out);
  return out;
}

/** Glob de KiCad (`*` y `?`) para los patrones de clases de red. */
const glob = (patron: string) => new RegExp("^" + patron.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");

export function componer(ficha: FichaPlaca, ref: Referencia, pro: Record<string, unknown>): { pcb: string; pro: Record<string, unknown>; informe: InformeComposicion } {
  const avisos: string[] = [];
  const tabla = new Map(ref.tablaRedes.map((r) => [r.numero, r.nombre]));
  const conservarContorno = ficha.contorno === "referencia";
  const [rx0, ry0] = ref.mecanica.caja;
  const caja: Rect = ficha.contorno === "referencia"
    ? ref.mecanica.caja
    : [rx0, ry0, rx0 + ficha.contorno.ancho, ry0 + ficha.contorno.alto];

  // Pedidos: el módulo siempre va; "todos" reproduce la referencia.
  const pedidos: PedidoBloque[] = ficha.bloques === "todos" ? ref.bloques.map((b) => ({ id: b.id })) : [...ficha.bloques];
  if (ref.modulo && !pedidos.some((p) => p.id === "modulo")) pedidos.unshift({ id: "modulo" });
  const porId = new Map(ref.bloques.map((b) => [b.id, b]));
  for (const p of pedidos) if (!porId.has(p.id)) throw new Error(`Bloque desconocido «${p.id}». Disponibles: ${ref.bloques.map((b) => b.id).join(", ")}.`);
  if (new Set(pedidos.map((p) => p.id)).size !== pedidos.length) throw new Error("Hay bloques repetidos en la ficha.");

  // Huellas de cada bloque, ya leídas, para colisiones y bordes.
  const huellasDe = new Map(ref.bloques.map((b) => [b.id, b.huellas.map((s) => leerHuella(leer(s)[0] as Lista, tabla))]));
  /** `etiqueta` nombra el agujero pedido en la ficha cuando un bloque choca con él. */
  const ocupado: { bloque: string; r: Rect; etiqueta?: string }[] = [];
  const agujeros: { x: number; y: number; nodo: Lista; ref?: string }[] = [];
  if (conservarContorno) for (const m of ref.mecanicas) agujeros.push({ x: m.x, y: m.y, nodo: leer(m.nodo)[0] as Lista });
  else {
    const plantilla = ref.mecanicas.find((m) => /MountingHole/i.test(m.huella));
    if (ficha.contorno !== "referencia" && ficha.contorno.agujeros.length && !plantilla) throw new Error("La referencia no tiene una huella de agujero de montaje para copiar.");
    for (const [i, a] of (ficha.contorno as { agujeros: AgujeroFicha[] }).agujeros.entries()) {
      const n = leer(plantilla!.nodo)[0] as Lista;
      if (a.diametro !== undefined && ajustarDiametro(n, a.diametro)) avisos.push(`H${i + 1}: huella de agujero adaptada de ${plantilla!.huella} (${plantilla!.ref}) a taladro de ${fmt(a.diametro)} mm.`);
      mover(n, { dx: rx0 + a.x - plantilla!.x, dy: ry0 + a.y - plantilla!.y, giro: 0, centro: { x: 0, y: 0 } });
      renovarIds(n, `${ficha.nombre}:agujero:${i}`);
      for (const p of hijos(n, "property").concat(hijos(n, "fp_text"))) if (texto(p, 1) === "Reference" || texto(p, 1) === "reference") p[2] = atomo(`H${i + 1}`, true);
      agujeros.push({ x: rx0 + a.x, y: ry0 + a.y, nodo: n, ref: `H${i + 1}` });
    }
  }
  // Un agujero pedido ocupa su patio (la cabeza del tornillo), no solo el taladro.
  for (const a of agujeros) ocupado.push(a.ref
    ? { bloque: "agujero", r: cajaAgujero(a.nodo, a.x, a.y), etiqueta: `el agujero ${a.ref}` }
    : { bloque: "agujero", r: cajaEnPlaca(leerHuella(a.nodo, tabla)) });

  // Ubicación: primero lo fijado a mano, luego los bloques de borde, al final los interiores.
  const movidas = new Map<string, Movida | null>();
  const ubicacion = new Map<string, string>();
  const interior: Rect = [caja[0] + 0.3, caja[1] + 0.3, caja[2] - 0.3, caja[3] - 0.3];
  const rectsDe = (id: string, m: Movida | null) => huellasDe.get(id)!.map((h) => ({ ref: h.ref, r: rectMovido(cajaEnPlaca(h), m) }));
  /** Primer motivo por el que el bloque no puede ir ahí, o null si cabe. */
  const motivo = (id: string, m: Movida | null, exentos?: { refs: Set<string>; borde: Borde }): string | null => {
    for (const { ref: r, r: rr } of rectsDe(id, m)) {
      // El conector que asoma se mide contra el contorno, como el tope con que se elige su posición.
      if (exentos?.refs.has(r) ? !dentroSalvo(rr, [caja[0] - 1e-6, caja[1] - 1e-6, caja[2] + 1e-6, caja[3] + 1e-6], exentos.borde) : !dentro(rr, interior)) return `${r} sale del contorno`;
      for (const o of ocupado) {
        if (!solapan(rr, o.r)) continue;
        // Dos bloques que no se movieron ya convivían así en la placa probada.
        if (o.bloque !== "agujero" && !m && !movidas.get(o.bloque)) continue;
        if (o.bloque === "agujero" && !m && conservarContorno) continue;
        return `${r} choca con ${o.etiqueta ?? o.bloque}`;
      }
    }
    return null;
  };
  const choca = (id: string, m: Movida | null, exentos?: { refs: Set<string>; borde: Borde }) => motivo(id, m, exentos) !== null;
  /** Agujeros pedidos que el bloque pisaría en la posición `m`. */
  const agujerosEn = (id: string, m: Movida | null) => [...new Set(rectsDe(id, m).flatMap(({ r }) => ocupado.filter((o) => o.etiqueta && solapan(r, o.r)).map((o) => o.etiqueta!)))];
  const fijar = (id: string, m: Movida | null, como: string) => {
    if (m && mismaMovida(m, null)) m = null;
    movidas.set(id, m);
    ubicacion.set(id, como);
    for (const { r } of rectsDe(id, m)) ocupado.push({ bloque: id, r });
  };
  const orden = [...pedidos].sort((a, b) => {
    const peso = (p: PedidoBloque) => (p.x !== undefined ? 0 : p.id === "modulo" ? 1 : porId.get(p.id)!.bordeAncla || p.borde ? 2 : 3);
    return peso(a) - peso(b);
  });
  for (const p of orden) {
    const b = porId.get(p.id)!;
    if (p.x !== undefined && p.y !== undefined) {
      fijar(p.id, { dx: p.x - b.origen.x, dy: p.y - b.origen.y, giro: p.giro ?? 0, centro: { x: b.origen.x, y: b.origen.y } }, "fijada en la ficha");
      if (choca(p.id, movidas.get(p.id)!)) avisos.push(`${p.id}: la posición fijada en la ficha choca con otro bloque o sale del contorno.`);
      continue;
    }
    if (conservarContorno && !p.borde && p.posicion === undefined) {
      fijar(p.id, null, "como en la referencia");
      continue;
    }
    const borde = p.borde ?? b.bordeAncla;
    const ancla = huellasDe.get(p.id)!.find((h) => h.ref === b.ancla)!;
    if (borde) {
      const sale = ref.mecanica.conectoresBorde.find((c) => c.ref === b.ancla)?.sobresale_mm ?? 0;
      const giro = b.bordeAncla ? (((ANGULO[borde] - ANGULO[b.bordeAncla]) % 360) + 360) % 360 : 0;
      const centro = { x: b.origen.x, y: b.origen.y };
      const r0 = rectMovido(cajaEnPlaca(ancla), { dx: 0, dy: 0, giro, centro });
      const normal = { N: caja[1] - sale - r0[1], S: caja[3] + sale - r0[3], O: caja[0] - sale - r0[0], E: caja[2] + sale - r0[2] }[borde];
      const horizontal = borde === "N" || borde === "S";
      const largo = horizontal ? caja[2] - caja[0] : caja[3] - caja[1];
      const medio = horizontal ? (r0[0] + r0[2]) / 2 : (r0[1] + r0[3]) / 2;
      const inicio = horizontal ? caja[0] : caja[1];
      const ancho = horizontal ? r0[2] - r0[0] : r0[3] - r0[1];
      const pedido = p.posicion !== undefined ? inicio + p.posicion : (b.bordeAncla === borde ? medio : inicio + largo / 2);
      const deseado = Math.min(Math.max(pedido, inicio + ancho / 2), inicio + largo - ancho / 2);
      // El ancla y los demás conectores del bloque que estaban en ese mismo borde pueden asomar.
      // Solo hacia ese borde: a lo largo del borde, el conector tiene que quedar dentro de la placa.
      const alBorde = { refs: new Set(ref.mecanica.conectoresBorde.filter((c) => c.borde === b.bordeAncla && b.refs.includes(c.ref)).map((c) => c.ref)), borde };
      alBorde.refs.add(b.ancla);
      let hecho = false;
      for (let k = 0; k <= largo * 4 && !hecho; k++) {
        const paso = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5;
        const a = deseado + paso - medio;
        const m: Movida = horizontal ? { dx: a, dy: normal, giro, centro } : { dx: normal, dy: a, giro, centro };
        if (!choca(p.id, m, alBorde)) {
          fijar(p.id, m, `borde ${borde}, ${(deseado + paso - inicio).toFixed(1)} mm`);
          hecho = true;
          const a0 = deseado - medio;
          const estorban = paso ? agujerosEn(p.id, horizontal ? { dx: a0, dy: normal, giro, centro } : { dx: normal, dy: a0, giro, centro }) : [];
          if (estorban.length) avisos.push(`${p.id}: su lugar preferido en el borde ${borde} pisa ${estorban.join(", ")}; quedó a ${Math.abs(paso).toFixed(1)} mm de ese lugar.`);
        }
      }
      if (!hecho) {
        const a = deseado - medio;
        const m: Movida = horizontal ? { dx: a, dy: normal, giro, centro } : { dx: normal, dy: a, giro, centro };
        throw new Error(`No cabe el bloque «${p.id}» en el borde ${borde} (en su lugar preferido: ${motivo(p.id, m, alBorde)}). Agranda la placa, cambia el borde o quita bloques.`);
      }
      continue;
    }
    // Interior: lo más cerca posible de su lugar en la referencia, en anillos de 1 mm.
    let hecho = false;
    const radio = Math.ceil(Math.max(caja[2] - caja[0], caja[3] - caja[1]));
    const dx0 = Math.min(0, caja[2] - (b.caja[2])) + Math.max(0, caja[0] - b.caja[0]);
    const dy0 = Math.min(0, caja[3] - (b.caja[3])) + Math.max(0, caja[1] - b.caja[1]);
    for (let r = 0; r <= radio && !hecho; r++) {
      for (let i = -r; i <= r && !hecho; i++) for (const [ox, oy] of [[i, -r], [i, r], [-r, i], [r, i]]) {
        if (r > 0 && Math.abs(ox) !== r && Math.abs(oy) !== r) continue;
        const m: Movida | null = conservarContorno && r === 0 && !dx0 && !dy0 ? null : { dx: dx0 + ox, dy: dy0 + oy, giro: 0, centro: { x: b.origen.x, y: b.origen.y } };
        if (!choca(p.id, m)) {
          fijar(p.id, m, r === 0 && !dx0 && !dy0 ? "como en la referencia" : `interior, a ${Math.hypot(dx0 + ox, dy0 + oy).toFixed(1)} mm de su lugar`);
          hecho = true;
          const estorban = r > 0 ? agujerosEn(p.id, conservarContorno && !dx0 && !dy0 ? null : { dx: dx0, dy: dy0, giro: 0, centro: { x: b.origen.x, y: b.origen.y } }) : [];
          if (estorban.length) avisos.push(`${p.id}: su lugar preferido pisa ${estorban.join(", ")}; quedó a ${Math.hypot(ox, oy).toFixed(1)} mm de ese lugar.`);
          break;
        }
      }
    }
    if (!hecho) throw new Error(`No cabe el bloque «${p.id}» en el contorno: agranda la placa o quita bloques.`);
  }

  // Ruteo: cada pista se queda si no depende de un bloque ausente o movido de otra forma.
  const elegidos = new Set(pedidos.map((p) => p.id));
  const bloquesDeRed = new Map<string, Set<string>>();
  for (const b of ref.bloques) {
    for (const r of b.redesInternas) bloquesDeRed.set(r, new Set([b.id]));
    for (const pt of b.puertos) bloquesDeRed.set(pt.red, new Set([b.id, ...pt.hacia]));
  }
  const nodos: { tipo: "huella" | "pista" | "zona" | "otro"; n: Lista; fuente?: string }[] = [];
  let conservadas = 0, descartadas = 0;
  for (const p of pedidos) {
    const b = porId.get(p.id)!;
    const m = movidas.get(p.id) ?? null;
    const zonaPropia: Rect = [b.caja[0] - 1, b.caja[1] - 1, b.caja[2] + 1, b.caja[3] + 1];
    for (const s of b.huellas) { const n = leer(s)[0] as Lista; if (m) mover(n, m); nodos.push({ tipo: "huella", n }); }
    for (const s of b.pistas) {
      const n = leer(s)[0] as Lista;
      const r = red(n, tabla);
      const otros = [...(bloquesDeRed.get(r) ?? [])];
      const juntos = otros.every((o) => elegidos.has(o) && mismaMovida(movidas.get(o) ?? null, m));
      const local = puntos(n).every((q) => q.x >= zonaPropia[0] && q.x <= zonaPropia[2] && q.y >= zonaPropia[1] && q.y <= zonaPropia[3]);
      if (!juntos && !local) { descartadas++; continue; }
      if (m) mover(n, m);
      nodos.push({ tipo: "pista", n, fuente: s });
      conservadas++;
    }
    for (const s of b.zonas) { const n = leer(s)[0] as Lista; if (m) mover(n, m); nodos.push({ tipo: "zona", n }); }
  }

  // Planos: los de la referencia; con contorno nuevo, el polígono pasa a ser el contorno.
  for (const s of ref.planos) {
    const n = leer(s)[0] as Lista;
    if (!conservarContorno) {
      const pol = hijo(n, "polygon");
      const pts = pol && hijo(pol, "pts");
      if (pts) pts.splice(1, pts.length - 1, ...[[caja[0], caja[1]], [caja[2], caja[1]], [caja[2], caja[3]], [caja[0], caja[3]]].map(([x, y]) => [atomo("xy"), atomo(x), atomo(y)]));
    }
    nodos.push({ tipo: "zona", n });
  }
  for (const a of agujeros) nodos.push({ tipo: "huella", n: a.nodo });

  // Cobre colgante: pistas y vías que llevaban a bloques ausentes o movidos y ahora no llevan a nada.
  // Solo se poda lo que la composición dejó colgando; lo que ya colgaba en la referencia no se toca.
  const yaColgaba = colgantesDeReferencia(ref, tabla);
  const protegido = (x: { fuente?: string }) => x.fuente !== undefined && yaColgaba.has(x.fuente);
  const fuenteDe = new Map(nodos.map((x) => [x.n, x]));
  const poda = podarColgantes(nodos.map((x) => x.n), tabla, ref.mecanica.capasCobre, (n) => protegido(fuenteDe.get(n) ?? {}));
  const colgantesReferencia = nodos.filter(protegido).length;
  for (let i = nodos.length - 1; i >= 0; i--) if (poda.quitar.has(nodos[i].n)) nodos.splice(i, 1);
  conservadas -= poda.pistas + poda.vias;
  if (poda.pistas + poda.vias) avisos.push(`Se podaron ${poda.pistas} pistas y ${poda.vias} vías que quedaron colgando al quitar o mover bloques (las ${colgantesReferencia} que ya colgaban en la referencia se dejan).`);

  // Cobre que queda junto a un agujero pedido: se avisa; el DRC decide si incumple la separación.
  for (const a of agujeros) {
    if (!a.ref) continue;
    const pad = hijo(a.nodo, "pad");
    const radio = taladroDe(a.nodo) / 2 + num(hijo(pad ?? [], "clearance"), 1, 0);
    const c = cobreJunto(nodos.filter((x) => x.n !== a.nodo).map((x) => x.n), { x: a.x, y: a.y }, radio);
    if (c.pistas || c.vias || c.pads.length) avisos.push(`${a.ref}: hay cobre a menos de ${fmt(radio)} mm del centro del agujero (${c.pistas} pistas, ${c.vias} vías, ${c.pads.length} pads${c.pads.length ? `: ${c.pads.slice(0, 6).join(", ")}` : ""}). Lo confirma el DRC.`);
  }

  // Contorno.
  const contorno: Lista[] = [];
  if (conservarContorno) for (const s of ref.mecanica.contorno) contorno.push(leer(s)[0] as Lista);
  else {
    const linea = ref.mecanica.contorno.map((s) => leer(s)[0] as Lista).find((n) => nombre(n) === "gr_line");
    if (!linea) throw new Error("La referencia no tiene una línea de contorno que sirva de modelo.");
    const r = Math.min((ficha.contorno as Exclude<FichaPlaca["contorno"], "referencia">).radio ?? 0, (caja[2] - caja[0]) / 2, (caja[3] - caja[1]) / 2);
    const [x0, y0, x1, y1] = caja;
    const seg = (a: Pt, b: Pt, mid?: Pt) => {
      const n = clonar(linea);
      if (mid) { n[0] = atomo("gr_arc"); n.splice(2, 0, [atomo("mid"), atomo(mid.x), atomo(mid.y)]); }
      poner(hijo(n, "start"), 1, a.x); poner(hijo(n, "start"), 2, a.y);
      poner(hijo(n, "end"), 1, b.x); poner(hijo(n, "end"), 2, b.y);
      renovarIds(n, `${ficha.nombre}:contorno:${contorno.length}`);
      contorno.push(n);
    };
    const k = r * (1 - Math.SQRT1_2);
    seg({ x: x0 + r, y: y0 }, { x: x1 - r, y: y0 });
    seg({ x: x1, y: y0 + r }, { x: x1, y: y1 - r });
    seg({ x: x1 - r, y: y1 }, { x: x0 + r, y: y1 });
    seg({ x: x0, y: y1 - r }, { x: x0, y: y0 + r });
    if (r > 0) {
      seg({ x: x1 - r, y: y0 }, { x: x1, y: y0 + r }, { x: x1 - k, y: y0 + k });
      seg({ x: x1, y: y1 - r }, { x: x1 - r, y: y1 }, { x: x1 - k, y: y1 - k });
      seg({ x: x0 + r, y: y1 }, { x: x0, y: y1 - r }, { x: x0 + k, y: y1 - k });
      seg({ x: x0, y: y0 + r }, { x: x0 + r, y: y0 }, { x: x0 + k, y: y0 + k });
    }
  }
  const graficos = conservarContorno ? [...ref.graficos, ...(ficha.bloques === "todos" ? ref.otros : [])].map((s) => leer(s)[0] as Lista) : [];
  if (!conservarContorno && ref.graficos.length) avisos.push(`${ref.graficos.length} dibujos y textos de la referencia no se copian: la serigrafía y las notas de fabricación son de la placa nueva.`);

  // Tabla de redes nueva, en el orden en que aparecen.
  const usaTabla = ref.tablaRedes.length > 0;
  const nueva = new Map<string, number>([["", 0]]);
  const renumerar = (n: Lista) => {
    for (const c of n) {
      if (!esLista(c)) continue;
      if (nombre(c) === "net" && esAtomo(c[1]) && /^\d+$/.test(c[1].a)) {
        const nom = c.length > 2 ? texto(c, 2) : tabla.get(c[1].a) ?? "";
        if (!nueva.has(nom)) nueva.set(nom, nueva.size);
        c[1] = atomo(nueva.get(nom)!);
      } else renumerar(c);
    }
  };
  if (usaTabla) for (const x of nodos) renumerar(x.n);

  const ordenTipos = { huella: 0, otro: 1, pista: 2, zona: 3 };
  const cuerpo: Nodo[] = [
    ...ref.encabezado.map((s) => leer(s)[0]),
    ...(usaTabla ? [...nueva].map(([nom, i]) => [atomo("net"), atomo(i), atomo(nom, true)] as Lista) : []),
    ...nodos.filter((x) => x.tipo === "huella").map((x) => x.n),
    ...graficos, ...contorno,
    ...nodos.filter((x) => x.tipo !== "huella").sort((a, b) => ordenTipos[a.tipo] - ordenTipos[b.tipo]).map((x) => x.n),
  ];
  const pcb = "(kicad_pcb\n" + cuerpo.map((n) => "  " + escribir(n, "  ")).join("\n") + "\n)\n";

  // Proyecto: clases de la referencia más las de interfaz que usa la plantilla de reglas.
  const redes = [...nueva.keys()].filter(Boolean);
  const porClase = new Map<ClaseInterfaz, string[]>();
  for (const r of redes) { const c = claseDeRed(r); if (c) porClase.set(c, [...(porClase.get(c) ?? []), r]); }
  const enInterfaz = new Set([...porClase.values()].flat());
  const proyecto = clonar(pro as unknown as Lista) as unknown as Record<string, any>;
  proyecto.meta = { ...(proyecto.meta ?? {}), filename: `${ficha.nombre}.kicad_pro` };
  const ns = (proyecto.net_settings ??= {});
  const clasesFuente = (ns.classes ?? []) as Record<string, any>[];
  const modelo = clasesFuente.find((c) => c.name === "Default") ?? clasesFuente[0] ?? {};
  const anchos = clasesDeInterfaz(ref.clases);
  for (const c of clasesFuente) if (Array.isArray(c.nets)) c.nets = c.nets.filter((r: string) => redes.includes(r) && !enInterfaz.has(r));
  for (const [nombreClase, rs] of porClase) {
    const a = anchos[nombreClase];
    clasesFuente.push({ ...modelo, name: nombreClase, track_width: a.pista_mm, clearance: a.separacion_mm, diff_pair_width: a.par_ancho_mm, diff_pair_gap: a.par_separacion_mm, via_diameter: a.via_mm, via_drill: a.taladro_mm, nets: [...rs].sort() });
  }
  ns.classes = clasesFuente;
  const patrones = ((ns.netclass_patterns ?? []) as { netclass: string; pattern: string }[]).filter((p) => ![...enInterfaz].some((r) => glob(p.pattern).test(r)));
  for (const [c, rs] of porClase) for (const r of rs) patrones.push({ netclass: c, pattern: r });
  ns.netclass_patterns = patrones;
  if (ns.netclass_assignments) delete ns.netclass_assignments;

  const isl = islas(leerPlaca(pcb));
  const partidas = [...isl].filter(([, v]) => v.islas > 1);
  return {
    pcb, pro: proyecto,
    informe: {
      nombre: ficha.nombre,
      fuente: { id: ref.id, sha256: ref.fuente.sha256, version: ref.fuente.version },
      contorno_mm: [+(caja[2] - caja[0]).toFixed(3), +(caja[3] - caja[1]).toFixed(3)],
      bloques: pedidos.map((p) => ({ id: p.id, refs: porId.get(p.id)!.refs.length, movida: movidas.get(p.id) ?? null, ubicacion: ubicacion.get(p.id) ?? "" })),
      pistas: { conservadas, descartadas, podadas: poda.pistas },
      vias: { podadas: poda.vias },
      colgantesDeReferencia: colgantesReferencia,
      agujeros: agujeros.filter((a) => /MountingHole/i.test(texto(a.nodo, 1))).map((a) => ({
        ref: a.ref ?? leerHuella(a.nodo, tabla).ref, x: +(a.x - caja[0]).toFixed(3), y: +(a.y - caja[1]).toFixed(3), diametro: taladroDe(a.nodo), huella: texto(a.nodo, 1),
      })),
      redesPorRutear: partidas.filter(([, v]) => !v.zona).map(([r]) => r).sort(),
      redesPorZona: partidas.filter(([, v]) => v.zona).map(([r]) => r).sort(),
      ruteo: { redes: isl.size, completas: isl.size - partidas.length },
      clases: Object.fromEntries([...porClase].map(([c, rs]) => [c, rs.length])),
      avisos,
    },
  };
}

/** Atajo para la CLI: extrae la referencia y compone. */
export function disenar(ficha: FichaPlaca, fuente: { id: string; pcb: string; pro: Record<string, unknown>; archivo: string }) {
  const ref = extraerReferencia(fuente.id, fuente.pcb, fuente.pro, fuente.archivo);
  return componer(ficha, ref, fuente.pro);
}

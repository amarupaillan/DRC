import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { MemoriaMarkov } from "./markov.ts";
import { hashJson } from "../util/hash.ts";
import { copiarProyecto, guardar, verificar } from "./verificar.ts";

// Solo hijos directos de kicad_pcb. Las cadenas citadas pueden contener
// paréntesis o ejemplos de sintaxis. Conservar exactamente todo lo no editado.
function objetos(texto: string) {
  const objetos: { inicio: number; fin: number; bloque: string }[] = [];
  let nivel = 0,
    inicio = 0,
    cadena = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (cadena) {
      if (c === "\\") i++;
      else if (c === '"') cadena = false;
    } else if (c === '"') cadena = true;
    else if (c === "(") {
      if (++nivel === 2) inicio = i;
    } else if (c === ")" && --nivel === 1)
      objetos.push({ inicio, fin: i + 1, bloque: texto.slice(inicio, i + 1) });
  }
  if (nivel || cadena) throw Error("PCB con estructura incompleta.");
  return objetos;
}
type Punto = [number, number];
function punto(a: string, b: string): Punto {
  // KiCad guarda mm con resolución de nanómetro. Solo trabajamos en enteros.
  return [Math.round(Number(a) * 1e6), Math.round(Number(b) * 1e6)];
}
const igual = (a: Punto, b: Punto) => a[0] === b[0] && a[1] === b[1];
export function candidatos(texto: string, red: string) {
  const hijos = objetos(texto);
  const nets = new Map(
    hijos.flatMap((o) => {
      const m = o.bloque.match(/^\(net\s+(\d+)\s+"([^"\\]*)"\s*\)$/);
      return m ? [[m[1], m[2]] as const] : [];
    }),
  );
  const pistas = hijos.flatMap((o) => {
    if (!/^\(segment\s/.test(o.bloque)) return [];
    const props = new Map<string, string>();
    // Un campo desconocido, un segmento bloqueado o geometría especial se preservan.
    const resto = o.bloque
      .replace(/^\(segment\s+|\)$/g, "")
      .replace(/\((\w+)\s+([^()]+?)\s*\)/g, (_, k, v) => {
        if (props.has(k)) props.set(k, "");
        else props.set(k, v.trim());
        return "";
      });
    if (
      resto.trim() ||
      [...props.keys()].sort().join() !== "end,layer,net,start,uuid,width"
    )
      return [];
    const net = props.get("net")!;
    if ((nets.get(net) ?? net.replace(/^"|"$/g, "")) !== red) return [];
    const par = /^(-?\d{1,4}(?:\.\d{1,6})?)\s+(-?\d{1,4}(?:\.\d{1,6})?)$/;
    const a = props.get("start")!.match(par),
      b = props.get("end")!.match(par);
    const uuid = props.get("uuid")!.replace(/^"|"$/g, "");
    if (!a || !b || !/^[a-f0-9-]{36}$/i.test(uuid)) return [];
    return [
      {
        ...o,
        a: punto(a[1], a[2]),
        b: punto(b[1], b[2]),
        uuid,
        perfil: [net, props.get("layer"), props.get("width")].join("|"),
      },
    ];
  });
  const extremos = new Map<string, typeof pistas>();
  for (const p of pistas)
    for (const xy of [p.a, p.b]) {
      const k = p.perfil + "@" + xy.join(",");
      const prev = extremos.get(k);
      if (prev) prev.push(p);
      else extremos.set(k, [p]);
    }
  const pares = [];
  for (const [k, ps] of extremos) {
    if (ps.length !== 2 || ps[0] === ps[1]) continue;
    const [p, q] = ps;
    const centro = k.split("@").pop()!.split(",").map(Number) as Punto;
    const a = igual(p.a, centro) ? p.b : p.a,
      b = igual(q.a, centro) ? q.b : q.a;
    // Rectas ortogonales con el empalme estrictamente en medio. Ni cruces,
    // ni solapes, ni redondeos de diagonales cambian el cobre.
    const recta = [0, 1].some(
      (e) =>
        a[e] === centro[e] &&
        b[e] === centro[e] &&
        Math.min(a[1 - e], b[1 - e]) < centro[1 - e] &&
        centro[1 - e] < Math.max(a[1 - e], b[1 - e]),
    );
    if (!recta) continue;
    // Grupos y referencias explícitas a segmentos conservan sus identidades.
    if ([p.uuid, q.uuid].some((u) => texto.indexOf(u) !== texto.lastIndexOf(u)))
      continue;
    const extremo = igual(p.a, centro) ? "start" : "end";
    const unido = p.bloque.replace(
      new RegExp("\\(" + extremo + "\\s+[^()]+\\)"),
      `(${extremo} ${b[0] / 1e6} ${b[1] / 1e6})`,
    );
    const cambios = [
      { ...p, valor: unido },
      { ...q, valor: "" },
    ].sort((x, y) => y.inicio - x.inicio);
    pares.push({
      ids: [p.uuid, q.uuid],
      accion: `unir ${a[0] === b[0] ? "vertical" : "horizontal"} ${p.perfil}`,
      aplicar: () => {
        let s = texto;
        for (const c of cambios)
          s = s.slice(0, c.inicio) + c.valor + s.slice(c.fin);
        return s;
      },
    });
  }
  return {
    pares,
    segmentos: hijos.filter((o) => /^\(segment\s/.test(o.bloque)).length,
  };
}

type Medicion = Awaited<ReturnType<typeof verificar>>;
function completa(m: Medicion) {
  return (
    m.paridadSolicitada &&
    !!m.rulesHash &&
    m.perfilProyecto &&
    m.resultados.erc.estado === "no_findings" &&
    m.resultados.drc.estado === "no_findings" &&
    m.resultados.netlist.estado === "exportado"
  );
}
function condiciones(m: Medicion, pcb: string, evidencia: string) {
  const { [pcb]: _placa, ...resto } = m.entradas;
  return hashJson([
    resto,
    m.rulesHash,
    m.version,
    m.resultados.erc.omitidos,
    m.resultados.drc.omitidos,
    JSON.parse(readFileSync(join(evidencia, "conexiones.json"), "utf8")),
  ]);
}
export async function optimizarPistas(
  archivo: string,
  red: string,
  salida: string,
  limite: number,
) {
  if (!red.trim() || !Number.isInteger(limite) || limite < 1 || limite > 32)
    throw Error("Indica red y límite entre 1 y 32.");
  const entrada = realpathSync(archivo),
    raiz = dirname(entrada),
    pcb = basename(entrada);
  if (extname(pcb) !== ".kicad_pcb")
    throw Error("Indica una placa .kicad_pcb.");
  const destino = join(
    realpathSync(dirname(resolve(salida))),
    basename(resolve(salida)),
  );
  if (destino === raiz || destino.startsWith(raiz + sep))
    throw Error("Usa una salida fuera del proyecto.");
  mkdirSync(destino);
  const base = join(destino, "base");
  const m = await verificar(entrada, base);
  let origen = join(base, "proyecto");
  let mejor = "base",
    parada = "sin_fusiones_admisibles",
    errorMotor = false,
    intentos = 0;
  const historial: Record<string, unknown>[] = [];
  const registro = (estado: string) => {
    const r = {
      red,
      limite,
      parada: estado,
      baseAdmisible: completa(m),
      errorMotor,
      mejor: completa(m) ? mejor : null,
      intentos,
      historial,
    };
    guardar(join(destino, "pistas.json"), r);
    return r;
  };
  if (!completa(m)) {
    errorMotor = Object.values(m.resultados).some(
      (r) => r.estado === "tool_error",
    );
    return registro("base_incompleta_o_con_hallazgos");
  }
  const firma = condiciones(m, pcb, base);
  const contexto = hashJson(["pistas-v1", red, firma, m.boardHash]);
  using memoria = new MemoriaMarkov();
  const visitadas = new Set<string>();
  bucle: for (;;) {
    const texto = readFileSync(join(origen, pcb), "utf8");
    const { pares, segmentos } = candidatos(texto, red);
    const reglas = Object.keys(m.entradas)
      .filter(p => p.endsWith(".kicad_pro") || p.endsWith(".kicad_dru"))
      .map(p => readFileSync(join(origen, p), "utf8"));
    const elegibles = pares.filter(par => {
      // Un identificador citado por reglas o exclusiones del proyecto es inamovible.
      return !reglas.some(texto => par.ids.some(id => texto.includes(id)));
    });
    let orden = memoria.ordenar(contexto, segmentos, elegibles);
    while (orden.length) {
      const { candidata: par, decision } = orden.shift()!;
      const nuevo = par.aplicar(),
        huella = hashJson(nuevo);
      if (visitadas.has(huella)) continue;
      if (intentos >= limite) {
        parada = "limite";
        break bucle;
      }
      visitadas.add(huella);
      const revision = "variante-" + ++intentos,
        dir = join(destino, revision);
      const propuesta = join(dir, "cad"),
        evidencia = join(dir, "evidencia");
      mkdirSync(propuesta, { recursive: true });
      copiarProyecto(origen, propuesta);
      writeFileSync(join(propuesta, pcb), nuevo);
      const v = await verificar(join(propuesta, pcb), evidencia);
      errorMotor = Object.values(v.resultados).some(
        (r) => r.estado === "tool_error" || r.estado === "not_executed",
      );
      const comparable =
        !errorMotor && condiciones(v, pcb, evidencia) === firma;
      const aceptable = completa(v) && comparable;
      historial.push({
        revision,
        padre: mejor,
        ids: par.ids,
        segmentosAntes: segmentos,
        segmentosDespues: segmentos - 1,
        aceptable,
        comparable,
        decision,
        observacion: comparable
          ? memoria.observar(decision, aceptable, join(evidencia, "verificacion.json"))
          : null,
      });
      if (errorMotor || !comparable) {
        parada = errorMotor ? "error_motor" : "condiciones_distintas";
        break bucle;
      }
      if (aceptable) {
        origen = propuesta;
        mejor = revision;
        registro("en_curso");
        continue bucle;
      }
      registro("en_curso");
      orden = memoria.ordenar(contexto, segmentos, orden.map(x => x.candidata));
    }
    break;
  }
  return registro(parada);
}

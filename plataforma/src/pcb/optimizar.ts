import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { calcular, generar, validarFicha, type Ficha } from "./divisor.ts";
import { guardar, verificar } from "./verificar.ts";
import { MemoriaMarkov } from "./markov.ts";
import { ejecutarFijo } from "../util/proceso.ts";
import { hashJson, sha256 } from "../util/hash.ts";

function comprobarCircuito(f: Ficha, inventario: any) {
  const n = f.superiores_ohm.length;
  const nodos = [
    "/VIN",
    ...f.superiores_ohm.slice(1).map((_, i) => "/N" + (i + 1)),
    "/VOUT",
    "/GND",
  ];
  const pines: Record<string, string> = {
    "TP1.1": "/VIN",
    "TP2.1": "/VOUT",
    "TP3.1": "/GND",
  };
  const valores: Record<string, string> = {
    TP1: "VIN",
    TP2: "VOUT",
    TP3: "GND",
  };
  [...f.superiores_ohm, f.inferior_ohm].forEach((r, i) => {
    const ref = i === n ? "R9" : "R" + (i + 1);
    pines[ref + ".1"] = nodos[i];
    pines[ref + ".2"] = nodos[i + 1];
    valores[ref] = String(r);
  });
  const componentes = Object.entries(inventario.componentes);
  return (
    hashJson(inventario.pines) === hashJson(pines) &&
    componentes.length === Object.keys(valores).length &&
    componentes.every(
      ([ref, c]: [string, any]) =>
        c.valor === valores[ref] &&
        !c.dnp &&
        c.excluir_bom === ref.startsWith("TP") &&
        c.huella ===
          (ref.startsWith("TP")
            ? "TestPoint:TestPoint_Pad_D1.5mm"
            : "Resistor_SMD:R_0805_2012Metric"),
    )
  );
}

export async function medir(f: Ficha, carpeta: string) {
  mkdirSync(carpeta);
  const cad = join(carpeta, "cad");
  mkdirSync(cad);
  generar(f, cad);
  const evi = join(carpeta, "evidencia");
  const m = await verificar(join(cad, "board.kicad_pcb"), evi);
  const r = m.resultados;
  const circuito =
    r.netlist.estado === "exportado"
      ? comprobarCircuito(
          f,
          JSON.parse(readFileSync(join(evi, "conexiones.json"), "utf8")),
        )
      : null;
  const modelo = calcular(f);
  let spice: Record<string, any> = {
    estado: "not_executed",
    motivo: "Se requiere la topología esperada en la netlist de KiCad.",
  };
  if (circuito) {
    const args = [
      join(import.meta.dirname, "spice.py"),
      join(evi, "conexiones.json"),
      join(cad, "ficha.json"),
    ];
    if (process.env.NGSPICE_LIBRARY) args.push(process.env.NGSPICE_LIBRARY);
    const r = await ejecutarFijo("python3", args, {
      cwd: evi,
      timeoutMs: 15000,
    });
    try {
      if (r.exitCode !== 0 || r.outputTruncated)
        throw Error(r.stderr.trim().split("\n").pop() || "Falló libngspice.");
      const datos = JSON.parse(r.stdout);
      const puntos: number[] = datos.medidas.map((v: any) => v.salida_V);
      const tolerancia_V = 1e-8;
      const coincide =
        puntos.length === 3 &&
        puntos.every(Number.isFinite) &&
        Math.abs(puntos[0] - modelo.salida_V[0]) <= tolerancia_V &&
        Math.abs(puntos[2] - modelo.salida_V[1]) <= tolerancia_V &&
        puntos[1] >= puntos[0] - tolerancia_V &&
        puntos[1] <= puntos[2] + tolerancia_V;
      spice = {
        estado: coincide ? "no_findings" : "findings",
        ...datos,
        tolerancia_V,
      };
    } catch (e) {
      spice = { estado: "tool_error", motivo: (e as Error).message };
    }
    Object.assign(spice, {
      codigo: r.exitCode,
      timeout: r.timedOut,
      duracion_ms: r.durationMs,
      entradas: {
        netlistXML: m.resultados.netlist.sha256,
        ficha: sha256(readFileSync(join(cad, "ficha.json"))),
      },
    });
  }
  guardar(join(evi, "spice.json"), spice);
  const errorMotor =
    spice.estado === "tool_error" ||
    Object.values(r).some(
      (v) => v.estado === "tool_error" || v.estado === "not_executed",
    );
  const aceptable = !!(
    m.paridadSolicitada &&
    m.perfilProyecto &&
    m.rulesHash &&
    !errorMotor &&
    r.erc.estado === "no_findings" &&
    r.drc.estado === "no_findings" &&
    modelo.dentro &&
    circuito &&
    spice.estado === "no_findings"
  );
  const firma = hashJson([
    m.rulesHash,
    m.version,
    spice.motor,
    m.entradas["board.kicad_pro"],
    m.entradas["sym-lib-table"],
    m.entradas["fp-lib-table"],
    r.erc.omitidos,
    r.drc.omitidos,
    r.erc.severidades,
    r.drc.severidades,
  ]);
  const resultado = {
    aceptable,
    errorMotor,
    topologiaValoresYHuellas: circuito,
    spice: spice.estado,
    evidenciaSpice: "evidencia/spice.json",
    modelo,
    resistores: f.superiores_ohm.length + 1,
    firmaCondiciones: firma,
    boardHash: m.boardHash,
    proyecto: "cad/board.kicad_pro",
    evidencia: "evidencia/verificacion.json",
    pendiente: [
      "MPN, stock, tolerancia y derating de piezas reales",
      "medición bajo carga y temperatura",
      "validación física de la placa",
    ],
  };
  guardar(join(carpeta, "resultado.json"), resultado);
  return resultado;
}

// Los valores del catálogo son decimales. Comparar en la menor unidad
// declarada evita perder 0.1 + 0.2 o admitir una pieza cercana por tolerancia.
export function sumaDeCatalogo(
  a: number,
  b: number,
  catalogo: number[],
): number | undefined {
  const decimal = (x: number) => {
    const [mantisa, exp = "0"] = String(x).split("e");
    const [entera, fraccion = ""] = mantisa.split(".");
    return {
      n: BigInt(entera + fraccion),
      exponente: Number(exp) - fraccion.length,
    };
  };
  const x = decimal(a),
    y = decimal(b);
  return catalogo.find((valor) => {
    const z = decimal(valor),
      e = Math.min(x.exponente, y.exponente, z.exponente);
    const entero = (v: typeof x) => v.n * 10n ** BigInt(v.exponente - e);
    return entero(x) + entero(y) === entero(z);
  });
}

export async function optimizar(f: Ficha, salida: string, limite: number) {
  validarFicha(f);
  if (!Number.isInteger(limite) || limite < 1 || limite > 32)
    throw Error("Límite de 1 a 32 candidatos, además de la base.");
  mkdirSync(salida);
  const base = await medir(f, join(salida, "base"));
  const { superiores_ohm, ...limites } = f;
  const contexto = hashJson([
    "divisor-v1",
    { ...limites, valores_permitidos_ohm: [...new Set(limites.valores_permitidos_ohm)].sort((a, b) => a - b) },
    superiores_ohm.reduce((a, b) => a + b),
    base.firmaCondiciones,
  ]);
  using memoria = new MemoriaMarkov();
  const historial = [
    {
      revision: "base",
      padre: null as string | null,
      superiores_ohm: f.superiores_ohm,
      ...base,
    },
  ];
  let mejor = base.aceptable ? historial[0] : null;
  let parada = base.errorMotor
    ? "error_motor"
    : base.aceptable
      ? "espacio_agotado"
      : "base_no_admisible";
  const registrar = (estado: string) => {
    const registro = {
      objetivo: "minimizar resistores del divisor con tres terminales fijos",
      operacion:
        "fusionar resistores superiores adyacentes con suma disponible",
      limite,
      requisitos: f,
      revisionRecomendada: mejor?.revision ?? null,
      parada: estado,
      historial,
    };
    guardar(join(salida, ".registro.tmp"), registro);
    renameSync(
      join(salida, ".registro.tmp"),
      join(salida, "optimizacion.json"),
    );
    return registro;
  };
  registrar("en_curso");
  const visitadas = new Set([f.superiores_ohm.join(",")]);
  const pendientes = base.aceptable ? [historial[0]] : [];
  while (pendientes.length) {
    const padre = pendientes.at(-1)!;
    const xs = padre.superiores_ohm;
    if (xs.length === 1) {
      parada = "minimo_de_la_familia";
      break;
    }
    const candidatas = xs.slice(1).flatMap((b, i) => {
      const a = xs[i];
      const suma = sumaDeCatalogo(a, b, f.valores_permitidos_ohm);
      if (suma === undefined) return [];
      const nueva = [...xs.slice(0, i), suma, ...xs.slice(i + 2)];
      const clave = nueva.join(",");
      const accion = `fusionar ${Math.min(a, b)} + ${Math.max(a, b)} ohm`;
      return visitadas.has(clave) ? [] : [{ accion, nueva, clave }];
    });
    if (!candidatas.length) {
      pendientes.pop();
      continue;
    }
    if (historial.length - 1 >= limite) {
      parada = "limite";
      break;
    }
    const [{ candidata, decision }] = memoria.ordenar(contexto, padre.resistores, candidatas);
    visitadas.add(candidata.clave);
    const revision = "variante-" + historial.length;
    const carpeta = join(salida, revision);
    const medida = await medir({ ...f, superiores_ohm: candidata.nueva }, carpeta);
    const condicionesIguales = medida.firmaCondiciones === base.firmaCondiciones;
    const aceptable = medida.aceptable && condicionesIguales;
    const completa = !medida.errorMotor && condicionesIguales && medida.spice !== "not_executed";
    const observacion = completa
      ? memoria.observar(decision, aceptable, join(carpeta, "resultado.json"))
      : null;
    const item = {
      revision, padre: padre.revision, superiores_ohm: candidata.nueva,
      ...medida, aceptable, decision, observacion,
    };
    historial.push(item);
    if (!completa) {
      parada = medida.errorMotor || medida.spice === "not_executed" ? "error_motor" : "condiciones_distintas";
      break;
    }
    if (aceptable) {
      pendientes.push(item);
      if (item.resistores < mejor!.resistores) mejor = item;
    }
    registrar("en_curso");
  }
  return registrar(parada);
}

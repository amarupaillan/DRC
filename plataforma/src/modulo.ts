import {
  buscarComponente,
  buscarMaterial,
  cargarConocimiento,
  esCitadoValido,
  type Conocimiento,
} from "./conocimiento/cargar.ts";
import type { ContextoCorrida } from "./kicad/drc.ts";
import { potenciaDe } from "./modelo/potencia.ts";
import type { Citado, Componente, Corrida, Diseno, PuntoConsumo } from "./modelo/tipos.ts";
import {
  cerrarCorrida,
  corridaBase,
  fmt,
  metrica,
  noEjecutada,
  usar,
  type BorradorHallazgo,
} from "./pruebas/base.ts";
import type { ReglasProyecto } from "./reglas.ts";

export type Parametros = {
  largo_mm: number;
  ancho_mm: number;
  espesor_mm: number;
  x_mm: number;
  y_mm: number;
  tension_V: number;
  taladro_mm: number;
  diametro_mm: number;
  material: string;
};

const NOMINALES: Parametros = {
  largo_mm: 40,
  ancho_mm: 10,
  espesor_mm: 1.6,
  x_mm: 20,
  y_mm: 5,
  tension_V: 3.3,
  taladro_mm: 0.3,
  diametro_mm: 0.65,
  material: "isola-370hr",
};

const FAMILIA = "stm32h747xi";
const ENCAPSULADO = "ufbga169";
const PUNTO_CONSUMO = "run-ldo-vos1-400mhz-perif-off-tip";
const RED = "VDD";
// DS12930 Rev 3, fig. 7 p. 57 (vista superior) y tabla 126 p. 235 (land NSMD).
const PIN_VDD = "H1";
const DIAMETRO_PAD_MM = 0.27;

function finito(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function conFuente(v: unknown): v is Citado {
  return esCitadoValido(v) && !!v.fuente?.url && !!v.fuente.ubicacion;
}

/** Resolución de KiCad: 1 nm. */
const NM_POR_MM = 1e6;

function validar(valor: unknown, k: Conocimiento): asserts valor is Parametros {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) {
    throw new Error("Los parámetros deben ser un objeto con los nueve campos del módulo.");
  }
  const p = valor as Record<string, unknown>;
  for (const campo of Object.keys(p)) {
    if (!Object.hasOwn(NOMINALES, campo)) throw new Error(`Parámetro desconocido: ${campo}.`);
  }
  for (const campo of Object.keys(NOMINALES)) {
    if (!Object.hasOwn(p, campo)) throw new Error(`Falta el parámetro ${campo}.`);
    if (campo !== "material" && !finito(p[campo])) throw new Error(`${campo} debe ser un número finito.`);
  }
  // Todos los campos numéricos ya tienen tipo y finitud comprobados.
  const n = valor as Parametros;
  for (const campo of ["largo_mm", "ancho_mm", "espesor_mm", "taladro_mm", "diametro_mm"] as const) {
    if (n[campo] <= 0) throw new Error(`${campo} debe ser mayor que cero.`);
    // #42: KiCad guarda nanómetros. Un valor fuera de esa rejilla se exporta redondeado (0,0000001 mm → 0),
    // y el dato guardado dejaría de ser la geometría que recibe el motor.
    if (Math.abs(n[campo] * NM_POR_MM - Math.round(n[campo] * NM_POR_MM)) > 1e-3) {
      throw new Error(`${campo} debe expresarse en pasos de 1 nm (0,000001 mm), la resolución de KiCad.`);
    }
  }
  if (Math.round(n.diametro_mm * NM_POR_MM) <= Math.round(n.taladro_mm * NM_POR_MM))
    throw new Error("diametro_mm debe superar taladro_mm para dejar un anillo de cobre.");
  const material = typeof p.material === "string" ? buscarMaterial(k, p.material) : null;
  if (!material || !["laminado", "sustrato"].includes(material.categoria)) {
    throw new Error(
      "material debe identificar un laminado o sustrato del catálogo knowledge/datos/materiales.json.",
    );
  }
}

export function validarParametros(valor: unknown): asserts valor is Parametros {
  validar(valor, cargarConocimiento());
}

function dimension(dato: Citado | undefined, campo: string): number {
  if (!conFuente(dato) || dato.valor <= 0)
    throw new Error(`Falta ${campo} con fuente para ${FAMILIA}/${ENCAPSULADO}.`);
  return dato.valor;
}

function seleccionarChip(k: Conocimiento) {
  const chip = buscarComponente(k, FAMILIA);
  const enc = chip?.encapsulados.find((e) => e.id === ENCAPSULADO);
  if (!chip || !enc) throw new Error(`Falta ${FAMILIA}/${ENCAPSULADO} en knowledge/datos/componentes.json.`);
  const cuerpo = {
    largo_mm: dimension(enc.largo_mm, "largo_mm"),
    ancho_mm: dimension(enc.ancho_mm, "ancho_mm"),
    alto_mm: dimension(enc.alto_mm, "alto_mm"),
  };
  return { chip, enc, cuerpo };
}

export function ejemplo() {
  return {
    objetivo:
      "Alojar un STM32H747AI en la patilla de unas gafas y comprobar su encaje, alimentación y temperatura de unión preliminar.",
    parametros: { ...NOMINALES },
    cuerpo: seleccionarChip(cargarConocimiento()).cuerpo,
  };
}

export function disenar(p: Parametros): Diseno {
  const k = cargarConocimiento();
  validar(p, k);
  const { chip, enc, cuerpo } = seleccionarChip(k);
  if (enc.pines !== 169)
    throw new Error("El encapsulado UFBGA169 debe corresponder a la matriz de 13 × 13 bolas del módulo.");
  const consumo = chip.electrico.consumo?.find((c) => c.nombre === PUNTO_CONSUMO);
  const vos = chip.electrico.puntos_operacion?.find((v) => v.nombre === "VOS1");
  const u1: Componente = {
    ref: "U1",
    nombre: "STM32H747AI (UFBGA169)",
    tipo: chip.tipo,
    biblioteca: { componente: chip.id, encapsulado: enc.id },
    x_mm: p.x_mm,
    y_mm: p.y_mm,
    lado: "superior",
    rot: 0,
    cuerpo,
    cuerpo_fuente: enc.largo_mm!.fuente,
    pads: {
      patron: "matriz",
      filas: 13,
      columnas: 13,
      paso_mm: dimension(enc.paso_mm, "paso_mm"),
      pad_mm: DIAMETRO_PAD_MM,
    },
    pines: { [PIN_VDD]: RED },
    alimentacion: { red: RED },
    operacion: consumo
      ? {
          activo: {
            nombre: consumo.nombre,
            descripcion: consumo.descripcion,
            corriente_mA: consumo.corriente_mA ?? null,
            tension_medida_V: consumo.tension_V ?? null,
            potencia_mW: consumo.potencia_mW ?? null,
          },
          reposo: null,
          ciclo_trabajo: 1,
          escala_frecuencia: 1,
          frecuencia_MHz: 400,
          punto: vos
            ? { nombre: vos.nombre, vcore_V: vos.vcore_V ?? null, f_max_MHz: vos.f_max_MHz ?? null }
            : null,
        }
      : null,
    termico: {
      theta_ja_C_W: enc.theta_ja_C_W,
      theta_jb_C_W: enc.theta_jb_C_W,
      theta_jc_C_W: enc.theta_jc_C_W,
      tj_max_C: chip.termico.tj_max_C,
    },
    limites: { vdd_min_V: chip.electrico.vdd_min_V, vdd_max_V: chip.electrico.vdd_max_V },
    material_cuerpo: null,
  };
  // La pista de la cara inferior acaba en cobre expuesto para una sonda.
  const tp: Componente = {
    ref: "TP1",
    nombre: "Contacto de prueba VDD",
    tipo: "punto_prueba",
    biblioteca: null,
    x_mm: 2,
    y_mm: p.ancho_mm / 2,
    lado: "inferior",
    rot: 0,
    cuerpo: { largo_mm: 1, ancho_mm: 1, alto_mm: 0 },
    cuerpo_fuente: null,
    pads: { patron: "matriz", filas: 1, columnas: 1, paso_mm: 1, pad_mm: 1 },
    pines: { A1: RED },
    alimentacion: null,
    operacion: null,
    termico: {},
    limites: {},
    material_cuerpo: null,
  };
  const via = {
    id: "V1",
    red: RED,
    x_mm: 4,
    y_mm: tp.y_mm,
    taladro_mm: p.taladro_mm,
    diametro_mm: p.diametro_mm,
  };
  const d: Diseno = {
    schema: "drc.diseno.v1",
    nombre: "Módulo de patilla de gafas · STM32H747AI",
    esEjemplo: true,
    envolvente: {
      descripcion:
        "Cavidad rectangular asumida para una patilla de gafas, con la placa centrada. El útil de encaje representa las paredes mediante láminas del material seleccionado.",
      interior: { largo_mm: 42, ancho_mm: 12, alto_mm: 3.6 },
      holgura_min_mm: 0.5,
      pared: { material: p.material, espesor_mm: 1 },
      caras_contacto_piel: ["inferior"],
      fuente:
        "Supuesto geométrico del ejemplo. Las dimensiones, las paredes y la holgura están pendientes de medición en la montura.",
    },
    ambiente: {
      temperatura_C: {
        valor: 25,
        nivel: "requisito",
        fuente: null,
        nota: "Aire ambiente a 25 °C asumido para el ejemplo.",
      },
      h_exterior_W_m2K: null,
    },
    placa: {
      largo_mm: p.largo_mm,
      ancho_mm: p.ancho_mm,
      espesor_mm: p.espesor_mm,
      material: p.material,
      capas: 2,
      cobre_externo_um: 35,
      cobre_interno_um: 0,
      cobertura_cobre: { externa: 0, interna: 0 },
      z_mm: null,
    },
    componentes: [u1, tp],
    redes: [{ nombre: RED, tension_V: p.tension_V, corriente_A: null }],
    conexiones: [
      {
        id: "VDD-superior",
        red: RED,
        de: `${u1.ref}.${PIN_VDD}`,
        a: via.id,
        ancho_mm: 0.2,
        capa: "F.Cu",
        ruta: null,
        codo: "hv",
      },
      {
        id: "VDD-inferior",
        red: RED,
        de: via.id,
        a: `${tp.ref}.A1`,
        ancho_mm: 0.2,
        capa: "B.Cu",
        ruta: null,
        codo: "recta",
      },
    ],
    vias: [via],
    termica: { interfaces: [], difusores: [] },
    bateria: null,
  };
  // Los valores citados forman parte de la revisión y quedan independientes de la caché del catálogo.
  return structuredClone(d);
}

function tensionDe(d: Diseno, c: Componente): number | null {
  const redes = d.redes.filter((r) => r.nombre === c.alimentacion?.red);
  return redes.length === 1 && finito(redes[0].tension_V) ? redes[0].tension_V : null;
}

function item(c: Componente) {
  return { identidad: `ref:${c.ref}`, descripcion: c.nombre, posicion: { x: c.x_mm, y: c.y_mm } };
}

function rangoElectrico(
  d: Diseno,
  chips: Componente[],
  reglas: ReglasProyecto,
  ctx: ContextoCorrida,
): Corrida {
  const inicio = Date.now();
  const r = corridaBase(ctx, "punto_operacion", "Rango de alimentación VDD", "simulable", reglas.rulesHash);
  r.supuestos.push(
    "La tensión continua declarada para la red llega al pin. Los extremos del rango de operación son inclusivos.",
  );
  r.coverage.notChecked.push(
    "Otros dominios de alimentación, supervisor de reset, secuencia de arranque, transitorios y caída de tensión en las pistas. El ejemplo representa un único contacto VDD y su punto de prueba.",
  );
  if (!chips.length)
    return noEjecutada(r, "Falta un componente alimentado para comprobar el rango eléctrico.");
  const hallazgos: BorradorHallazgo[] = [];
  const comparaciones = [];
  for (const c of chips) {
    const v = tensionDe(d, c);
    if (v === null)
      return noEjecutada(r, `${c.ref}: falta una red de alimentación única con tensión finita.`);
    const min = c.limites?.vdd_min_V;
    const max = c.limites?.vdd_max_V;
    if (!conFuente(min) || !conFuente(max) || min.valor > max.valor) {
      return noEjecutada(r, `${c.ref}: falta un rango VDD mínimo y máximo coherente y citado.`);
    }
    usar(r.fuentes, `${c.ref} VDD mínimo. ${min.condicion ?? ""}`, min);
    usar(r.fuentes, `${c.ref} VDD máximo. ${max.condicion ?? ""}`, max);
    const margen = Math.min(v - min.valor, max.valor - v);
    const datos = { ref: c.ref, red: c.alimentacion!.red, tension_V: v, min_V: min.valor, max_V: max.valor };
    comparaciones.push(datos);
    r.valores.push(
      metrica(
        `tension_V_${c.ref}`,
        `${c.ref} · Tensión de alimentación`,
        v,
        "V",
        `Red ${datos.red} del diseño`,
        null,
      ),
      metrica(
        `margen_vdd_V_${c.ref}`,
        `${c.ref} · Margen al límite VDD más próximo`,
        margen,
        "V",
        "Tensión declarada y límites de operación de la hoja de datos",
        "mayor",
      ),
    );
    if (v < min.valor || v > max.valor) {
      hallazgos.push({
        ruleCode: v < min.valor ? "vdd_bajo_minimo" : "vdd_sobre_maximo",
        severity: "error",
        message: `${c.ref}: la red ${datos.red} entrega ${v} V, fuera del rango de operación de ${min.valor} a ${max.valor} V.`,
        items: [item(c)],
        datos,
      });
    }
  }
  return cerrarCorrida(r, ctx, "punto_operacion.json", { comparaciones }, hallazgos, inicio);
}

// potenciaDe permite aproximar la corriente lejos de su tensión de medida y tomar el reposo
// como cero. Esta comprobación exige datos para cada estado que interviene en la media.
function faltaConsumo(punto: PuntoConsumo | null, tension: number): string | null {
  if (!punto) return "falta el punto de consumo.";
  if (punto.corriente_mA) {
    if (!conFuente(punto.corriente_mA) || punto.corriente_mA.valor < 0)
      return "falta una corriente de consumo citada y válida.";
    if (!conFuente(punto.tension_medida_V)) return "falta la tensión citada de medida de la corriente.";
    if (punto.tension_medida_V.valor !== tension) {
      return `falta corriente caracterizada a ${tension} V. La ficha la da a ${punto.tension_medida_V.valor} V.`;
    }
  } else if (!conFuente(punto.potencia_mW) || punto.potencia_mW.valor < 0) {
    return "falta potencia disipada o corriente de consumo citada.";
  }
  return null;
}

function temperaturaUnion(
  d: Diseno,
  chips: Componente[],
  reglas: ReglasProyecto,
  ctx: ContextoCorrida,
): Corrida {
  const inicio = Date.now();
  const r = corridaBase(
    ctx,
    "termico_union",
    "Temperatura de unión preliminar",
    "precompliance",
    reglas.rulesHash,
  );
  r.supuestos.push(
    "Régimen permanente: Tj = Ta + Pmedia × θJA, con P en W y θJA en °C/W. Se conserva la θJA del encapsulado en el montaje de referencia.",
    "En el ejemplo el LDO está activo en VOS1, M7/M4 a 400/200 MHz y periféricos desactivados. IDD típico a Tj de 25 °C se mantiene constante. Se supone disipación adicional de las E/S nula.",
  );
  r.coverage.notChecked.push(
    "Temperatura real de la patilla o la piel, variación del consumo con Tj, picos transitorios y margen térmico en el peor caso.",
  );
  r.fuentes.push({
    dato: "Modelo de temperatura de unión y disipación por VDD e IDD",
    nivel: "fabricante",
    fuente: {
      titulo: "STMicroelectronics DS12930 Rev 3",
      url: "https://www.st.com/resource/en/datasheet/stm32h747xi.pdf",
      ubicacion: "Sección 7.7, p. 246",
    },
  });
  if (!chips.length) return noEjecutada(r, "Falta un componente para calcular la temperatura de unión.");
  const ta = d.ambiente?.temperatura_C;
  if (!esCitadoValido(ta) || ta.valor < -273.15)
    return noEjecutada(r, "Falta una temperatura ambiente válida con su origen.");
  usar(r.fuentes, `Temperatura del ambiente. ${ta.nota ?? ta.condicion ?? ""}`, ta);
  const hallazgos: BorradorHallazgo[] = [];
  const calculos = [];
  for (const c of chips) {
    const theta = c.termico?.theta_ja_C_W;
    const max = c.termico?.tj_max_C;
    if (!conFuente(theta) || theta.valor <= 0)
      return noEjecutada(r, `${c.ref}: falta θJA positiva y citada para su encapsulado.`);
    if (!conFuente(max)) return noEjecutada(r, `${c.ref}: falta la temperatura máxima de unión citada.`);
    const v = tensionDe(d, c);
    if (v === null)
      return noEjecutada(r, `${c.ref}: falta una red de alimentación única con tensión finita.`);
    const op = c.operacion;
    if (!op) return noEjecutada(r, `${c.ref}: falta el punto de consumo del componente.`);
    if (
      !finito(op.ciclo_trabajo) ||
      op.ciclo_trabajo < 0 ||
      op.ciclo_trabajo > 1 ||
      op.escala_frecuencia !== 1
    ) {
      return noEjecutada(
        r,
        `${c.ref}: se necesita un ciclo de trabajo entre 0 y 1 y consumo a la frecuencia seleccionada.`,
      );
    }
    const faltaActivo = faltaConsumo(op.activo, v);
    if (faltaActivo) return noEjecutada(r, `${c.ref} activo: ${faltaActivo}`);
    if (op.ciclo_trabajo < 1) {
      const faltaReposo = faltaConsumo(op.reposo, v);
      if (faltaReposo) return noEjecutada(r, `${c.ref} en reposo: ${faltaReposo}`);
    }
    const p = potenciaDe(d, c);
    if (!p || !finito(p.potencia_media_mW))
      return noEjecutada(r, `${c.ref}: falta una potencia disipada finita.`);
    const potencia_W = p.potencia_media_mW / 1000;
    const tj_C = ta.valor + potencia_W * theta.valor;
    if (!finito(tj_C))
      return noEjecutada(r, `${c.ref}: las entradas exceden el intervalo numérico del cálculo de Tj.`);
    const margen = max.valor - tj_C;
    usar(r.fuentes, `${c.ref} θJA. ${theta.condicion ?? ""}`, theta);
    usar(r.fuentes, `${c.ref} límite de Tj. ${max.condicion ?? ""}`, max);
    r.fuentes.push(...p.fuentes);
    r.supuestos.push(...p.notas);
    const datos = {
      ref: c.ref,
      tension_V: v,
      punto_activo: op.activo.nombre,
      potencia_W,
      ambiente_C: ta.valor,
      theta_ja_C_W: theta.valor,
      tj_C,
      tj_max_C: max.valor,
      margen_C: margen,
    };
    calculos.push(datos);
    r.valores.push(
      metrica(
        `potencia_media_mW_${c.ref}`,
        `${c.ref} · Potencia media`,
        p.potencia_media_mW,
        "mW",
        "Punto de consumo citado y ciclo declarado",
        "menor",
      ),
      metrica(
        `tj_C_${c.ref}`,
        `${c.ref} · Temperatura de unión preliminar`,
        tj_C,
        "°C",
        "Ta + Pmedia × θJA de referencia",
        "menor",
      ),
      metrica(
        `margen_tj_C_${c.ref}`,
        `${c.ref} · Margen térmico preliminar`,
        margen,
        "°C",
        "Tj máxima de la ficha menos Tj estimada",
        "mayor",
      ),
    );
    if (margen < 0) {
      hallazgos.push({
        ruleCode: "tj_sobre_maximo",
        severity: "warning",
        message: `${c.ref}: la unión se estima en ${fmt(tj_C)} °C y supera el límite de ${max.valor} °C para el punto declarado.`,
        items: [item(c)],
        datos,
      });
    }
  }
  return cerrarCorrida(r, ctx, "termico_union.json", { calculos }, hallazgos, inicio);
}

export function comprobarOperacion(d: Diseno, reglas: ReglasProyecto, contexto: ContextoCorrida): Corrida[] {
  const chips = d.componentes.filter((c) => c.tipo !== "punto_prueba");
  return [
    temperaturaUnion(d, chips, reglas, { ...contexto, runId: contexto.runId + "-termico_union" }),
    rangoElectrico(d, chips, reglas, { ...contexto, runId: contexto.runId + "-punto_operacion" }),
  ];
}

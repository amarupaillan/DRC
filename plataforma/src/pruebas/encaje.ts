import type { ContextoCorrida } from "../kicad/drc.ts";
import { apilado, apiladoExacto, puntosConexion, rectComponente } from "../modelo/geometria.ts";
import type { Corrida, Diseno } from "../modelo/tipos.ts";
import type { ReglasProyecto } from "../reglas.ts";
import { regla } from "../reglas.ts";
import { cerrarCorrida, corridaBase, fmt, metrica, type BorradorHallazgo } from "./base.ts";

/**
 * Encaje geométrico del módulo en la cavidad declarada. Es geometría exacta sobre el diseño
 * paramétrico: no usa tolerancias de fabricación ni de montaje.
 */
export function probarEncaje(d: Diseno, reglas: ReglasProyecto, ctx: ContextoCorrida): Corrida {
  const t0 = Date.now();
  const c = corridaBase(ctx, "encaje", "Encaje en la envolvente", "simulable", reglas.rulesHash);
  // Se decide con valores exactos y se informa con valores redondeados (#43).
  const ex = apiladoExacto(d);
  const ap = apilado(d);
  const env = d.envolvente;
  const h = env.holgura_min_mm;
  const b: BorradorHallazgo[] = [];
  const eps = 1e-9;
  // Si a 2 decimales el valor y el mínimo se ven iguales, se muestran con los decimales que los separan.
  const par = (v: number, ref: number): [string, string] => {
    let dec = 2;
    while (dec < 9 && fmt(v, dec) === fmt(ref, dec)) dec++;
    return [fmt(v, dec), fmt(ref, dec)];
  };

  c.supuestos.push(
    "Dimensiones nominales: sin tolerancias de fabricación, de montaje ni alabeo.",
    "La placa va centrada en planta dentro de la cavidad.",
    `Requisito de envolvente declarado por: ${env.fuente}.`,
  );
  c.coverage.notChecked.push(
    "Tolerancias dimensionales y de montaje (requieren el dibujo mecánico y la capacidad del proceso).",
    "Conectores, flexibles, bisagra y elementos de fijación que no están en el diseño.",
    "Solapes entre componentes: los comprueba el DRC por los patios de las huellas.",
  );

  if (ex.margenX < h - eps) {
    b.push({
      ruleCode: "placa_excede_largo",
      severity: "error",
      message: `La placa mide ${fmt(d.placa.largo_mm)} mm de largo y la cavidad ${fmt(env.interior.largo_mm)} mm: quedan ${par(ex.margenX, h)[0]} mm por lado y se exigen ${par(ex.margenX, h)[1]} mm.`,
      items: [{ identidad: "placa:largo", descripcion: "Largo de la placa frente a la cavidad", posicion: null }],
      datos: { placa_largo_mm: d.placa.largo_mm, cavidad_largo_mm: env.interior.largo_mm, margen_por_lado_mm: ex.margenX, holgura_min_mm: h },
    });
  }
  if (ex.margenY < h - eps) {
    b.push({
      ruleCode: "placa_excede_ancho",
      severity: "error",
      message: `La placa mide ${fmt(d.placa.ancho_mm)} mm de ancho y la cavidad ${fmt(env.interior.ancho_mm)} mm: quedan ${par(ex.margenY, h)[0]} mm por lado y se exigen ${par(ex.margenY, h)[1]} mm.`,
      items: [{ identidad: "placa:ancho", descripcion: "Ancho de la placa frente a la cavidad", posicion: null }],
      datos: { placa_ancho_mm: d.placa.ancho_mm, cavidad_ancho_mm: env.interior.ancho_mm, margen_por_lado_mm: ex.margenY, holgura_min_mm: h },
    });
  }
  const disponible = env.interior.alto_mm - ap.difusorParedSup - ap.difusorParedInf;
  if (ex.altoModulo + 2 * h > disponible + eps) {
    b.push({
      ruleCode: "modulo_excede_alto",
      severity: "error",
      message: `El módulo mide ${fmt(ap.altoModulo)} mm de alto (componentes inferiores ${fmt(ap.alturaInf)} + placa ${fmt(d.placa.espesor_mm)} + difusor ${fmt(ap.difusorPlaca)} + componentes superiores ${fmt(ap.alturaSup)}) y hay ${fmt(disponible)} mm disponibles con ${fmt(h)} mm de holgura por cara.`,
      items: [{ identidad: "modulo:alto", descripcion: "Alto del módulo frente a la cavidad", posicion: null }],
      datos: { alto_modulo_mm: ap.altoModulo, alto_disponible_mm: disponible, holgura_min_mm: h, holgura_superior_mm: ap.holguraSup, holgura_inferior_mm: ap.holguraInf },
    });
  } else {
    for (const [lado, valor, exacto] of [["superior", ap.holguraSup, ex.holguraSup], ["inferior", ap.holguraInf, ex.holguraInf]] as const) {
      if (exacto < h - eps) {
        b.push({
          ruleCode: `holgura_${lado}_insuficiente`,
          severity: "error",
          message: `La holgura ${lado} es ${fmt(valor)} mm y se exigen ${fmt(h)} mm. El módulo cabe en alto, pero la posición de la placa (z = ${fmt(ap.zPlaca)} mm) lo acerca a esa pared.`,
          items: [{ identidad: `modulo:holgura_${lado}`, descripcion: `Holgura ${lado}`, posicion: null }],
          datos: { holgura_mm: valor, holgura_min_mm: h, z_placa_mm: ap.zPlaca },
        });
      }
    }
  }

  const borde = regla(reglas, "borde_componente_min_mm");
  const mb = borde?.valor ?? 0;
  if (borde) c.fuentes.push({ dato: "distancia mínima componente-borde", nivel: borde.nivel, fuente: borde.fuente });
  else c.coverage.notChecked.push("Distancia mínima entre componente y borde de placa: sin regla; solo se comprueba que el cuerpo quede dentro del contorno.");
  for (const comp of d.componentes) {
    const r = rectComponente(comp);
    const fuera = Math.max(mb - r.x0, mb - r.y0, r.x1 - (d.placa.largo_mm - mb), r.y1 - (d.placa.ancho_mm - mb));
    if (fuera > eps) {
      b.push({
        ruleCode: "componente_fuera_de_placa",
        severity: "error",
        message: `${comp.ref} (${comp.nombre}) sobresale ${fmt(fuera)} mm del área útil de la placa (borde mínimo ${fmt(mb)} mm).`,
        items: [{ identidad: `ref:${comp.ref}`, descripcion: `${comp.ref} ${comp.nombre}`, posicion: { x: comp.x_mm, y: comp.y_mm } }],
        datos: { rect: r, placa: { largo_mm: d.placa.largo_mm, ancho_mm: d.placa.ancho_mm }, borde_min_mm: mb, exceso_mm: fuera },
      });
    }
  }
  for (const con of d.conexiones) {
    if (!puntosConexion(d, con)) {
      b.push({
        ruleCode: "conexion_sin_extremo",
        severity: "error",
        message: `La conexión ${con.id} (${con.red}) apunta a un extremo que no existe en el diseño.`,
        items: [{ identidad: `conexion:${con.id}`, descripcion: `Conexión ${con.id}`, posicion: null }],
        datos: { de: con.de, a: con.a },
      });
    }
  }

  c.valores = [
    metrica("margen_largo_mm", "Margen por lado en largo", ap.margenX, "mm", "geometría del diseño", "mayor"),
    metrica("margen_ancho_mm", "Margen por lado en ancho", ap.margenY, "mm", "geometría del diseño", "mayor"),
    metrica("holgura_superior_mm", "Holgura superior", ap.holguraSup, "mm", "geometría del diseño", "mayor"),
    metrica("holgura_inferior_mm", "Holgura inferior", ap.holguraInf, "mm", "geometría del diseño", "mayor"),
    metrica("alto_modulo_mm", "Alto del módulo", ap.altoModulo, "mm", "geometría del diseño", "menor"),
  ];
  return cerrarCorrida(c, ctx, "encaje.json", { envolvente: env, apilado: ap }, b, t0);
}

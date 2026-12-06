import type { ContextoCorrida } from "../kicad/drc.ts";
import type { Material } from "../conocimiento/cargar.ts";
import type { Diseno } from "../modelo/tipos.ts";
import type { ReglasProyecto } from "../reglas.ts";
import { cerrarCorrida, corridaBase, metrica, noEjecutada } from "./base.ts";

// MAT-01 del catálogo usa este escenario de ensayo sobre una lámina libre.
export function expansionEspesor(
  d: Diseno,
  material: Material | null,
  reglas: ReglasProyecto,
  ctx: ContextoCorrida,
) {
  const inicio = Date.now();
  const c = corridaBase(
    ctx,
    "expansion_termica",
    "Expansión libre del laminado · MAT-01",
    "precompliance",
    reglas.rulesHash,
  );
  c.coverage.notChecked.push(
    "Temperatura de funcionamiento, alabeo, presión del montaje, deformación del cobre y fatiga.",
  );
  c.supuestos.push(
    "Escenario MAT-01 del catálogo: calentamiento uniforme de 20 a 60 °C, espesor nominal tratado como laminado libre.",
  );
  const coef = material?.propiedades.cte_z_ppm_K;
  if (
    !coef ||
    !material ||
    !["isola-370hr", "rogers-ro4350b"].includes(material.id)
  )
    return noEjecutada(
      c,
      "Falta un CTE de espesor documentado y aplicable al intervalo de 20 a 60 °C.",
    );
  c.fuentes.push({
    dato: material.nombre + " · CTE Z. " + coef.condicion,
    nivel: coef.nivel,
    fuente: coef.fuente,
  });
  const deltaK = 40;
  const incrementoUm = coef.valor * 1e-3 * d.placa.espesor_mm * deltaK;
  c.valores.push(
    metrica(
      "expansion_libre_z_um",
      "Cambio de espesor de la lámina",
      incrementoUm,
      "µm",
      "MAT-01, Δz = αz · espesor · ΔT. " + material.nombre,
      null,
    ),
  );
  c.supuestos.push(
    "Resultado informativo. No se ha declarado un límite admisible de expansión.",
  );
  return cerrarCorrida(
    c,
    ctx,
    "expansion.json",
    {
      material: material.id,
      espesor_mm: d.placa.espesor_mm,
      cte_ppm_K: coef.valor,
      delta_K: deltaK,
    },
    [],
    inicio,
  );
}

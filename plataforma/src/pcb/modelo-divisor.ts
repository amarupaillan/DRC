// Familia de referencia de baja tensión. Las tres interfaces y el contorno
// permanecen fijos aunque cambie el número de resistencias del brazo superior.
export const ejemplo = {
  superiores_ohm: [1000, 1000, 2000],
  inferior_ohm: 4000,
  valores_permitidos_ohm: [1000, 2000, 4000],
  vin_V: [3.2, 3.4],
  carga_ohm: [100000, 1000000],
  tolerancia_rel: 0.01,
  salida_V: [1.52, 1.73],
  potencia_max_W: 0.05,
  tension_max_resistor_V: 5,
};
export type Ficha = typeof ejemplo;

function positivo(x: unknown) {
  return typeof x === "number" && Number.isFinite(x) && x > 0;
}
export function validarFicha(f: Ficha) {
  if (!f || Object.keys(f).sort().join() !== Object.keys(ejemplo).sort().join())
    throw Error("Usa los campos de la ficha que imprime el comando ejemplo.");
  for (const k of ["vin_V", "carga_ohm", "salida_V"] as const) {
    const a = f[k];
    if (
      !Array.isArray(a) ||
      a.length !== 2 ||
      !a.every(positivo) ||
      a[0] > a[1]
    )
      throw Error("Intervalo positivo [mínimo,máximo] inválido en " + k);
  }
  if (
    f.vin_V[1] > 12 ||
    !Number.isFinite(f.tolerancia_rel) ||
    f.tolerancia_rel < 0 ||
    f.tolerancia_rel >= 1
  )
    throw Error(
      "Esta familia admite hasta 12 V DC y tolerancia relativa entre 0 y 1 (exclusive en 1).",
    );
  if (
    !Array.isArray(f.superiores_ohm) ||
    !f.superiores_ohm.length ||
    f.superiores_ohm.length > 6 ||
    !Array.isArray(f.valores_permitidos_ohm) ||
    !f.valores_permitidos_ohm.every(positivo) ||
    ![...f.superiores_ohm, f.inferior_ohm].every(
      (r) => positivo(r) && f.valores_permitidos_ohm.includes(r),
    ) ||
    !positivo(f.potencia_max_W) ||
    !positivo(f.tension_max_resistor_V)
  )
    throw Error(
      "Revisa los valores permitidos, el brazo de 1–6 resistencias y los límites por pieza.",
    );
}

// La salida es monótona en cada entrada. Para disipación usamos cotas
// conservadoras de I y R (sus extremos no tienen que ser simultáneos).
export function calcular(f: Ficha) {
  const t = f.tolerancia_rel;
  const alto = f.superiores_ohm.reduce((a, b) => a + b, 0);
  const paralelo = (a: number, b: number) => 1 / (1 / a + 1 / b);
  const bajoMin = paralelo(f.inferior_ohm * (1 - t), f.carga_ohm[0]);
  const bajoMax = paralelo(f.inferior_ohm * (1 + t), f.carga_ohm[1]);
  const vmin = (f.vin_V[0] * bajoMin) / (alto * (1 + t) + bajoMin);
  const vmax = (f.vin_V[1] * bajoMax) / (alto * (1 - t) + bajoMax);
  const imax = f.vin_V[1] / (alto * (1 - t) + bajoMin);
  const caidas = [...f.superiores_ohm.map((r) => imax * r * (1 + t)), vmax];
  const potencias = [
    ...f.superiores_ohm.map((r) => imax ** 2 * r * (1 + t)),
    vmax ** 2 / (f.inferior_ohm * (1 - t)),
  ];
  return {
    salida_V: [vmin, vmax],
    corriente_entrada_max_A: imax,
    cotas_caida_V: caidas,
    cotas_potencia_W: potencias,
    dentro:
      vmin >= f.salida_V[0] &&
      vmax <= f.salida_V[1] &&
      caidas.every((v) => v <= f.tension_max_resistor_V) &&
      potencias.every((p) => p <= f.potencia_max_W),
  };
}

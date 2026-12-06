// Node 24+. Cada muestra usa el mismo cálculo DC que el divisor de la plataforma.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { calcular, ejemplo, validarFicha, type Ficha } from "../../../../plataforma/src/pcb/modelo-divisor.ts";

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function ejecutar(archivo: string, muestras: number, semilla: string) {
  if (!Number.isSafeInteger(muestras) || muestras < 1 || muestras > 1_000_000)
    throw Error("Elige entre 1 y 1 000 000 de muestras por corrida.");
  const bytes = readFileSync(archivo);
  const ficha: Ficha = JSON.parse(bytes.toString("utf8"));
  validarFicha(ficha);
  const salidas: number[] = [];
  const fallas = { salida_V: 0, potencia_W: 0, caida_V: 0 };
  let pasan = 0;
  // Hasta nueve entradas por muestra. Generar bloques de ocho uniformes de 32 bits.
  let bloque = Buffer.alloc(0);
  let posicion = 0;
  let contador = 0;
  function uniforme(min: number, max: number) {
    if (posicion === bloque.length) {
      bloque = createHash("sha256").update(JSON.stringify([semilla, contador++])).digest();
      posicion = 0;
    }
    const u = bloque.readUInt32BE(posicion) / 2 ** 32;
    posicion += 4;
    return min + (max - min) * u;
  }
  function resistor(r: number) {
    return r * uniforme(1 - ficha.tolerancia_rel, 1 + ficha.tolerancia_rel);
  }
  for (let i = 0; i < muestras; i++) {
    const vin = uniforme(ficha.vin_V[0], ficha.vin_V[1]);
    const carga = uniforme(ficha.carga_ohm[0], ficha.carga_ohm[1]);
    const punto = calcular({
      ...ficha, vin_V: [vin, vin], carga_ohm: [carga, carga], tolerancia_rel: 0,
      superiores_ohm: ficha.superiores_ohm.map(resistor), inferior_ohm: resistor(ficha.inferior_ohm),
    });
    const v = punto.salida_V[0];
    if (![v, ...punto.cotas_caida_V, ...punto.cotas_potencia_W].every(Number.isFinite))
      throw Error("El modelo produjo una magnitud no finita en la muestra " + (i + 1));
    salidas.push(v);
    if (v < ficha.salida_V[0] || v > ficha.salida_V[1]) fallas.salida_V++;
    if (punto.cotas_potencia_W.some(p => p > ficha.potencia_max_W)) fallas.potencia_W++;
    if (punto.cotas_caida_V.some(c => c > ficha.tension_max_resistor_V)) fallas.caida_V++;
    if (punto.dentro) pasan++;
  }
  salidas.sort((a, b) => a - b);
  const percentil = (p: number) => salidas[Math.ceil(p * muestras) - 1];
  const p = pasan / muestras;
  const z = 1.959963984540054;
  const ajuste = z ** 2 / muestras;
  const centro = (p + ajuste / 2) / (1 + ajuste);
  const radio = z * Math.sqrt((p * (1 - p) + ajuste / 4) / muestras) / (1 + ajuste);
  return {
    origen: "simulacion", modelo: "divisor DC ideal con carga", ficha_sha256: sha256(bytes), ficha,
    muestreo: "Uniformes independientes para VIN, carga y cada tolerancia resistiva",
    motor: {
      node: process.version,
      simulador_sha256: sha256(readFileSync(import.meta.filename)),
      modelo_sha256: sha256(readFileSync(new URL("../../../../plataforma/src/pcb/modelo-divisor.ts", import.meta.url))),
    },
    semilla, muestras, pasan, fallan: muestras - pasan, fallas_por_criterio: fallas,
    fraccion_cumple: p, ic95_wilson_muestreo: [p === 0 ? 0 : centro - radio, p === 1 ? 1 : centro + radio],
    salida_V: { p05: percentil(0.05), mediana: percentil(0.5), p95: percentil(0.95) },
    cotas_deterministas: calcular(ficha),
  };
}

try {
  const [archivo, n, semilla, ...extra] = process.argv.slice(2);
  if (archivo === "--ejemplo" && process.argv.length === 3) {
    console.log(JSON.stringify(ejemplo, null, 2));
  } else if (!archivo || !n || !semilla || extra.length) {
    throw Error("Uso: node divisor.ts FICHA.json MUESTRAS SEMILLA");
  } else {
    console.log(JSON.stringify(ejecutar(archivo, Number(n), semilla), null, 2));
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 2;
}

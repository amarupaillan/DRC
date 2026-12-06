# Comprobar la potencia por resistor al fusionar un brazo del divisor

Cuando una variante conserva la resistencia total del brazo superior, comprueba la disipación de cada pieza antes de aceptar la reducción.

En el divisor de ejemplo, el cálculo bajo carga dio el mismo intervalo de salida (1,553 a 1,714 V) con tres resistores en el brazo superior (1 kΩ, 1 kΩ y 2 kΩ) y con uno de 4 kΩ. La mayor cota de potencia por pieza subió de 0,7415 a 0,7737 mW. Con el límite del ensayo de 0,75 mW, la base pasó y la variante quedó descartada. Son cotas calculadas para esa ficha.

**Cómo reproducir el cálculo.** Usa 3,2 a 3,4 V de entrada, un resistor inferior de 4 kΩ, tolerancia de ±1 % en los resistores del divisor y una carga entre 100 kΩ y 1 MΩ. En las expresiones siguientes, `||` indica dos resistencias en paralelo y las resistencias están en ohmios.

- Para la salida mínima usa `Bmin = 3960 || 100000` y calcula `3,2 × Bmin / (4040 + Bmin)`. Para la máxima usa `Bmax = 4040 || 1000000` y calcula `Vmax = 3,4 × Bmax / (3960 + Bmax)`. Ambas variantes tienen el mismo brazo superior total.
- La cota de corriente del brazo superior es `Imax = 3,4 / (3960 + Bmin)`. Para cada resistor superior de valor nominal R, usa la cota conservadora `Imax² × 1,01 × R`. Para el inferior usa `Vmax² / 3960`. La mayor cota corresponde al resistor inferior en la base y al superior en la variante.

El caso se reproduce desde la raíz con `node --test --test-name-pattern='las esquinas incluyen la carga' plataforma/test/pcb-agente.test.ts`. [Prueba del divisor](../../../../plataforma/test/pcb-agente.test.ts) · [Cálculo de las cotas](../../../../plataforma/src/pcb/divisor.ts)

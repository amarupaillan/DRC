# Comprobar la potencia por resistor al fusionar un brazo del divisor

Cuando una variante conserva la resistencia total del brazo superior, comprueba la disipación de cada pieza antes de aceptar la reducción.

En el divisor de ejemplo, el cálculo bajo carga dio el mismo intervalo de salida (1,553 a 1,714 V) con tres resistores en el brazo superior (1 kΩ, 1 kΩ y 2 kΩ) y con uno de 4 kΩ. La mayor cota de potencia por pieza subió de 0,7415 a 0,7737 mW. Con el límite del ensayo de 0,75 mW, la base pasó y la variante quedó descartada. Son cotas calculadas para esa ficha.

El caso se reproduce desde la raíz con `node --test --test-name-pattern='las esquinas incluyen la carga' plataforma/test/pcb-agente.test.ts`. [Prueba del divisor](../../../../plataforma/test/pcb-agente.test.ts) · [Cálculo de las cotas](../../../../plataforma/src/pcb/divisor.ts)

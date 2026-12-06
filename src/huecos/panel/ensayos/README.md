# Ensayos locales reproducibles

Este runner reúne las pruebas existentes y guarda sus salidas antes de conectar
el ciclo de edición al panel. No cambia contratos ni requiere dependencias nuevas.
Usa Python 3 y un Node **24 o superior de la arquitectura nativa de la instalación**.
KiCad 10 con bibliotecas y libngspice son necesarios para las integraciones CAD.

Desde la raíz, elegir el ejecutable de Node 24+ y una carpeta de salida nueva:

```sh
python3 src/huecos/panel/ensayos/ejecutar.py --node /ruta/a/node --fase base --salida .pcbqa-state/ensayos/base-01
python3 src/huecos/panel/ensayos/ejecutar.py --node /ruta/a/node --fase estadistica --salida .pcbqa-state/ensayos/estadistica-01
python3 src/huecos/panel/ensayos/ejecutar.py --node /ruta/a/node --fase markov --salida .pcbqa-state/ensayos/markov-01
```

- **base** ejecuta test, typecheck, lint y build de la app, los tests Node de
  `plataforma/` y sus tests Python. Conserva las salidas y códigos originales.
  Un comando terminado con código 0 no demuestra que no haya tests omitidos:
  revisar también las cuentas de cada log. Ejecutar sin otro build simultáneo.
- **estadistica** ejecuta el divisor DC de `simular-pcb`: base y estrés de carga,
  dos semillas por escenario y 10000 muestras por réplica (ajustable con
  `--muestras`). Son distribuciones exploratorias del ejemplo, no datos de
  fabricación. Wilson describe el error de muestreo condicionado al modelo.
  Las tasas son por escenario; no se combinan sin pesos de uso justificados.
- **markov** genera una fixture propia y ensaya fusiones en dos ciclos con un
  historial compartido exclusivo de ese ensayo. El límite sintético de 0,75 mW
  sirve para comprobar que se rechaza una reducción que conserva VOUT pero
  excede la potencia. Ejecuta ERC, DRC, paridad, netlist y ngspice antes de
  registrar cada observación comparable. No modifica las referencias Raspberry.
  El runner comprueba además que las reglas y la versión se conserven, que los
  hashes de los originales generados sigan intactos, que se descarte la fusión
  por potencia y que el segundo ciclo recupere el historial. Un control fallido
  termina el ensayo con código 1 aunque los subprocesos hayan terminado con 0.

`ensayo.json` conserva commit, hash del diff seguido por git cuando existe,
hashes de código y skills, versiones, comandos, tiempos, códigos, hashes de logs
y vínculos a resultados. Un timeout o error de arranque queda registrado.
Los archivos locales de evidencia y los estados de aprendizaje se mantienen en
la carpeta elegida; `.pcbqa-state/` está fuera de git. No reutilizar esa memoria
de ejercicios como conjunto de evaluación independiente.

Los logs son salidas originales de herramientas: revisarlos antes de compartirlos.
No se configura ni invoca un LLM. Las comprobaciones CAD/simuladas no son evidencia
de hardware ni certificación. `no_findings` conserva su significado del contrato.

Siguiente integración: exponer artefactos y resultados por revisión al panel,
con coincidencia de hash entre el archivo dibujado y la corrida seleccionada.
La ejecución de cambios en placas del usuario requiere una propuesta aprobada.

## Editar una PCB existente: diez casos

Con la app corriendo en el puerto elegido y Node 24, ejecutar desde la raíz:

```sh
node src/huecos/panel/ensayos/editar-existentes.mjs http://localhost:3002 .pcbqa-state/edicion-existentes/nueva-evidencia
```

La carpeta de salida debe ser nueva y su padre debe existir. El runner usa el estado
del servidor indicado: no selecciona ni cambia `PCBQA_STATE_DIR` del proceso ya abierto.
Para aislarlo, arrancar la app con esa variable antes del ensayo. Las corridas creadas
se conservan en ese servidor y pueden abrirse con `/pcbqa?revision=<runId>`.

Prueba movimiento y giro en Pi 4 comunitaria; valor, retirada de punto de prueba,
movimiento/ancho de pista y cuatro variantes de contorno en CM4 IO oficial. Usa además
una placa propia independiente como control. Son diez **casos de modificación**, no
diez formatos de archivo. Las entradas son `.kicad_pcb` y su proyecto opcional.

El flujo HTTP real sube la base, previsualiza, confirma el hash, crea la hija, repite
la confirmación para comprobar idempotencia y descarga la copia medida. Construye
geometría 2D y escena 3D y ejecuta, por separado, el verificador del proyecto completo:
ERC, DRC con relleno/paridad y netlist. Ese segundo verificador tiene distinto alcance
del DRC de la API; sus cuentas no se mezclan. No se invoca ningún LLM ni se automatiza
el ruteo de las interfaces rápidas. En la Pi 4, el contorno del visor es aproximado y
el archivo comunitario no representa un diseño completo validado.

Revisar siempre los avisos de bibliotecas: el verificador copia el directorio del
proyecto, no sus dependencias externas. En la primera tanda quedaron enlaces sin
resolver, incluida la biblioteca Pi 4 `../lib/`. ERC/paridad/netlist se ejecutaron,
pero eso no demuestra una verificación sin dependencias pendientes.

El panel **Editar → Proponer un contorno propio** y
`POST /api/agente/editar-existente` usan el mismo servicio. Enviar `modo:
"previsualizar"`, `baseRunId`, `boardHash` y `cambio`. Confirmar con `modo: "aplicar"`,
los mismos datos, `propuestaHash` y `aprobado: true`. Operaciones: las de Manos
(`CambioEdicion`) más `contorno_poligono` con `puntos: [{x, y}, …]` en mm. Se rechazan
cruces, vértices repetidos, pistas bloqueadas, referencias ambiguas, cambios vacíos
de pista, hash de base alterado y confirmaciones ajenas. Los calados y Edge.Cuts en
huellas requieren edición específica; nunca se borran para conseguir otra forma.

El servicio conserva la identidad `tstamp` de KiCad 6, adapta los UUID de pista y
estabiliza el UUID aleatorio del recorte para obtener una propuesta reproducible.
La confirmación persiste su autorización y evita duplicar hijas. Si el proceso cae
después de reservarla, pide recuperar el registro en lugar de crear otra revisión.

Evidencia de la primera tanda y sus límites:
[`../auditorias/edicion-existentes-2026-12-06.md`](../auditorias/edicion-existentes-2026-12-06.md).

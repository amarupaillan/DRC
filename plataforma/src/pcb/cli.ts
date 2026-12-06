import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { calcular, ejemplo, validarFicha } from "./divisor.ts";
import { MemoriaMarkov } from "./markov.ts";
import { medir, optimizar } from "./optimizar.ts";
import { compararProyectos } from "./comparar-proyectos.ts";
import { optimizarPistas } from "./pistas.ts";
import { verificar } from "./verificar.ts";
import { ejemplo as ejemploModulo } from "../modulo.ts";
import { crearRevision, evaluar, obtenerRevision } from "../revisiones.ts";
import { compararCorridas } from "../comparar.ts";
import { dirConocimiento } from "../rutas.ts";
import { construirEscena } from "../kicad/escena3d.ts";
import { disenarCmd, evaluarDisenoCmd, extraerReferenciaCmd, verificarDisenoCmd } from "../diseno/comandos.ts";

const ayuda = `pcb — diseño y ensayo local, salida JSON
  multiestacion ENTRADA DIR [PLAN]   Interpretar un lote, combinar señales y reconstruir circuitos
  tareas listar [ESTADO]             Consultar tareas asignadas por vacíos de cobertura
  tareas ver ID | tomar ID AGENTE    Inspeccionar evidencia o asumir una tarea
  aprender-perfil PERFIL BIEN MAL    Validar y registrar un lector de tabla declarativo
  ejemplo                            Ficha del divisor de baja tensión
  calcular-divisor FICHA.json        Medir esquinas DC de la ficha con el modelo analítico
  crear FICHA.json DIRECTORIO        Construir y medir una revisión nueva
  verificar ARCHIVO DIRECTORIO       ERC, DRC con relleno y paridad, netlist XML
  optimizar FICHA.json DIR [LÍMITE]  Probar fusiones en copias (por defecto 12)
  comparar-proyectos BASE VAR DIR    Medir dos proyectos y contrastar BOM, pines y reglas
  optimizar-pistas PCB RED DIR [N]   Fusionar tramos rectos en una copia de PCB KiCad
  preferencia ID VALOR               Priorizar, postergar o neutral (observación de una variante)
  catalogo [DISCIPLINA]              Consultar ensayos y límites de knowledge/
  escena3d PCB SALIDA.json           Convertir cualquier .kicad_pcb en la escena 3D del panel
  extraer-referencia FUENTE DIR      Piezas, pines del módulo, mecánica, clases y bloques (cm4io, cm5io o ruta)
  disenar FICHA.json DIR             Componer una placa con bloques probados, verificar y listar lo que falta rutear
  verificar-diseno PCB               Verificadores de pares rápidos (V-VIAS, V-REF, V-CURVA, V-STUB, V-ESD…)
  evaluar-diseno FUENTE PCB          Comparar conexiones, ubicación, contorno y ruteo contra la referencia
  modulo-ejemplo                     Parámetros del módulo STM32 del panel
  modulo-crear FICHA.json            Crear revisión visible en el panel (padre opcional)
  modulo-evaluar ID                  Ejecutar motores del panel sobre la revisión
  modulo-comparar ID                 Comparar con el padre evaluado
Crear, verificar y optimizar requieren un directorio de salida nuevo. Códigos:
0 operación terminada en el alcance declarado, 1 hallazgos o base fuera de límites,
2 entrada o motor inválidos, 3 verificación incompleta. El JSON detalla la parada.`;
const leer = (p: string) => JSON.parse(readFileSync(p, "utf8"));
async function main([cmd, ...args]: string[]) {
  function aridad(min: number, max = min) {
    if (args.length < min || args.length > max)
      throw Error("Argumentos inválidos. Usa --help.");
  }
  switch (cmd) {
    case undefined:
    case "--help":
    case "-h":
      console.log(ayuda);
      return;
    case "ejemplo":
      aridad(0);
      return ejemplo;
    case "modulo-ejemplo":
      aridad(0);
      return ejemploModulo();
    case "modulo-crear":
      aridad(1);
      return crearRevision(leer(args[0]));
    case "modulo-evaluar": {
      aridad(1);
      const corridas = await evaluar(args[0]);
      estado(corridas.map((c) => c.result));
      return corridas;
    }
    case "modulo-comparar": {
      aridad(1);
      const b = obtenerRevision(args[0]);
      if (!b.padre || !b.evaluacion)
        throw Error("Se requieren una revisión evaluada y su padre evaluado.");
      const a = obtenerRevision(b.padre);
      if (!a.evaluacion) throw Error("Evalúa el padre primero.");
      return b.evaluacion.map((c: any) => {
        const orig = a.evaluacion.find((x: any) => x.checkType === c.checkType);
        return orig
          ? compararCorridas(orig, c)
          : {
              checkType: c.checkType,
              comparable: false,
              motivos: ["ausente_en_origen"],
            };
      });
    }
    case "optimizar-pistas": {
      aridad(3, 4);
      const r = await optimizarPistas(
        args[0],
        args[1],
        args[2],
        args.length === 4 ? Number(args[3]) : 12,
      );
      process.exitCode =
        r.errorMotor || r.parada === "condiciones_distintas"
          ? 2
          : r.baseAdmisible
            ? 0
            : 3;
      return r;
    }
    case "comparar-proyectos": {
      aridad(3);
      const r = await compararProyectos(args[0], args[1], args[2]);
      const corridas = [
        ...Object.values(r.origen.resultados),
        ...Object.values(r.variante.resultados),
      ];
      estado(corridas.map((c) => c.estado));
      if (!r.comparable && process.exitCode === 0) process.exitCode = 3;
      return r;
    }
    case "preferencia": {
      aridad(2);
      using memoria = new MemoriaMarkov();
      return memoria.preferir(args[0], args[1]);
    }
    case "escena3d": {
      aridad(2);
      if (!args[0].endsWith(".kicad_pcb")) throw Error("La entrada debe ser un .kicad_pcb.");
      if (existsSync(args[1])) throw Error("La salida ya existe: elige un archivo nuevo.");
      const e = construirEscena(readFileSync(args[0], "utf8"), args[0]);
      writeFileSync(args[1], JSON.stringify(e));
      const clases: Record<string, number> = {};
      for (const c of e.componentes) clases[c.clase] = (clases[c.clase] ?? 0) + 1;
      return {
        salida: resolve(args[1]),
        tamano_mm: [+(e.bbox[2] - e.bbox[0]).toFixed(2), +(e.bbox[3] - e.bbox[1]).toFixed(2)],
        grosor_mm: e.grosor,
        componentes: e.componentes.length,
        por_clase: clases,
        pistas: { F: e.caras.F.pistas.length / 5, B: e.caras.B.pistas.length / 5 },
        vias: e.vias.length / 4,
        avisos: e.avisos,
      };
    }
    case "extraer-referencia":
      aridad(2);
      return extraerReferenciaCmd(args[0], args[1]);
    case "disenar":
      aridad(2);
      return disenarCmd(args[0], args[1]);
    case "verificar-diseno":
      aridad(1);
      return verificarDisenoCmd(args[0]);
    case "evaluar-diseno":
      aridad(2);
      return evaluarDisenoCmd(args[0], args[1]);
    case "catalogo": {
      aridad(0, 1);
      const tests = leer(join(dirConocimiento(), "tests/catalog.json")).tests;
      const selec = tests.filter(
        (t: any) => !args.length || t.disciplina === args[0],
      );
      if (!selec.length) throw Error("Disciplina desconocida.");
      return selec;
    }
    case "verificar": {
      aridad(2);
      const r = await verificar(args[0], args[1]);
      estado(Object.values(r.resultados).map((v) => v.estado));
      return r;
    }
    case "calcular-divisor": {
      aridad(1);
      const f = leer(args[0]);
      validarFicha(f);
      const r = calcular(f);
      process.exitCode = r.dentro ? 0 : 1;
      return r;
    }
    case "crear":
    case "optimizar": {
      aridad(2, cmd === "crear" ? 2 : 3);
      const f = leer(args[0]);
      validarFicha(f);
      if (cmd === "crear") {
        const r = await medir(f, resolve(args[1]));
        process.exitCode = r.errorMotor ? 2 : r.aceptable ? 0 : 1;
        return r;
      }
      const r = await optimizar(
        f,
        resolve(args[1]),
        args[2] === undefined ? 12 : Number(args[2]),
      );
      process.exitCode =
        r.parada === "error_motor" ||
        r.parada === "condiciones_distintas"
          ? 2
          : r.revisionRecomendada
            ? 0
            : 1;
      return r;
    }
    default:
      throw Error("Comando desconocido. Usa --help.");
  }
}
function estado(estados: string[]) {
  process.exitCode = estados.includes("tool_error")
    ? 2
    : estados.includes("findings")
      ? 1
      : estados.includes("not_executed")
        ? 3
        : 0;
}
try {
  const res = await main(process.argv.slice(2));
  if (res !== undefined) console.log(JSON.stringify(res, null, 2));
} catch (e) {
  console.error(JSON.stringify({ error: (e as Error).message }));
  process.exitCode = 2;
}

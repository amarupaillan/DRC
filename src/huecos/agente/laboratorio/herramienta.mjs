// Puente de herramientas locales. Solo recibe comandos fijos del servidor; no recibe código del modelo.
import { readFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { generar, validarFicha, calcular } from '../../../../plataforma/src/pcb/divisor.ts';
import { verificar } from '../../../../plataforma/src/pcb/verificar.ts';
import { medir } from '../../../../plataforma/src/pcb/optimizar.ts';
import { compararProyectos } from '../../../../plataforma/src/pcb/comparar-proyectos.ts';
import { MemoriaMarkov } from '../../../../plataforma/src/pcb/markov.ts';

const leer = (p) => JSON.parse(readFileSync(p, 'utf8'));
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
let raw = '';
for await (const chunk of process.stdin) {
  raw += chunk;
  if (Buffer.byteLength(raw) > 65536) throw Error('Entrada demasiado grande.');
}
const req = JSON.parse(raw);
const ficha = leer('ficha.json');
validarFicha(ficha);
let resultado;
if (req.accion === 'crear') {
  mkdirSync('cad'); generar(ficha, resolve('cad'));
  resultado = { boardHash: hash('cad/board.kicad_pcb') };
} else if (req.accion === 'tecnica') {
  resultado = await verificar(resolve('cad/board.kicad_pcb'), resolve('tecnica'));
} else if (req.accion === 'electrica' || req.accion === 'esfuerzo') {
  const f = req.accion === 'esfuerzo' ? { ...ficha, carga_ohm: req.carga } : ficha;
  resultado = await medir(f, resolve(req.accion));
  if (resultado.boardHash !== hash('cad/board.kicad_pcb')) throw Error('La geometría medida no coincide con la revisión.');
  resultado.verificacion = leer(join(req.accion, 'evidencia/verificacion.json'));
  resultado.spiceDetalle = leer(join(req.accion, 'evidencia/spice.json'));
  resultado.cotas = calcular(f);
} else if (req.accion === 'comparacion') {
  resultado = await compararProyectos(resolve(req.base, 'cad/board.kicad_pro'), resolve('cad/board.kicad_pro'), resolve('comparacion'));
} else if (req.accion === 'aprender' || req.accion === 'consultar-memoria') {
  // Estado de este contexto nuevo: un requisito de carga pendiente (1) o resuelto (0).
  // Memoria separada de las fusiones y de los tests; la observación cita evidencia guardada.
  using memoria = new MemoriaMarkov(resolve('../memoria-ejemplo'));
  const [{ decision }] = memoria.ordenar(req.contexto, 1, [{ accion: 'reducir-impedancia-10' }]);
  resultado = { decision };
  if (req.accion === 'aprender') {
    const observacion = memoria.observar(decision, req.resuelto, resolve('comparacion/retroalimentacion.json'));
    resultado = { decision, observacion, destino: req.resuelto ? 0 : 1 };
  }
} else throw Error('Herramienta no permitida.');
console.log(JSON.stringify({ ...resultado, runtime: process.version, adaptadorSha256: hash(new URL(import.meta.url)) }));

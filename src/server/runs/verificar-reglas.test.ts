import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kicadCliStatus, locateKicadCli } from '@/server/kicad/locate';
import { crearCorrida } from './ejecutar';
import { bloquesDru, pistasDru, verificarReglas } from './verificar-reglas';

const SONDA = path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda');
const placaB = readFileSync(path.join(SONDA, 'B/placa.kicad_pcb'));
const DRU_OK = '(version 1)\n(rule "sep"\n  (constraint clearance (min 1.5mm)))\n';
// La errata del issue #29: «clearence» en vez de «clearance».
const DRU_ERRATA = '(version 1)\n(rule "sep"\n  (constraint clearence (min 1.5mm)))\n';

describe('bloquesDru y pistasDru', () => {
  it('separa los bloques de primer nivel respetando comillas y comentarios', () => {
    expect(bloquesDru('# nota (con paréntesis\n(version 1)\n(rule "a (b)" (constraint clearance (min 1mm)))')).toEqual([
      '(version 1)', '(rule "a (b)" (constraint clearance (min 1mm)))',
    ]);
    expect(bloquesDru('(version 1)\n(rule "a" (constraint clearance (min 1mm))')).toBeNull();
  });
  it('sugiere la restricción mal escrita y la versión que falta', () => {
    expect(pistasDru(DRU_ERRATA)).toEqual(['En la regla «sep», «clearence» no es una restricción de KiCad.']);
    expect(pistasDru(DRU_OK)).toEqual([]);
    expect(pistasDru('(rule "sep" (constraint clearance (min 1mm)))')).toEqual(['Falta la línea «(version 1)» al inicio.']);
  });
});

const estado = await kicadCliStatus();
describe.skipIf(!estado.available)('reglas personalizadas con kicad-cli real (#29)', () => {
  const carpeta = mkdtempSync(path.join(os.tmpdir(), 'pcbqa-29-'));
  const correr = (dru: string) => crearCorrida({
    board: { nombre: 'placa.kicad_pcb', datos: placaB },
    rules: { nombre: 'reglas.kicad_dru', datos: Buffer.from(dru) },
    projectId: 'sonda-29', revisionId: 'B', carpeta,
  });

  it.skipIf(estado.version !== '10.0.8')('carga la plantilla íntegra de interfaces con sus catorce reglas en KiCad 10.0.8', async () => {
    const original = readFileSync(path.join(process.cwd(), 'knowledge/interfaces/plantillas/interfaces.kicad_dru'));
    const bin = await locateKicadCli();
    expect(estado.version).toBe('10.0.8');
    expect(bin).not.toBeNull();
    expect(await verificarReglas(bin!, estado.version!, original)).toEqual({ estado:'cargadas', reglas:14 });
    expect(readFileSync(path.join(process.cwd(), 'knowledge/interfaces/plantillas/interfaces.kicad_dru'))).toEqual(original);
  }, 60_000);

  it('con la regla bien escrita, el DRC aplica el margen de 1,5 mm', async () => {
    const { run } = await correr(DRU_OK);
    expect(run.result).toBe('findings');
    expect(run.findings.some((f) => f.ruleCode === 'clearance')).toBe(true);
  }, 60_000);

  it('con una errata, la corrida no sale limpia: tool_error que nombra la regla', async () => {
    const { run, dir } = await correr(DRU_ERRATA);
    expect(run.result).toBe('tool_error');
    expect(run.toolError?.kind).toBe('input_invalid');
    expect(run.toolError?.message).toContain('«sep»');
    expect(run.toolError?.message).toContain('clearence');
    expect(run.findings).toHaveLength(0);
    const v = JSON.parse(readFileSync(path.join(dir, 'reglas-verificacion.json'), 'utf8')) as { estado: string; reglasQueFallan: string[] };
    expect(v).toMatchObject({ estado: 'no_cargadas', reglasQueFallan: ['sep'] });
  }, 60_000);

  it('solo culpa a la regla que falla cuando hay varias', async () => {
    const { run } = await correr(`${DRU_ERRATA}(rule "ancho"\n  (constraint track_width (min 0.1mm)))\n`);
    expect(run.toolError?.message).toContain('«sep»');
    expect(run.toolError?.message).not.toContain('«ancho»');
  }, 60_000);
});

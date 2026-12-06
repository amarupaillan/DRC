import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { propuestaContornoObjetivo, empaquetarAsistentePCB, resumirSeveridadesAsistente } from './asistente-pcb';
import { editarTextoExistente } from '@/huecos/panel/editar-existente';
import { construirEscena } from '../../../plataforma/src/kicad/escena3d';
import { corridaDeLaSonda } from '@/huecos/panel/prueba-datos';
import { validarSeleccionAsistente } from '@/huecos/agente/asistente-pcb';
import { derivarEvaluacion } from '@/server/evaluacion-pcb/servicio';
const placa = readFileSync('pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb', 'utf8');
const hash = 'a'.repeat(64);
describe('intención geométrica: requisito con fuente, nunca resultado del motor', () => {
  it('construye una propuesta determinista con medidas exactas y conserva la base', () => {
    const original = placa, p = propuestaContornoObjetivo('Cambia el contorno a 8 cm × 50 mm', placa, hash).propuesta!;
    expect(p).not.toBeNull(); expect(p.findingId).toBeNull(); expect(p.requiresHumanApproval).toBe(true);
    expect(p.fuentes?.map(f => f.tipo)).toEqual(['objetivo_usuario', 'cad_base']);
    const a = editarTextoExistente(placa, p.cambio), b = editarTextoExistente(placa, p.cambio);
    expect(a.previewHash).toBe(b.previewHash);
    const [x0, y0, x1, y1] = construirEscena(a.texto, 'hija').bbox;
    expect([x1 - x0, y1 - y0]).toEqual([80, 50]); expect(placa).toBe(original);
  });
  it.each(['contorno más pequeño', 'contorno 80 x 50', 'contorno -80 x 50 mm', 'contorno 80 x 50 x 20 mm', 'contorno 80 x 50 mm2', 'contorno 80 x 50 mm y agujero', 'contorno 80 x 50 mm o 100 x 50 mm', 'contorno 0 x 50 mm', 'contorno 80.0000001 x 50 mm'])('no inventa cotas ni descarta restricciones: %s', objetivo => {
    const p = propuestaContornoObjetivo(objetivo, placa, hash); expect(p.propuesta).toBeNull(); expect(p.motivo).toBeTruthy();
  });
  it('la propuesta del requisito no se presenta como hallazgo medido', async () => {
    const p = empaquetarAsistentePCB(await corridaDeLaSonda(), 'modificar', 'Contorno de 80 x 50 mm', placa), a = p.propuestas.find(a => !a.findingId)!;
    expect(validarSeleccionAsistente(p, { estado: 'propuesta_usuario', hallazgoIds: [], accionId: a.id, ensayo: null }).propuesta?.id).toBe(a.id);
    expect(() => validarSeleccionAsistente(p, { estado: 'evidencia_motor', hallazgoIds: [p.hallazgos[0].id], accionId: a.id, ensayo: null })).toThrow(/geométrico/);
    expect(() => validarSeleccionAsistente(p, { estado: 'propuesta_usuario', hallazgoIds: [], accionId: null, ensayo: null })).toThrow(/requisito/);
    expect(JSON.stringify(p)).not.toContain('(kicad_pcb');
  });
  it('no oculta un hallazgo accionable por aparecer después de muchos no soportados', async () => {
    const run = await corridaDeLaSonda(), accionable = run.findings.find(f => f.ruleCode === 'clearance')!;
    run.findings = [...Array.from({ length: 42 }, (_, i) => ({ ...accionable, findingId: `sin-operador-${i}`, ruleCode: 'unconnected_items' })), accionable];
    const p = empaquetarAsistentePCB(run, 'modificar', 'Corrige separación', placa);
    expect(p.hallazgos).toHaveLength(40); expect(p.hallazgosOmitidos).toBe(3);
    expect(p.propuestas.some(a => a.findingId === accionable.findingId)).toBe(true);
    expect(p.motivosSinOperacion?.some(m => m.motivo.includes('rutear'))).toBe(true);
  });

  it('el resumen usa todas las entradas, separa exclusiones y no transforma severidad desconocida en aviso', async () => {
    const run = await corridaDeLaSonda(), f = run.findings[0];
    run.findings = [
      ...Array.from({ length: 41 }, (_, i) => ({ ...f, findingId: `aviso-${i}`, severity: 'warning' as const, engineSeverity: 'warning' })),
      { ...f, findingId: 'error', severity: 'error', engineSeverity: 'error' },
      { ...f, findingId: 'excluido-error', severity: 'error', engineSeverity: 'error', excluded: true },
      { ...f, findingId: 'excluido-motor', severity: 'warning', engineSeverity: 'exclusion', excluded: false },
      { ...f, findingId: 'desconocida', severity: 'warning', engineSeverity: 'otra-severidad' },
    ];
    const p = empaquetarAsistentePCB(run, 'testear', 'Revisa cobertura');
    expect(resumirSeveridadesAsistente(run)).toEqual({ totalEntradas: 45, erroresActivos: 1, avisosActivos: 41, excluidos: 2, severidadDesconocida: 1 });
    expect(p.resumenMotor).toEqual(resumirSeveridadesAsistente(run));
    expect(p.hallazgos).toHaveLength(40); expect(p.hallazgosOmitidos).toBe(5);
    expect(p.hallazgos[0]).toMatchObject({ severidadMotor: 'warning', seccion: f.section });
  });

  it('proyecta evaluación sin CAD/reportes, conserva criterio no determinado y separa parámetros declarados', async () => {
    const run = await corridaDeLaSonda();
    run.inputs = { ...run.inputs, project: null, customRules: null };
    const fuente = { archivo: run.inputs.board.name, sha256: run.boardHash, jsonPointer: null };
    const e = derivarEvaluacion(run, { run: { ...fuente, archivo: 'run.json' }, archivos: [fuente, { ...fuente, archivo: 'drc.json' }], contenidos: new Map([[run.inputs.board.name, Buffer.from(placa)]]) });
    e.parametros.push(
      { clave: 'setup', valor: '(setup (dato_cad_secreto 123))', unidad: null, origen: 'setup', fuente, estado: 'declarado' },
      { clave: 'reglas', valor: '(rule "no enviar" (constraint clearance (min 0.8mm)))', unidad: null, origen: 'dru', fuente, estado: 'declarado' },
      { clave: 'board.design_settings.rules.min_clearance', valor: 0.1, unidad: null, origen: 'project', fuente: { ...fuente, archivo: 'board.kicad_pro' }, estado: 'declarado' },
    );
    for (let i = 0; i < 60; i++) e.parametros.push({ clave: `board.design_settings.rules.parametro_${i}`, valor: i, unidad: null, origen: 'project', fuente, estado: 'declarado' });
    const p = empaquetarAsistentePCB(run, 'testear', 'Explica criterios y mediciones', placa, e), texto = JSON.stringify(p);
    expect(p.evaluacion?.decisionFuncional).toBe('no_evaluada');
    expect(p.evaluacion?.medicionesYCriterios.every(h => h.medicion.valor === null && h.criterio.comparacion === 'no_determinado')).toBe(true);
    expect(p.evaluacion?.parametrosDeclarados).toContainEqual(expect.objectContaining({ clave: 'board.design_settings.rules.min_clearance', valor: 0.1, estado: 'declarado' }));
    expect(p.evaluacion?.parametrosDeclarados).toHaveLength(24);
    expect(p.evaluacion?.parametrosOmitidos).toBe(e.parametros.length - 24);
    expect(p.evaluacion?.fuente).toEqual(e.evidencia.run);
    expect(p.evaluacion?.registroCompleto).toContain(encodeURIComponent(run.runId));
    expect(texto).not.toMatch(/kicad_pcb\s*\(|dato_cad_secreto|no enviar|"raw"/);
    expect(() => empaquetarAsistentePCB(run, 'testear', 'Revisa', undefined, { ...e, boardHash: 'otra' })).toThrow(/no corresponde/);
    expect(() => empaquetarAsistentePCB(run, 'testear', 'Revisa', undefined, { ...e, resumen: { ...e.resumen, errores: 99 } })).toThrow(/severidades/);
  });
});

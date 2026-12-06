import { it, expect } from 'vitest';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { EJEMPLO_LAB } from '@/huecos/contexto/laboratorio';
import { actuarLaboratorio, detalleLaboratorio } from './servicio';

it.skipIf(process.env.PCBQA_LAB_INTEGRATION !== '1')('idea → CAD → ERC/DRC → DC → esfuerzo → propuesta → variante aprobada de test → comparación → aprendizaje', async () => {
  const previous = process.env.PCBQA_STATE_DIR;
  const root = path.join(process.cwd(), '.pcbqa-state', 'integraciones-laboratorio', randomUUID());
  process.env.PCBQA_STATE_DIR = root;
  await mkdir(root, { recursive: true });
  const eventos: unknown[] = [];
  try {
    let base = await actuarLaboratorio({ accion: 'crear', ...EJEMPLO_LAB, confirmarSupuestos: true });
    eventos.push({ accion: 'crear', revision: base });
    expect(base.fases.requisitos.estado).toBe('completed');
    const dibujo = await detalleLaboratorio(base.id);
    expect(dibujo.board?.edges.length).toBeGreaterThan(0);
    expect(dibujo.board?.tracks.length).toBeGreaterThan(0);
    for (const accion of ['tecnica', 'electrica', 'esfuerzo', 'propuesta'] as const) {
      base = await actuarLaboratorio({ accion, id: base.id });
      eventos.push({ accion, revision: base });
    }
    expect(base.fases.tecnica.estado).toBe('completed');
    expect(base.fases.electrica.estado).toBe('completed');
    expect(base.fases.esfuerzo.estado).toBe('findings');
    expect(base.fases.propuesta.estado).toBe('pending_approval');
    expect(base.propuesta?.requiresHumanApproval).toBe(true);
    await expect(actuarLaboratorio({ accion: 'aplicar', id: base.id, propuestaId: base.propuesta!.id, aprobada: false })).rejects.toThrow();
    // Evento sintético de aprobación: nunca se registra como decisión de una persona.
    let variante = await actuarLaboratorio({ accion: 'aplicar', id: base.id, propuestaId: base.propuesta!.id, aprobada: true }, 'test_integracion');
    eventos.push({ accion: 'aprobacion_sintetica', revision: variante });
    expect(variante.aprobacion?.origen).toBe('test_integracion');
    expect(variante.padre).toBe(base.id);
    expect(variante.boardHash).not.toBe(base.boardHash);
    // #33: repetir la misma aceptación devuelve la misma variante, no otra.
    const repetida2 = await actuarLaboratorio({ accion: 'aplicar', id: base.id, propuestaId: base.propuesta!.id, aprobada: true }, 'test_integracion');
    expect(repetida2.id).toBe(variante.id);
    for (const accion of ['tecnica', 'electrica', 'esfuerzo', 'comparacion'] as const) {
      variante = await actuarLaboratorio({ accion, id: variante.id });
      eventos.push({ accion, revision: variante });
    }
    for (const fase of ['tecnica', 'electrica', 'esfuerzo', 'comparacion', 'retroalimentacion'] as const) expect(variante.fases[fase].estado).toBe('completed');
    expect(variante.fases.comparacion.datos.requisitoCargaResuelto).toBe(true);
    expect(variante.fases.tecnica.datos.rulesHash).toBe(base.fases.tecnica.datos.rulesHash);
    expect(createHash('sha256').update(await readFile(path.join(root, 'laboratorio', base.id, 'cad/board.kicad_pcb'))).digest('hex')).toBe(base.boardHash);
    expect(variante.fases.retroalimentacion.datos.memoria).toHaveProperty('observacion');
    const repetida = await actuarLaboratorio({ accion: 'crear', ...EJEMPLO_LAB, confirmarSupuestos: true });
    for (const accion of ['tecnica', 'electrica', 'esfuerzo'] as const) await actuarLaboratorio({ accion, id: repetida.id });
    const propuestaRepetida = await actuarLaboratorio({ accion: 'propuesta', id: repetida.id });
    expect(propuestaRepetida.propuesta?.paquete.memoria).toHaveProperty('decision.ensayos', 1);
  } finally {
    await writeFile(path.join(root, 'eventos.json'), JSON.stringify({ origen: 'test_integracion', aprobacionHumana: false, eventos }, null, 2));
    if (previous === undefined) delete process.env.PCBQA_STATE_DIR; else process.env.PCBQA_STATE_DIR = previous;
  }
}, 180000);

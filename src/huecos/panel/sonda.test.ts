import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sonda as agente } from '../agente/sonda';
import { sonda as aprendizaje } from '../aprendizaje/sonda';
import { sonda as contexto } from '../contexto/sonda';
import { armarPaquete } from '../contexto/paquete';
import { modeloFalso } from '../agente/modelos';
import { validarRespuesta } from '../agente/validar';
import { guardarDecision } from '../aprendizaje/almacen';
import { corridaDeEjemplo } from './prueba-datos';
import { sonda as panel } from './sonda';

vi.mock('../agente/asistente-pcb', () => ({ conexionAsistentePCB: vi.fn(async () => ({ disponible: true, modelo: 'gpt-6.1-sol', detalle: 'Modelo anunciado; respuesta no verificada.' })) }));

let dir: string;
const previo = { state: process.env.PCBQA_STATE_DIR, url: process.env.PCBQA_AGENTE_URL };

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-sondas-'));
  process.env.PCBQA_STATE_DIR = dir;
  delete process.env.PCBQA_AGENTE_URL;
});
afterEach(async () => {
  for (const [k, v] of [['PCBQA_STATE_DIR', previo.state], ['PCBQA_AGENTE_URL', previo.url]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await rm(dir, { recursive: true, force: true });
});

async function dejarCorrida(isSampleData: boolean) {
  const run = { ...(await corridaDeEjemplo()), runId: 'r1', isSampleData };
  await mkdir(path.join(dir, 'pcbqa', 'runs', 'r1'), { recursive: true });
  await writeFile(path.join(dir, 'pcbqa', 'runs', 'r1', 'drc.json'), '{"violations":[]}');
  await writeFile(path.join(dir, 'pcbqa', 'runs', 'r1', 'run.json'), JSON.stringify(run));
}

describe('sondas del carril Panel', () => {
  it('sin datos reales ninguna dice conectado', async () => {
    for (const s of [panel, contexto, aprendizaje]) expect((await s()).tipo).toBe('ejemplo');
    expect((await agente()).tipo).toBe('sin_conectar');
    expect((await agente()).detalle).toContain('respuesta no verificada');
  });

  it('una corrida de ejemplo en disco no cuenta como real', async () => {
    await dejarCorrida(true);
    expect((await panel()).tipo).toBe('ejemplo');
  });

  it('una corrida real en disco conecta el panel y el contexto, pero no el agente', async () => {
    await dejarCorrida(false);
    expect((await panel()).tipo).toBe('conectado');
    expect((await contexto()).tipo).toBe('conectado');
    expect((await contexto()).detalle).toContain('r1');
    expect((await agente()).tipo).toBe('sin_conectar');
  });

  it('una respuesta nueva real conecta; una muestra y un registro histórico sin etiqueta no cuentan como reales', async () => {
    const auditoria = path.join(dir, 'asistentes-pcb'); await mkdir(auditoria);
    await writeFile(path.join(auditoria, '11111111-1111-4111-8111-111111111111.json'), JSON.stringify({ registro: { modelo: 'gpt-6.1-sol' } }));
    expect((await agente()).tipo).toBe('ejemplo');
    await writeFile(path.join(auditoria, '22222222-2222-4222-8222-222222222222.json'), JSON.stringify({ isSampleData: true, registro: { modelo: 'gpt-6.1-sol' } }));
    expect((await agente()).tipo).toBe('ejemplo');
    await writeFile(path.join(auditoria, '33333333-3333-4333-8333-333333333333.json'), JSON.stringify({ isSampleData: false, registro: { modelo: 'gpt-6.1-sol' } }));
    expect((await agente()).tipo).toBe('conectado');
    expect((await agente()).ruta).toBe('/pcbqa/agentes');
  });

  it('un paquete y una decisión con modelo falso no conectan agente ni aprendizaje', async () => {
    const run = { ...(await corridaDeEjemplo()), isSampleData: false };
    const p = armarPaquete(run, run.findings[0], { tipoPlaca: 'otra', fabricante: '', notas: '' });
    if (!p.ok) throw new Error(p.motivo);
    const v = validarRespuesta(p.paquete, await modeloFalso.responder(p.paquete));
    if (v.estado !== 'aceptada') throw new Error(v.motivos.join());
    await guardarDecision({ paquete: p.paquete, respuesta: v.respuesta, decision: 'rechazada', motivo: 'Prueba local' });
    expect((await agente()).tipo).toBe('sin_conectar');
    expect((await aprendizaje()).tipo).toBe('ejemplo');
  });
});

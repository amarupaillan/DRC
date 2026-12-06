/**
 * Hueco 5 · la ficha de producto (entrevista de Contexto) llega al agente solo por el paquete.
 * Rescate de #11 y #15: la función ya estaba en main; esto fija el tramo ficha → agente con tests.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PcbQaRun } from '@/contracts/pcbqa';
import { armarContextoChat } from './chat';
import { FICHA_VERSION, FichaGuardada, paraAgente, recorrer, type Respuestas } from './entrevista';
import { armarPaquete, validarPaquete, type DatosPersona } from './paquete';
import { corridaDeEjemplo } from '../panel/prueba-datos';

const persona: DatosPersona = { tipoPlaca: 'placa_base', fabricante: '', notas: '' };

function ficha(respuestas: Respuestas): FichaGuardada {
  const e = recorrer(respuestas);
  if (!e.completa) throw new Error(`Entrevista incompleta en «${e.siguiente.id}».`);
  return FichaGuardada.parse({ version: FICHA_VERSION, id: '20261206T120000Z-abcd1234', guardadoEn: '2026-12-06T12:00:00.000Z', modo: e.modo, respuestas, campos: e.campos, abiertas: e.abiertas });
}

const idea = ficha({
  modo: { opcionId: 'idea' },
  descripcion: { texto: 'Un sensor de temperatura con batería que avisa por Wi-Fi' },
  forma: { opcionId: 'caja' },
  medidas: { opcionId: 'mm', medidas: { largo_mm: 60, ancho_mm: 40 } },
  energia: { opcionId: 'bateria' },
  conectividad: { opcionId: 'wifi' },
  unidades: { opcionId: 'no_se' },
});

describe('hueco 5 · la ficha de producto viaja en el paquete del agente', () => {
  it('sin ficha el paquete no lleva el campo; con ficha lo lleva y pasa la validación estricta', async () => {
    const run = await corridaDeEjemplo();
    const sin = armarPaquete(run, run.findings[0], persona, null);
    if (!sin.ok) throw new Error(sin.motivo);
    expect('ficha' in sin.paquete).toBe(false);

    const con = armarPaquete(run, run.findings[0], persona, paraAgente(idea));
    if (!con.ok) throw new Error(con.motivo);
    expect(con.paquete.ficha?.fichaId).toBe(idea.id);
    expect(con.paquete.ficha?.modo).toBe('idea');
    expect(validarPaquete(JSON.parse(JSON.stringify(con.paquete))).ok).toBe(true);
  });

  it('lo que la persona no sabe viaja como null y queda abierto; nunca se inventa', async () => {
    const run = await corridaDeEjemplo();
    const r = armarPaquete(run, run.findings[0], persona, paraAgente(idea));
    if (!r.ok) throw new Error(r.motivo);
    const noSabe = r.paquete.ficha!.campos.filter((c) => c.origen === 'no_sabe');
    expect(noSabe.length).toBeGreaterThan(0);
    for (const c of noSabe) {
      expect(c.valor).toBeNull();
      expect(r.paquete.ficha!.abiertas).toContain(c.campo);
    }
    expect(r.paquete.ficha!.campos.find((c) => c.campo === 'producto.descripcion_del_usuario')?.valor).toBe('Un sensor de temperatura con batería que avisa por Wi-Fi');
  });

  it('la ficha no abre una puerta de atrás: ni respuestas crudas, ni campos de más, ni credenciales', async () => {
    const run = await corridaDeEjemplo();
    const r = armarPaquete(run, run.findings[0], persona, paraAgente(idea));
    if (!r.ok) throw new Error(r.motivo);
    expect(JSON.stringify(r.paquete.ficha)).not.toContain('"respuestas"');
    expect(validarPaquete({ ...r.paquete, ficha: { ...r.paquete.ficha, respuestas: idea.respuestas } }).ok).toBe(false);

    // La entrevista no deja pasar una credencial; si una ficha llegara alterada, el paquete tampoco.
    const token = 'usa token=ghp_0123456789abcdefghijABCD';
    const e = recorrer({ modo: { opcionId: 'idea' }, descripcion: { texto: token } });
    expect(e.completa === false && e.siguiente.id).toBe('descripcion');
    const alterada = paraAgente(idea);
    alterada.campos = alterada.campos.map((c) => c.campo === 'producto.descripcion_del_usuario' ? { ...c, valor: token } : c);
    expect(armarPaquete(run, run.findings[0], persona, alterada).ok).toBe(false);
  });
});

describe('hueco 5 · la ficha de producto llega al contexto del chat', () => {
  const placa = readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'), 'utf8');
  const run = PcbQaRun.parse(JSON.parse(readFileSync(path.join(process.cwd(), 'pcbqa/examples/run-a-findings.json'), 'utf8')));

  it('sin ficha dice null; con ficha lleva sus campos y las preguntas abiertas', () => {
    expect(armarContextoChat(run, placa, null, { adjuntos: [], seleccionado: null }).fichaProducto).toBeNull();
    const ctx = armarContextoChat(run, placa, null, { adjuntos: [], seleccionado: null }, idea);
    expect(ctx.fichaProducto?.id).toBe(idea.id);
    expect(ctx.fichaProducto?.modo).toBe('idea');
    expect(ctx.fichaProducto?.campos).toEqual(idea.campos);
    expect(ctx.fichaProducto?.preguntasAbiertas).toEqual(idea.abiertas);
  });
});

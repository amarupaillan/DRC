import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PCBQA_RUN_FILES, PcbQaRun } from '@/contracts/pcbqa';
import { POST as editar } from '@/app/api/pcbqa/edicion/route';
import { armarContextoChat, validarAcciones } from '@/huecos/contexto/chat';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { construirInventario } from '../../../plataforma/src/kicad/inventario';
import { aplicarCambio, aplicarCambioHuella, Cambio, CambioHuella, EdicionImposible } from './cambios';

const placa = readFileSync(path.join(process.cwd(), 'pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb'), 'utf8');
const SIG_B = '33333333-3333-4333-8333-333333333333';
const segmentos = (t: string) => bloquesPlaca(t).hijos.filter((b) => b.cabeza === 'segment').map((b) => b.texto);

describe('aplicarCambio', () => {
  it('mover_pista desplaza solo esa pista y deja el resto igual', () => {
    const r = aplicarCambio(placa, { tipo: 'mover_pista', uuid: SIG_B, dxMm: 0, dyMm: 0.65 });
    const [a, b] = segmentos(r.texto);
    expect(a).toBe(segmentos(placa)[0]);
    expect(b).toContain('(start 105 61)');
    expect(b).toContain('(end 125 61)');
    expect(r.descripcion).toContain('SIG_B');
    expect(r.texto.replace(b, '')).toBe(placa.replace(segmentos(placa)[1], ''));
  });
  it('ancho_pista cambia solo el ancho', () => {
    const r = aplicarCambio(placa, { tipo: 'ancho_pista', uuid: SIG_B, anchoMm: 0.15 });
    expect(segmentos(r.texto)[1]).toContain('(width 0.15)');
    expect(segmentos(r.texto)[0]).toContain('(width 0.25)');
  });
  it('una pista o huella que no existe es un error literal', () => {
    expect(() => aplicarCambio(placa, { tipo: 'mover_pista', uuid: '00000000-0000-4000-8000-000000000000', dxMm: 1, dyMm: 0 })).toThrow(EdicionImposible);
    expect(() => aplicarCambio(placa, { tipo: 'mover_huella', referencia: 'U99', dxMm: 1, dyMm: 0 })).toThrow(/U99/);
  });
  it('el esquema rechaza valores fuera de rango', () => {
    expect(Cambio.safeParse({ tipo: 'mover_pista', uuid: SIG_B, dxMm: 500, dyMm: 0 }).success).toBe(false);
    expect(Cambio.safeParse({ tipo: 'relajar_regla' }).success).toBe(false);
  });
});

describe('editar huella desde el inventario', () => {
  const ejemplo = `(kicad_pcb (version 20240108)
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
    (net 1 "3V3")
    (footprint "Test:Componente" (at 10 12 90) (layer "F.Cu")
      (uuid "aaaaaaaa-bbbb-4444-8888-cccccccccccc")
      (property "Reference" "R1" (at 0 2 90) (layer "F.SilkS"))
      (property "Value" "10k" (at 0 3 90) (layer "F.Fab"))
      (pad "1" smd rect (at 2 0 90) (size 2 1) (layers "F.Cu") (net 1 "3V3")))
    (module "Test:Legacy" (at 25 30)
      (layer "B.Cu") (fp_text reference R1 (at 0 0) (layer "B.SilkS"))
      (fp_text value "10k" (at 1 0) (layer "B.Fab"))))`;
  const [moderna, legada] = construirInventario(ejemplo).componentes;

  it('mueve el ID solicitado aunque dos huellas tengan la misma referencia', () => {
    const r = aplicarCambioHuella(ejemplo, { tipo: 'editar_huella', componenteId: legada.id, operacion: { tipo: 'mover', dxMm: 1, dyMm: -2 } });
    expect(r.vistaPrevia.antes).toEqual({ x: 25, y: 30, giro: 0, valor: '10k' });
    expect(r.vistaPrevia.despues).toEqual({ x: 26, y: 28, giro: 0, valor: '10k' });
    expect(construirInventario(r.texto).componentes[0]).toEqual(moderna);
    expect(construirInventario(r.texto).componentes[1].id).toBe(legada.id);
  });

  it('gira el cuerpo y los ángulos de pads y textos conservando sus offsets', () => {
    const r = aplicarCambioHuella(ejemplo, { tipo: 'editar_huella', componenteId: moderna.id, operacion: { tipo: 'girar', grados: 90 } });
    expect(r.vistaPrevia.despues).toEqual({ x: 10, y: 12, giro: 180, valor: '10k' });
    expect(r.vistaPrevia.redes).toEqual(['3V3']);
    expect(r.texto).toContain('(at 2 0 180)');
    expect(r.texto).toContain('(at 0 2 180)');
    expect(construirInventario(r.texto).componentes[0].pads[0]).toMatchObject({ x: 8, y: 12 });
  });

  it('escapa el valor y solicita revisar paridad sin alterar el resto de la placa', () => {
    const r = aplicarCambioHuella(ejemplo, { tipo: 'editar_huella', componenteId: moderna.id, operacion: { tipo: 'valor', valor: '47k "1%"' } });
    const cortar = (t: string) => bloquesPlaca(t).hijos.filter((h) => h.cabeza !== 'footprint').map((h) => h.texto);
    expect(cortar(r.texto)).toEqual(cortar(ejemplo));
    expect(r.vistaPrevia.despues?.valor).toBe('47k "1%"');
    expect(r.vistaPrevia.paridadPendiente).toBe(true);
  });

  it('rechaza edición sin efecto, huellas bloqueadas e identificadores ajenos', () => {
    const sinCambio = { tipo: 'editar_huella', componenteId: moderna.id, operacion: { tipo: 'mover', dxMm: 0, dyMm: 0 } } as const;
    expect(() => aplicarCambioHuella(ejemplo, sinCambio)).toThrow(/no cambia la huella/);
    expect(() => aplicarCambioHuella(ejemplo.replace('(at 10 12 90)', '(at 10 12 90) (locked yes)'), sinCambio)).toThrow(/bloqueada/);
    expect(() => aplicarCambioHuella(ejemplo, { ...sinCambio, componenteId: 'otro' })).toThrow(/no existe/);
    expect(CambioHuella.safeParse({ ...sinCambio, operacion: { tipo: 'valor', valor: 'línea\nnueva' } }).success).toBe(false);
    expect(Cambio.safeParse(sinCambio).success).toBe(false);
  });

  it('quita el bloqueo solo por pedido explícito, sin mover la pieza, y luego permite moverla', () => {
    const bloqueada = ejemplo.replace('(at 10 12 90)', '(at 10 12 90) (locked yes)');
    const desbloquear = { tipo: 'editar_huella', componenteId: moderna.id, operacion: { tipo: 'desbloquear' } } as const;
    const r = aplicarCambioHuella(bloqueada, desbloquear);
    expect(r.texto).not.toContain('(locked yes)');
    expect(r.vistaPrevia.despues).toEqual(r.vistaPrevia.antes);
    expect(r.descripcion).toMatch(/decisión de la persona/);
    expect(() => aplicarCambioHuella(ejemplo, desbloquear)).toThrow(/no está bloqueada/);
    const movida = aplicarCambioHuella(r.texto, { tipo: 'editar_huella', componenteId: moderna.id, operacion: { tipo: 'mover', dxMm: 1, dyMm: 0 } });
    expect(movida.vistaPrevia.despues?.x).toBe(11);
    // Los cambios del catálogo del agente (Cambio) no incluyen desbloquear.
    expect(Cambio.safeParse({ tipo: 'desbloquear' }).success).toBe(false);
  });

  it('previsualiza sin persistir y bloquea solicitudes que no coinciden con la base o la vista previa', async () => {
    const state = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-editor-test-'));
    vi.stubEnv('PCBQA_STATE_DIR', state);
    try {
      const boardHash = createHash('sha256').update(ejemplo).digest('hex');
      const doc = JSON.parse(readFileSync(path.join(process.cwd(), 'pcbqa/examples/run-a-findings.json'), 'utf8'));
      const baseRunId = 'run-20261206110000-aabbcc';
      const dir = path.join(state, 'pcbqa', 'runs', baseRunId);
      await mkdir(dir, { recursive: true });
      const board = path.join(dir, PCBQA_RUN_FILES.board);
      await writeFile(board, ejemplo);
      await writeFile(path.join(dir, 'run.json'), JSON.stringify({ ...doc, runId: baseRunId, boardHash, isSampleData: false }));
      const envio = { baseRunId, boardHash, cambio: { tipo: 'editar_huella', componenteId: moderna.id, operacion: { tipo: 'valor', valor: '4k7' } } };
      const solicitar = (solicitud: object) => editar(new Request('http://localhost/api/pcbqa/edicion', {
        method: 'POST',
        body: JSON.stringify({ ...envio, ...solicitud }),
      }));
      const previa = await solicitar({ modo: 'previsualizar' });
      expect(previa.status).toBe(200);
      expect((await previa.json()).vistaPrevia.despues.valor).toBe('4k7');
      expect((await solicitar({ modo: 'previsualizar', boardHash: '0'.repeat(64) })).status).toBe(409);
      expect((await solicitar({ modo: 'aplicar' })).status).toBe(400);
      expect((await solicitar({ modo: 'aplicar', previewHash: '0'.repeat(64) })).status).toBe(409);
      expect(await readdir(path.dirname(dir))).toEqual([baseRunId]);
      expect(await readFile(board, 'utf8')).toBe(ejemplo);
    } finally {
      vi.unstubAllEnvs();
      await rm(state, { recursive: true, force: true });
    }
  });
});

describe('validarAcciones del agente', () => {
  const run = PcbQaRun.parse({ ...JSON.parse(readFileSync(path.join(process.cwd(), 'pcbqa/examples/run-a-findings.json'), 'utf8')), isSampleData: false });
  // El hallazgo de ejemplo nombra pistas por uuid; se usan las de la placa A para el paquete.
  const ctx = { ...armarContextoChat(run, placa, null, { adjuntos: [], seleccionado: null }), pistasImplicadas: [{ uuid: SIG_B, tipo: 'segment', inicio: null, fin: null, anchoMm: 0.25, capa: 'F.Cu' }] };
  it('deja pasar lo que está en el paquete y descarta lo inventado o fuera del catálogo', () => {
    const r = validarAcciones([
      { tipo: 'mover_pista', uuid: SIG_B, dxMm: 0, dyMm: 0.15, motivo: 'resuelve violations/0' },
      { tipo: 'mover_pista', uuid: '99999999-9999-4999-8999-999999999999', dxMm: 0, dyMm: 1, motivo: 'inventada' },
      { tipo: 'excluir_regla', motivo: 'no' },
    ], placa, ctx);
    expect(r.acciones).toHaveLength(1);
    expect(r.acciones[0].cambio).toMatchObject({ tipo: 'mover_pista', uuid: SIG_B });
    expect(r.descartadas).toHaveLength(2);
  });
  it('rechaza el uuid de algo que no es una pista (por ejemplo, el contorno)', () => {
    const contorno = '11111111-1111-4111-8111-111111111111';
    const r = validarAcciones([{ tipo: 'ancho_pista', uuid: contorno, anchoMm: 0.3, motivo: 'x' }], placa, { ...ctx, pistasImplicadas: [...ctx.pistasImplicadas, { uuid: contorno, tipo: 'segment', inicio: null, fin: null, anchoMm: 0.1, capa: 'Edge.Cuts' }] });
    expect(r.acciones).toHaveLength(0);
    expect(r.descartadas[0]).toMatch(/no es una pista/);
  });
  it('rechaza una pista real que no está en el paquete', () => {
    const r = validarAcciones([{ tipo: 'mover_pista', uuid: '22222222-2222-4222-8222-222222222222', dxMm: 0, dyMm: 1, motivo: 'x' }], placa, ctx);
    expect(r.descartadas[0]).toMatch(/no está entre las pistas del contexto/);
  });
});

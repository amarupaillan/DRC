import { describe, expect, it } from 'vitest';
import { PCBQA_ROUTES } from '@/contracts/pcbqa';
import { loadExamples } from '@/server/examples';
import { cargarFuente, subirRevision, validarSubida, type CamposSubida } from './datos';

type Respuestas = Record<string, () => Response>;
const fetcherDe = (r: Respuestas) => (async (url: string) => {
  const f = r[url];
  if (!f) throw new Error('sin red');
  return f();
}) as (input: string, init?: RequestInit) => Promise<Response>;

const json = (v: unknown, status = 200) => () => new Response(JSON.stringify(v), { status });

describe('panel · fuente de corridas', () => {
  it('usa el servidor cuando responde y cumple el contrato', async () => {
    const ex = await loadExamples();
    const real = { ...ex.runs[0], isSampleData: false };
    const f = await cargarFuente(fetcherDe({ [PCBQA_ROUTES.runs]: json([real]) }));
    expect(f.origen).toBe('servidor');
    expect(f.motivo).toBeNull();
    expect(f.runs).toHaveLength(1);
  });

  it('cae a los ejemplos y dice por qué cuando la ruta no existe', async () => {
    const ex = await loadExamples();
    const f = await cargarFuente(fetcherDe({ [PCBQA_ROUTES.runs]: json({}, 404), [PCBQA_ROUTES.examples]: json(ex) }));
    expect(f.origen).toBe('ejemplo');
    expect(f.motivo).toBe(`GET ${PCBQA_ROUTES.runs} respondió 404`);
    expect(f.runs.every((r) => r.isSampleData)).toBe(true);
  });

  it('cae a los ejemplos si el servidor devuelve algo fuera de contrato', async () => {
    const ex = await loadExamples();
    const f = await cargarFuente(fetcherDe({ [PCBQA_ROUTES.runs]: json([{ runId: 'x' }]), [PCBQA_ROUTES.examples]: json(ex) }));
    expect(f.origen).toBe('ejemplo');
    expect(f.motivo).toContain('no cumplen pcbqa.v1');
  });

  it('falla con los dos motivos si tampoco hay ejemplos', async () => {
    await expect(cargarFuente(fetcherDe({}))).rejects.toThrow(/no respondió.*Tampoco/);
  });
});

describe('panel · subida', () => {
  const placa = new File(['(kicad_pcb)'], 'mi placa.kicad_pcb');
  const base: CamposSubida = { board: placa, project: null, rules: null, projectId: 'demo', revisionId: 'A', revisionLabel: '' };

  it('valida antes de subir lo que el servidor rechazaría', () => {
    expect(validarSubida(base)).toEqual([]);
    expect(validarSubida({ ...base, board: null })).toHaveLength(1);
    expect(validarSubida({ ...base, board: new File(['x'], 'placa.txt') }).join()).toContain('.kicad_pcb');
    expect(validarSubida({ ...base, projectId: '../etc' })).toHaveLength(1);
    expect(validarSubida({ ...base, revisionLabel: 'x'.repeat(121) })).toHaveLength(1);
  });

  it('dice que el servidor no está conectado cuando la ruta no existe', async () => {
    const r = await subirRevision(base, fetcherDe({ [PCBQA_ROUTES.runs]: () => new Response('no', { status: 404 }) }));
    expect(r).toEqual({ ok: false, motivo: expect.stringContaining('no está conectado') });
  });

  it('reconoce el 409 «Server Action unavailable» de Next como ruta ausente, y no otro 409', async () => {
    const sinRuta = await subirRevision(base, fetcherDe({ [PCBQA_ROUTES.runs]: () => new Response('Server Action unavailable.', { status: 409 }) }));
    expect(sinRuta).toEqual({ ok: false, motivo: expect.stringContaining('no está conectado') });
    const otro = await subirRevision(base, fetcherDe({ [PCBQA_ROUTES.runs]: () => new Response('revisión duplicada', { status: 409 }) }));
    expect(otro).toEqual({ ok: false, motivo: expect.not.stringContaining('no está conectado') });
  });

  it('un 201 que no cumple el contrato no se muestra como corrida', async () => {
    const r = await subirRevision(base, fetcherDe({ [PCBQA_ROUTES.runs]: json({ runId: 'x' }, 201) }));
    expect(r.ok).toBe(false);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { comprobarConexionModeloDiseno, estadoModeloDiseno, MODELO_DISENO } from './modelo';
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function config() { vi.stubEnv('PCBQA_DISENO_URL', 'http://127.0.0.1:8318/v1'); vi.stubEnv('PCBQA_DISENO_TOKEN', 'MOCK-TOKEN-NO-REAL'); }
describe('diagnóstico del modelo configurado (HTTP simulado)', () => {
  it('distingue anuncio de una respuesta real y envía sólo el diagnóstico', async () => {
    config(); const calls: { url: string; body?: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      calls.push({ url: String(url), body: init?.body });
      return String(url).endsWith('/models') ? Response.json({ data: [{ id: MODELO_DISENO }] }) : Response.json({ status: 'completed', model: MODELO_DISENO, id: 'MOCK-RESPUESTA', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"estado":"disponible"}' }] }] });
    }));
    const estado = await estadoModeloDiseno(); expect(estado.detalle).toContain('aún no');
    const r = await comprobarConexionModeloDiseno(); expect(r.registro.modelo).toBe(MODELO_DISENO);
    const body = JSON.parse(calls.find(c => c.body)!.body!);
    expect(JSON.parse(body.input)).toEqual({ tarea: 'diagnostico_conexion', version: 'pcbqa.conexion.v1' });
    expect(body.reasoning.effort).toBe('high'); expect(body.store).toBe(false); expect(body.tools).toBeUndefined();
  });
  it('expone autenticación sin filtrar credenciales y no prueba otro modelo', async () => {
    config(); const fetcher = vi.fn(async () => Response.json({}, { status: 401 })); vi.stubGlobal('fetch', fetcher);
    const r = await estadoModeloDiseno(); expect(r.codigo).toBe('autenticacion'); expect(JSON.stringify(r)).not.toContain('MOCK-TOKEN');
    await expect(comprobarConexionModeloDiseno()).rejects.toMatchObject({ codigo: 'autenticacion', reintentable: false });
    expect(fetcher.mock.calls.length).toBe(2);
  });
  it('rechaza respuesta de modelo cambiado aunque la conexión HTTP funcione', async () => {
    config(); vi.stubGlobal('fetch', vi.fn(async url => String(url).endsWith('/models') ? Response.json({ data: [{ id: MODELO_DISENO }] }) : Response.json({ status: 'completed', model: 'otro-modelo' })));
    await expect(comprobarConexionModeloDiseno()).rejects.toMatchObject({ codigo: 'respuesta_invalida' });
  });
});

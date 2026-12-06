import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from './route';
import { conexionAsistentePCB } from '@/huecos/agente/asistente-pcb';
import { ErrorModeloDiseno } from '@/huecos/agente/diseno/modelo';
vi.mock('@/huecos/agente/asistente-pcb', () => ({ conexionAsistentePCB: vi.fn(async (probar: boolean) => ({ disponible: true, modelo: 'gpt-6.1-sol', comprobacion: probar ? 'respuesta_verificada' : 'modelo_anunciado' })) }));
const request = (method = 'GET', body?: string, origin = 'http://127.0.0.1:3002') => new Request('http://localhost:3002/api/agente/asistente-pcb/conexion', { method, headers: { Host: '127.0.0.1:3002', Origin: origin }, body });
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
describe('conexión canónica del agente, sin datos de PCB', () => {
  it('GET sólo comprueba anuncio y POST prueba una respuesta explícita', async () => {
    expect((await (await GET(request())).json()).comprobacion).toBe('modelo_anunciado');
    expect(vi.mocked(conexionAsistentePCB)).toHaveBeenCalledWith(false);
    expect((await (await POST(request('POST'))).json()).comprobacion).toBe('respuesta_verificada');
    expect(vi.mocked(conexionAsistentePCB)).toHaveBeenCalledWith(true);
  });
  it('rechaza origen y cuerpo ajenos antes de llamar al modelo', async () => {
    expect((await POST(request('POST', undefined, 'https://otro.test'))).status).toBe(403);
    expect((await POST(request('POST', '{"placa":"no se envía"}'))).status).toBe(400);
    expect(conexionAsistentePCB).not.toHaveBeenCalled();
  });
  it('conserva un timeout diagnosticable sin marcar la conexión verificada', async () => {
    vi.mocked(conexionAsistentePCB).mockRejectedValueOnce(new ErrorModeloDiseno('tiempo_agotado', 'Timeout local sin PCB.', true));
    const r = await POST(request('POST')); expect(r.status).toBe(504);
    expect(await r.json()).toMatchObject({ disponible: false, comprobacion: 'no_disponible', codigo: 'tiempo_agotado' });
  });
});

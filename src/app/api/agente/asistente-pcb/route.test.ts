import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

vi.mock('@/huecos/contexto/asistente-pcb', () => ({ contextoAsistentePCB: vi.fn(async () => ({ revision: { runId: 'run' }, propuestas: [] })) }));
vi.mock('@/huecos/agente/asistente-pcb', () => ({ consultarAsistentePCB: vi.fn(async () => ({ modelo: 'MOCK', accionId: null })) }));
vi.mock('./ensayo', () => ({ repetirEnsayoPCB: vi.fn(async () => ({ run: { result: 'tool_error' }, notChecked: ['MOCK: sin comprobar'] })) }));
vi.mock('node:fs/promises', () => ({ mkdir: vi.fn(), writeFile: vi.fn() }));
const body = { accion: 'consultar', modo: 'testear', runId: 'run-20261206000000-abcdef', boardHash: 'a'.repeat(64), objetivo: 'Comprobar conexiones' };
const request = (b: object, origin = 'http://localhost:3002') => new Request('http://localhost:3002/api/agente/asistente-pcb', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
afterEach(() => vi.unstubAllEnvs());
describe('ruta de asistentes: roles y acceso (servicios simulados)', () => {
  it('solo atiende mismo origen local y flag explícito en producción', async () => {
    expect((await POST(request(body, 'https://otro.test'))).status).toBe(403);
    vi.stubEnv('NODE_ENV', 'production');
    expect((await POST(request(body))).status).toBe(503);
    vi.stubEnv('PCBQA_LOCAL_DESIGN', '1');
    expect((await POST(request(body))).status).toBe(200);
  });
  it('testear puede ensayar sin editar y modificar no puede usar esa acción', async () => {
    const ensayo = { accion: 'ensayar', modo: 'testear', runId: body.runId, boardHash: body.boardHash };
    const r = await POST(request(ensayo)); expect(r.status).toBe(200);
    expect((await r.json()).run.result).toBe('tool_error');
    expect((await POST(request({ ...ensayo, modo: 'modificar' }))).status).toBe(400);
    expect((await POST(request({ ...body, cambio: { tipo: 'quitar_huella' }, aprobado: true }))).status).toBe(400);
  });
  it('usa Host local real aunque Next normalice request.url y nunca confía en forwarded host', async () => {
    const req = (host: string, origin: string) => new Request('http://localhost:3002/api/agente/asistente-pcb', { method: 'POST', headers: { Host: host, Origin: origin, 'X-Forwarded-Host': 'localhost:3002', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect((await POST(req('127.0.0.1:3002', 'http://127.0.0.1:3002'))).status).toBe(200);
    expect((await POST(req('127.0.0.1:3002', 'https://remoto.test'))).status).toBe(403);
    expect((await POST(req('remoto.test', 'http://remoto.test'))).status).toBe(403);
  });
});

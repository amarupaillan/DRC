import { describe, it, expect } from 'vitest';
import { POST, GET } from './route';
const req = (body: unknown, origin?: string) => new Request('http://localhost/api/agente/laboratorio', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
describe('frontera HTTP del laboratorio local', () => {
  it('rechaza peticiones desde otro origen y fuera de loopback', async () => {
    expect((await POST(req({}, 'https://externo.example'))).status).toBe(403);
    expect((await GET(new Request('http://externo.example/api/agente/laboratorio'))).status).toBe(403);
  });
  it('rechaza entradas inválidas y cuerpos grandes antes de ejecutar una herramienta', async () => {
    for (const raw of [null, [], { accion: 'shell' }, { accion: 'aplicar', id: '../../', aprobada: true }]) expect((await POST(req(raw))).status).toBe(400);
    expect((await POST(req({ texto: 'é'.repeat(9000) }))).status).toBe(413);
  });
});

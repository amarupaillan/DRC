import { describe, expect, it } from 'vitest';
import { armarPaquete } from '@/huecos/contexto/paquete';
import { corridaDeEjemplo } from '@/huecos/panel/prueba-datos';
import { POST as agente } from './route';
import { POST as decision } from './decisiones/route';

const request = (body: unknown) => new Request('http://localhost/api/agente', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

describe('entradas HTTP del agente', () => {
  it('rechaza JSON que no sea un objeto con 400', async () => {
    for (const post of [agente, decision]) {
      for (const body of [null, [], 'texto', 1]) expect((await post(request(body))).status).toBe(400);
    }
  });

  it('no trata las propiedades heredadas como modelos disponibles', async () => {
    const run = await corridaDeEjemplo();
    const p = armarPaquete(run, run.findings[0], { tipoPlaca: 'otra', fabricante: '', notas: '' });
    if (!p.ok) throw new Error(p.motivo);
    expect((await agente(request({ paquete: p.paquete, modelo: 'constructor' }))).status).toBe(400);
  });

  it('cuenta el límite del cuerpo en bytes UTF-8', async () => {
    expect((await agente(request({ relleno: 'é'.repeat(40_000) }))).status).toBe(413);
    expect((await decision(request({ relleno: 'é'.repeat(60_000) }))).status).toBe(413);
  });
});

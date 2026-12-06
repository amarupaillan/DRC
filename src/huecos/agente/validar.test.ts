import { describe, expect, it } from 'vitest';
import { armarPaquete, type PaqueteContexto } from '../contexto/paquete';
import { corridaDeEjemplo, corridaDeLaSonda } from '../panel/prueba-datos';
import { modeloFalso, modeloInfractor, modeloServicio } from './modelos';
import { validarRespuesta } from './validar';

const persona = { tipoPlaca: 'sin_especificar' as const, fabricante: '', notas: '' };

async function paquetes(): Promise<PaqueteContexto[]> {
  const out: PaqueteContexto[] = [];
  for (const run of [await corridaDeEjemplo(), await corridaDeLaSonda()]) {
    for (const f of run.findings) {
      const r = armarPaquete(run, f, persona);
      if (!r.ok) throw new Error(r.motivo);
      out.push(r.paquete);
    }
  }
  return out;
}

async function buena(p: PaqueteContexto) {
  return (await modeloFalso.responder(p)) as {
    modelo: string; cita: Record<string, string>; explicacion: string; propuesta: { texto: string; requiresHumanApproval: boolean };
  };
}

describe('hueco 6 · modelo falso', () => {
  it('es determinista y pasa la validación en cada hallazgo de ejemplo y de la sonda real', async () => {
    const ps = await paquetes();
    expect(ps.length).toBe(4);
    for (const p of ps) {
      expect(await modeloFalso.responder(p)).toEqual(await modeloFalso.responder(p));
      const v = validarRespuesta(p, await modeloFalso.responder(p));
      expect(v.motivos, p.hallazgo.findingId).toEqual([]);
      expect(v.estado).toBe('aceptada');
    }
  });

  it('el infractor queda rechazado por cada regla que rompe', async () => {
    const [p] = await paquetes();
    const v = validarRespuesta(p, await modeloInfractor.responder(p));
    expect(v.estado).toBe('rechazada');
    const todo = v.motivos.join('\n');
    for (const esperado of ['RU-22', 'mensaje exacto', 'puntero', 'cifras', 'U7', 'relajar', 'excluir', 'RU-1']) expect(todo).toContain(esperado);
  });
});

describe('hueco 6 · validación', () => {
  it('rechaza una cita que no coincide exacto', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    expect(validarRespuesta(p, { ...r, cita: { ...r.cita, message: r.cita.message.toLowerCase() } }).estado).toBe('rechazada');
    expect(validarRespuesta(p, { ...r, cita: { ...r.cita, ruleCode: 'track_width' } }).estado).toBe('rechazada');
    expect(validarRespuesta(p, { ...r, cita: { ...r.cita, jsonPointer: '/violations/1' } }).estado).toBe('rechazada');
  });

  it('rechaza cifras y coordenadas inventadas, y acepta las que están en el reporte', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    const con = (t: string) => validarRespuesta(p, { ...r, propuesta: { ...r.propuesta, texto: t } });
    expect(con('Separar las pistas hasta 0,25 mm.').estado).toBe('rechazada');
    expect(con('Mover la pista a x 113.4.').estado).toBe('rechazada');
    expect(con('Separar hasta 0,2 mm, el margen que pide la clase de red.').estado).toBe('aceptada');
    expect(con('La pista en 112.5, 64.08 está muy cerca.').estado).toBe('aceptada');
    expect(con('Revisar la capa In1.Cu y la regla RU-21.').estado).toBe('aceptada');
  });

  it('rechaza referencias y redes que no están en el reporte', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    expect(validarRespuesta(p, { ...r, explicacion: `${r.explicacion} Cerca de R12.` }).estado).toBe('rechazada');
    expect(validarRespuesta(p, { ...r, explicacion: `${r.explicacion} Afecta a [VCC_CORE].` }).estado).toBe('rechazada');
  });

  it('conserva el signo y el exponente de las cifras', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    for (const texto of ['Mover a -112.5 mm.', 'Separar hasta 0.2e3 mm.', 'Separar hasta .25 mm.']) {
      expect(validarRespuesta(p, { ...r, propuesta: { ...r.propuesta, texto } }).estado, texto).toBe('rechazada');
    }
  });

  it('una negación ajena no permite excluir una regla ni aprobar la placa', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    for (const texto of ['No muevas la pista, excluir el hallazgo.', 'No muevas la pista, excluye el hallazgo.']) {
      expect(validarRespuesta(p, { ...r, propuesta: { ...r.propuesta, texto } }).estado).toBe('rechazada');
    }
    expect(validarRespuesta(p, { ...r, explicacion: 'La placa no pasa ahora. Tras el cambio la placa pasa.' }).estado).toBe('rechazada');
  });

  it('el modelo falso funciona con la versión real del motor', async () => {
    const [p] = await paquetes();
    const real = { ...p, origen: { ...p.origen, engine: 'kicad-cli 10.0.8', isSampleData: false } };
    expect(validarRespuesta(real, await modeloFalso.responder(real)).motivos).toEqual([]);
  });

  it('rechaza propuestas de relajar, excluir, saltarse o cambiar una regla', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    for (const t of [
      'Relajar la separación mínima del netclass.',
      'Excluir este hallazgo en el DRC.',
      'Agregar una exclusión para este par.',
      'Ignorar la advertencia.',
      'Saltarse esta comprobación por ahora.',
      'Desactivar la regla de clearance.',
      'Bajar la separación mínima de la clase de red.',
      'Modificar la regla en el .kicad_dru.',
      'Waive this violation.',
    ]) {
      expect(validarRespuesta(p, { ...r, propuesta: { ...r.propuesta, texto: t } }).estado, t).toBe('rechazada');
    }
  });

  it('acepta la mención negada de una regla: «sin cambiar la regla»', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    const t = 'Separar las pistas SIG_A y SIG_B, sin cambiar la regla y sin excluir el hallazgo.';
    expect(validarRespuesta(p, { ...r, propuesta: { ...r.propuesta, texto: t } }).motivos).toEqual([]);
  });

  it('rechaza requiresHumanApproval distinto de true y una forma incompleta', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    expect(validarRespuesta(p, { ...r, propuesta: { ...r.propuesta, requiresHumanApproval: false } }).motivos.join()).toContain('RU-22');
    expect(validarRespuesta(p, { ...r, extra: 'x' }).estado).toBe('rechazada');
    expect(validarRespuesta(p, null).estado).toBe('rechazada');
    expect(validarRespuesta(p, 'texto suelto').estado).toBe('rechazada');
  });

  it('rechaza que la respuesta declare que la placa pasa', async () => {
    const [p] = await paquetes();
    const r = await buena(p);
    expect(validarRespuesta(p, { ...r, explicacion: `${r.explicacion} Con eso la placa pasa.` }).estado).toBe('rechazada');
  });
});

describe('hueco 6 · adaptador al servicio', () => {
  it('envía solo el paquete y no pone la clave en la URL', async () => {
    const [p] = await paquetes();
    let visto: { url: string; init: RequestInit } | null = null;
    const fetcher = (async (url: string, init: RequestInit) => {
      visto = { url, init };
      return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
    }) as unknown as typeof fetch;
    await modeloServicio({ url: 'http://modelo.local/responder', token: 'secreto' }, fetcher).responder(p);
    expect(visto!.url).toBe('http://modelo.local/responder');
    expect(JSON.parse(String(visto!.init.body))).toEqual(p);
    expect((visto!.init.headers as Record<string, string>).Authorization).toBe('Bearer secreto');
  });

  it('un error del servicio no se convierte en respuesta', async () => {
    const [p] = await paquetes();
    const fetcher = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
    await expect(modeloServicio({ url: 'http://x', token: null }, fetcher).responder(p)).rejects.toThrow('500');
  });
});

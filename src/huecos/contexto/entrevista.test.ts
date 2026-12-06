import { describe, expect, it } from 'vitest';
import { fichaYaml, podar, recorrer, revisarRespuesta, secuencia, type Respuestas } from './entrevista';

const idea: Respuestas = {
  modo: { opcionId: 'idea' },
  descripcion: { texto: '  Un sensor de temperatura con batería que avisa por Wi-Fi  ' },
  forma: { opcionId: 'caja' },
  medidas: { opcionId: 'mm', medidas: { largo_mm: 60, ancho_mm: 40 } },
  energia: { opcionId: 'bateria' },
  conectividad: { opcionId: 'wifi' },
  unidades: { opcionId: 'no_se' },
};

/** Todas las combinaciones elegibles de la rama, con datos extra válidos cuando la opción los pide. */
function caminos(base: Respuestas = {}): Respuestas[] {
  const e = recorrer(base);
  if (e.completa) return [base];
  const p = e.siguiente;
  if (p.tipo === 'texto') return caminos({ ...base, [p.id]: { texto: 'Una placa de prueba' } });
  return p.opciones.filter((o) => !o.bloqueada).flatMap((o) => caminos(podar({
    ...base,
    [p.id]: { opcionId: o.id, ...(o.pide === 'medidas' ? { medidas: { largo_mm: 50, ancho_mm: 30 } } : {}), ...(o.pide === 'referencias' ? { referencias: ['J1', 'U3'] } : {}) },
  })));
}

describe('hueco 5 · entrevista', () => {
  it('sin respuestas, la primera pregunta es con qué empieza', () => {
    const e = recorrer({});
    expect(e.completa).toBe(false);
    if (!e.completa) expect(e.siguiente.id).toBe('modo');
  });

  it('la rama idea llena la ficha A9 con origen y deja abierto lo que no sabe', () => {
    const e = recorrer(idea);
    expect(e.completa).toBe(true);
    if (!e.completa) return;
    const v = Object.fromEntries(e.campos.map((c) => [c.campo, c.valor]));
    expect(v['producto.descripcion_del_usuario']).toBe('Un sensor de temperatura con batería que avisa por Wi-Fi');
    expect(v['envolvente.largo_max_mm']).toBe(60);
    expect(v['energia.fuente']).toBe('bateria');
    expect(v.conectividad).toEqual(['wifi']);
    expect(e.campos.find((c) => c.campo === 'negocio.unidades')).toMatchObject({ valor: null, origen: 'no_sabe' });
    expect(e.abiertas).toContain('negocio.unidades');
    expect(e.abiertas).toContain('funciones');
  });

  it('todo camino elegible termina en una ficha completa, sin valores inventados', () => {
    const todos = caminos();
    expect(todos.length).toBeGreaterThan(50);
    for (const r of todos) {
      const e = recorrer(r);
      expect(e.completa).toBe(true);
      if (!e.completa) continue;
      for (const c of e.campos) expect(c.origen === 'no_sabe' ? c.valor === null : c.valor !== null && c.valor !== undefined).toBe(true);
    }
  });

  it('una opción bloqueada no se puede elegir y dice por qué', () => {
    const r: Respuestas = { modo: { opcionId: 'placa' }, placa: { opcionId: 'raspberry' } };
    const p = secuencia(r).find((x) => x.id === 'placa')!;
    expect(revisarRespuesta(p, r.placa)).toMatch(/autorruteo/);
    const e = recorrer(r);
    expect(e.completa === false && e.siguiente.id).toBe('placa');
  });

  it('la pregunta de meta depende del objetivo y cambiar el objetivo descarta la meta vieja', () => {
    const base: Respuestas = { modo: { opcionId: 'placa' }, placa: { opcionId: 'revision' }, objetivo: { opcionId: 'eficiente' }, meta: { opcionId: 'piezas' } };
    expect(secuencia(base).find((p) => p.id === 'meta')!.texto).toMatch(/Eficiente/);
    const cambiado = podar({ ...base, objetivo: { opcionId: 'achicar' } });
    expect(cambiado.meta).toBeUndefined();
  });

  it('pide medidas y referencias cuando la opción las necesita', () => {
    const r: Respuestas = { modo: { opcionId: 'placa' }, placa: { opcionId: 'revision' }, objetivo: { opcionId: 'achicar' }, meta: { opcionId: 'mm' } };
    const meta = secuencia(r).find((p) => p.id === 'meta')!;
    expect(revisarRespuesta(meta, r.meta)).toMatch(/largo/);
    const fijas = secuencia(r).find((p) => p.id === 'fijas')!;
    expect(revisarRespuesta(fijas, { opcionId: 'elegir' })).toMatch(/referencia/);
    expect(revisarRespuesta(fijas, { opcionId: 'elegir', referencias: ['J1'] })).toBeNull();
  });

  it('rechaza credenciales en la frase libre', () => {
    const p = secuencia({ modo: { opcionId: 'idea' } }).find((x) => x.id === 'descripcion')!;
    expect(revisarRespuesta(p, { texto: 'mi token: ghp_abcdefghijklmnopqrstuvwxyz123456' })).toMatch(/credenciales/);
  });

  it('el YAML muestra el origen de cada valor', () => {
    const e = recorrer(idea);
    if (!e.completa) throw new Error('incompleta');
    const y = fichaYaml(e.campos, e.abiertas);
    expect(y).toContain('energia:\n  fuente: "bateria"  # usuario');
    expect(y).toContain('unidades: null  # no sabe');
    expect(y).toContain('funciones: null  # etapa 2');
  });
});

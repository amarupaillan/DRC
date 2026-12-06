import { describe, expect, it } from 'vitest';
import {
  ETIQUETA_PASO, cifra, formatoDuracion, fraseResultado, leerConexion,
  pasoActual, pasosCrear, resumirMensajes, sesionDeEstaCorrida, sinRepetir, type MensajeSesion,
} from './crear-pcb-modelo';


describe('leerConexion', () => {
  it('404 (producción o ruta ausente) dice que solo funciona en local', () => {
    const c = leerConexion(404, null);
    expect(c.tipo).toBe('solo_local');
    expect(c.tipo !== 'local' && c.detalle).toContain('servidor local con KiCad');
  });
  it('403 pide abrir en localhost', () => {
    expect(leerConexion(403, { error: 'x' })).toMatchObject({ tipo: 'origen' });
  });
  it('200 con el estado del agente está conectado, aunque el agente no esté disponible', () => {
    expect(leerConexion(200, { agente: { disponible: false, detalle: 'Sin modelo' } })).toEqual({ tipo: 'local', agente: { disponible: false, detalle: 'Sin modelo' } });
  });
  it('200 sin estado del agente o con otro código no cuenta como conectado', () => {
    expect(leerConexion(200, { sesiones: [] }).tipo).toBe('error');
    expect(leerConexion(500, null)).toEqual({ tipo: 'error', detalle: 'GET /api/agente/diseno respondió 500.' });
  });
});

describe('sesionDeEstaCorrida', () => {
  const idea = 'Un GPS USB de 90 x 60 mm';
  const inicio = Date.parse('2026-12-06T13:00:00Z');
  const lista = [
    { id: 'nueva', idea, estado: 'aclarando', actualizada: '2026-12-06T13:00:05Z' },
    { id: 'vieja', idea, estado: 'artefactos', actualizada: '2026-12-06T12:00:00Z' },
  ];
  it('elige la sesión nueva con la misma idea', () => {
    expect(sesionDeEstaCorrida(lista, idea, inicio, ['vieja'])).toBe('nueva');
  });
  it('ignora las sesiones que ya existían y las de otra idea', () => {
    expect(sesionDeEstaCorrida(lista, idea, inicio, ['nueva', 'vieja'])).toBeNull();
    expect(sesionDeEstaCorrida(lista, 'Otra idea distinta', inicio, [])).toBeNull();
  });
  it('ignora una sesión de antes del inicio', () => {
    expect(sesionDeEstaCorrida([lista[1]], idea, inicio, [])).toBeNull();
  });
});

describe('cifras y tiempo', () => {
  it('sin dato dice «no medido», nunca cero', () => {
    expect(cifra(null)).toBe('no medido');
    expect(cifra(undefined)).toBe('no medido');
    expect(cifra(Number.NaN)).toBe('no medido');
    expect(cifra(0)).toBe('0');
    expect(cifra(1234)).toBe('1.234');
  });
  it('formatea la duración', () => {
    expect(formatoDuracion(7)).toBe('7 s');
    expect(formatoDuracion(65)).toBe('1 min 05 s');
  });
});

describe('pasosCrear', () => {
  const plan = { estado: 'propuesto' as const, bloqueos: [], bloques: [1, 2, 3] };
  it('antes de que exista la sesión, el prompt está en curso', () => {
    const pasos = pasosCrear({ enCurso: true, sesion: null, fases: null });
    expect(pasos).toHaveLength(8);
    expect(pasoActual(pasos)?.nombre).toBe('Prompt leído');
    expect(pasos.slice(1).every((p) => p.estado === 'pendiente')).toBe(true);
  });
  it('con plan y sin producto, la fase CAD está en curso', () => {
    const pasos = pasosCrear({ enCurso: true, sesion: { mensajes: [{ rol: 'usuario' }, { rol: 'agente' }], plan, error: null }, fases: null });
    expect(pasos[0].estado).toBe('hecho');
    expect(pasos[1].estado).toBe('hecho');
    expect(pasoActual(pasos)?.nombre).toBe('CAD');
  });
  it('lee las fases del producto y marca el primer paso sin resultado', () => {
    const pasos = pasosCrear({
      enCurso: true, sesion: { mensajes: [{ rol: 'agente' }], plan, error: null },
      fases: { construccion: { estado: 'completed', detalle: 'CAD' }, ruteo: { estado: 'completed', detalle: 'SES' }, drc: { estado: 'findings', detalle: '2' }, erc: { estado: 'not_executed', detalle: 'Pendiente' } },
    });
    expect(pasos.map((p) => p.estado)).toEqual(['hecho', 'hecho', 'hecho', 'hecho', 'hallazgos', 'en_curso', 'pendiente', 'pendiente']);
  });
  it('al terminar, lo que quedó sin resultado no se ejecutó', () => {
    const pasos = pasosCrear({
      enCurso: false, sesion: { mensajes: [{ rol: 'agente' }], plan, error: null },
      fases: { construccion: { estado: 'completed', detalle: '' }, ruteo: { estado: 'tool_error', detalle: 'Java' } },
    });
    expect(pasos.map((p) => p.estado)).toEqual(['hecho', 'hecho', 'hecho', 'error_motor', 'no_ejecutado', 'no_ejecutado', 'no_ejecutado', 'no_ejecutado']);
    expect(pasoActual(pasos)).toBeNull();
  });
  it('un plan bloqueado no construye nada', () => {
    const pasos = pasosCrear({ enCurso: false, sesion: { mensajes: [{ rol: 'agente' }], plan: { estado: 'bloqueado', bloqueos: ['Falta la medida'], bloques: [] }, error: null }, fases: null });
    expect(pasos[1]).toMatchObject({ estado: 'bloqueado', detalle: 'Bloqueado por 1 motivo. No se construye nada.' });
    expect(pasos.slice(2).every((p) => p.estado === 'no_ejecutado')).toBe(true);
  });
  it('sin respuesta del agente, lo dice', () => {
    const pasos = pasosCrear({ enCurso: false, sesion: { mensajes: [{ rol: 'usuario' }, { rol: 'sistema' }], plan, error: 'sin modelo' }, fases: null });
    expect(pasos[0].detalle).toContain('El agente no respondió');
    expect(pasos[0].estado).toBe('sin_agente');
    expect(ETIQUETA_PASO.sin_agente).toMatchObject({ tono: 'warn', texto: 'SIN AGENTE' });
  });
  it('si la petición se cortó, lo que falta queda pendiente y no «no ejecutado»', () => {
    const pasos = pasosCrear({
      enCurso: false, parcial: true, sesion: { mensajes: [{ rol: 'agente' }], plan, error: null },
      fases: { construccion: { estado: 'completed', detalle: '' } },
    });
    expect(pasos.map((p) => p.estado)).toEqual(['hecho', 'hecho', 'hecho', 'pendiente', 'pendiente', 'pendiente', 'pendiente', 'pendiente']);
  });
  it('ninguna etiqueta dice aprobada', () => {
    expect(Object.values(ETIQUETA_PASO).some((e) => /aprob/i.test(e.texto))).toBe(false);
  });
});

describe('fraseResultado', () => {
  const drc = (result: 'no_findings' | 'findings' | 'tool_error' | 'not_executed', errores = 0, total = 0) => ({ result, errores, total });
  it('nunca declara aprobada la placa', () => {
    const frases = [
      fraseResultado({ boardHash: null, pistas: null, drc: null }),
      fraseResultado({ boardHash: 'h', pistas: 10, drc: drc('findings', 2, 3) }),
      fraseResultado({ boardHash: 'h', pistas: 0, drc: null }),
      fraseResultado({ boardHash: 'h', pistas: 10, drc: drc('tool_error') }),
      fraseResultado({ boardHash: 'h', pistas: 10, drc: drc('findings', 0, 4) }),
      fraseResultado({ boardHash: 'h', pistas: 10, drc: drc('no_findings') }),
    ];
    expect(frases).toEqual([
      'No se pudo generar el CAD.',
      'KiCad informa 2 errores en el DRC.',
      'Componentes colocados. Todavía no hay pistas.',
      'PCB con pistas. DRC pendiente o incompleto.',
      'DRC terminó con 4 avisos por revisar.',
      'DRC terminó sin entradas. Falta la revisión funcional.',
    ]);
    expect(frases.some((f) => /aprob/i.test(f))).toBe(false);
  });
  it('si todo lo del reporte está excluido, no dice «sin entradas»', () => {
    expect(fraseResultado({ boardHash: 'h', pistas: 10, drc: { result: 'findings', errores: 0, total: 0, excluidos: 2 } }))
      .toBe('DRC terminó solo con 2 entradas excluidas. Falta la revisión funcional.');
  });
});

describe('resumirMensajes', () => {
  const m = (i: number, texto: string, rol: MensajeSesion['rol'] = 'sistema'): MensajeSesion => ({ id: String(i), rol, texto, origen: 'motor', fecha: '' });
  it('junta las repeticiones seguidas', () => {
    const r = resumirMensajes([m(1, 'idea', 'usuario'), m(2, 'drc'), m(3, 'drc'), m(4, 'erc')]);
    expect(r.items.map((x) => [x.mensaje.texto, x.repeticiones])).toEqual([['idea', 1], ['drc', 2], ['erc', 1]]);
    expect(r.omitidos).toBe(0);
  });
  it('deja el prompt y los últimos, y cuenta los omitidos', () => {
    const r = resumirMensajes([m(0, 'idea', 'usuario'), ...Array.from({ length: 12 }, (_, i) => m(i + 1, `paso ${i + 1}`))], 5);
    expect(r.items.map((x) => x.mensaje.texto)).toEqual(['idea', 'paso 9', 'paso 10', 'paso 11', 'paso 12']);
    expect(r.omitidos).toBe(8);
  });
  it('une listas sin repetir', () => {
    expect(sinRepetir(['a', 'b'], undefined, ['b ', '', 'c'])).toEqual(['a', 'b', 'c']);
  });
});

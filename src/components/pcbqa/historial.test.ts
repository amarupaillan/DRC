import { describe, expect, it } from 'vitest';
import { atajo, depurar, deshacer, destinoDeshacer, destinoRehacer, HISTORIAL_VACIO, MAX_PASOS, registrar, rehacer, type Paso } from './historial';

const c = (id: string): Paso => ({ tipo: 'corrida', id });
const tecla = (key: string, m: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
  ({ key, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...m });

describe('historial de revisiones', () => {
  it('deshace y rehace una cadena de ediciones en orden', () => {
    let h = registrar(HISTORIAL_VACIO, c('A'), c('B'));
    h = registrar(h, c('B'), c('C'));
    const u1 = deshacer(h, c('C'), null)!;
    expect(u1.destino).toEqual(c('B'));
    const u2 = deshacer(u1.historial, c('B'), null)!;
    expect(u2.destino).toEqual(c('A'));
    expect(destinoDeshacer(u2.historial, c('A'), null)).toBeNull();
    const r1 = rehacer(u2.historial, c('A'))!;
    expect(r1.destino).toEqual(c('B'));
    const r2 = rehacer(r1.historial, c('B'))!;
    expect(r2.destino).toEqual(c('C'));
    expect(destinoRehacer(r2.historial, c('C'))).toBeNull();
  });

  it('una edición nueva después de deshacer descarta lo que se podía rehacer', () => {
    const h = registrar(HISTORIAL_VACIO, c('A'), c('B'));
    const u = deshacer(h, c('B'), null)!;
    const otra = registrar(u.historial, c('A'), c('D'));
    expect(destinoRehacer(otra, c('D'))).toBeNull();
    expect(destinoDeshacer(otra, c('D'), null)).toEqual(c('A'));
  });

  it('sin historial de la sesión, deshacer vuelve a la revisión padre y rehacer regresa', () => {
    const u = deshacer(HISTORIAL_VACIO, c('B'), c('A'))!;
    expect(u.destino).toEqual(c('A'));
    expect(rehacer(u.historial, c('A'))!.destino).toEqual(c('B'));
  });

  it('el historial de la sesión manda sobre la revisión padre', () => {
    const h = registrar(HISTORIAL_VACIO, c('X'), c('B'));
    expect(destinoDeshacer(h, c('B'), c('A'))).toEqual(c('X'));
  });

  it('no registra un cambio que no mueve la vista y limita el tamaño', () => {
    expect(registrar(HISTORIAL_VACIO, c('A'), c('A'))).toBe(HISTORIAL_VACIO);
    expect(registrar(HISTORIAL_VACIO, null, c('A'))).toBe(HISTORIAL_VACIO);
    let h = HISTORIAL_VACIO;
    for (let i = 0; i < MAX_PASOS + 10; i++) h = registrar(h, c(String(i)), c(String(i + 1)));
    expect(h.atras).toHaveLength(MAX_PASOS);
    expect(h.atras[0]).toEqual(c('10'));
  });

  it('distingue la Pi 4 de las corridas y quita pasos que ya no existen', () => {
    const h = registrar(registrar(HISTORIAL_VACIO, { tipo: 'pi4', id: '' }, { tipo: 'pi4', id: 'abc' }), c('A'), c('B'));
    const d = depurar(h, (p) => p.tipo === 'pi4');
    expect(d.atras).toEqual([{ tipo: 'pi4', id: '' }]);
    expect(depurar(d, () => true)).toBe(d);
  });

  it('atajos de teclado: Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z y Ctrl+Y; nunca dentro de un campo', () => {
    expect(atajo(tecla('z', { metaKey: true }), false)).toBe('deshacer');
    expect(atajo(tecla('z', { ctrlKey: true }), false)).toBe('deshacer');
    expect(atajo(tecla('Z', { metaKey: true, shiftKey: true }), false)).toBe('rehacer');
    expect(atajo(tecla('y', { ctrlKey: true }), false)).toBe('rehacer');
    expect(atajo(tecla('y', { metaKey: true }), false)).toBeNull();
    expect(atajo(tecla('z', { metaKey: true }), true)).toBeNull();
    expect(atajo(tecla('z'), false)).toBeNull();
    expect(atajo(tecla('z', { ctrlKey: true, altKey: true }), false)).toBeNull();
  });
});

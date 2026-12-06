import { createHash } from 'node:crypto';
import {
  construirInventario,
  VERSION_INVENTARIO,
} from '../../../plataforma/src/kicad/inventario';

type Inventario = ReturnType<typeof construirInventario>;

const MAX_INVENTARIOS = 4;
const cache = new Map<string, Inventario>();

export function inventariarCopia(placa: Buffer, hashEsperado?: string): Inventario | null {
  const hash = createHash('sha256').update(placa).digest('hex');
  if (hashEsperado !== undefined && hash !== hashEsperado) return null;

  const clave = `${VERSION_INVENTARIO}:${hash}`;
  const previo = cache.get(clave);
  if (previo) {
    cache.delete(clave);
    cache.set(clave, previo);
    return previo;
  }

  const inventario = construirInventario(placa.toString('utf8'));
  cache.set(clave, inventario);
  if (cache.size > MAX_INVENTARIOS) {
    const masAntiguo = cache.keys().next().value;
    if (masAntiguo !== undefined) cache.delete(masAntiguo);
  }
  return inventario;
}

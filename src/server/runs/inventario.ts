import { createHash } from 'node:crypto';
import { clasificarHuellas, type FichasHuellas } from '../../../plataforma/src/diseno/clasificar-huellas';
import {
  construirInventario,
  VERSION_INVENTARIO,
} from '../../../plataforma/src/kicad/inventario';
import { fuentesDeReferencia } from './fuentes-clasificacion';

type Inventario = ReturnType<typeof construirInventario> & { clasificacion: FichasHuellas };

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

  const texto = placa.toString('utf8');
  const datos = construirInventario(texto);
  const fichas = clasificarHuellas(datos, fuentesDeReferencia(texto, datos));
  const clasificacion = Object.fromEntries(Object.entries(fichas).map(([id, ficha]) => [id, {
    ...ficha, revisionEvidencia: createHash('sha256').update(ficha.revisionEvidencia).digest('hex'),
  }]));
  const inventario = { ...datos, clasificacion };
  cache.set(clave, inventario);
  if (cache.size > MAX_INVENTARIOS) {
    const masAntiguo = cache.keys().next().value;
    if (masAntiguo !== undefined) cache.delete(masAntiguo);
  }
  return inventario;
}

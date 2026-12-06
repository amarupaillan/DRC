import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { construirInventario } from '../../plataforma/src/kicad/inventario';
import { aplicarCambio, describirCambio, type Cambio } from '@/huecos/edicion/cambios';
import { referenciaKiCad } from '@/server/kicad/referencias';
import { stateDir } from '@/server/state';

/** Revisión de demo de la Pi 4: el sha256 del archivo que se guardó. */
export const REVISION_PI4 = /^[a-f0-9]{64}$/;

const referencia = () => {
  const r = referenciaKiCad('pi4');
  if (!r) throw new Error('La referencia Pi 4 no está registrada.');
  return r;
};

/** Envolvente de la placa en mm: [x0, y0, x1, y1]. El boardview 1.4 no trae Edge.Cuts. */
export function limitesPi4(): [number, number, number, number] {
  const c = referencia().contornoVisual;
  if (!c) throw new Error('La referencia Pi 4 no declara su envolvente.');
  const xs = c.filter((_, i) => i % 2 === 0);
  const ys = c.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const directorio = () => path.join(stateDir(), 'demo-pi4');

/** Ruta del archivo: la referencia del repositorio o una copia de demo. Ninguna ruta del usuario llega al disco. */
export function archivoPi4(revision?: string | null): string {
  if (!revision) return path.join(process.cwd(), 'pcbqa', referencia().archivo);
  if (!REVISION_PI4.test(revision)) throw new Error('Revisión inválida.');
  return path.join(directorio(), revision, 'placa.kicad_pcb');
}

export const leerPi4 = (revision?: string | null) => readFileSync(archivoPi4(revision), 'utf8');

/** Escribe una copia nueva, nombrada por su sha256. Escritura atómica; si ya existía, queda igual. */
function guardarCopia(texto: string): string {
  const revision = createHash('sha256').update(texto).digest('hex');
  const destino = archivoPi4(revision);
  mkdirSync(path.dirname(destino), { recursive: true });
  const temporal = path.join(path.dirname(destino), `${randomUUID()}.tmp`);
  try {
    writeFileSync(temporal, texto, { flag: 'wx' });
    renameSync(temporal, destino);
  } finally {
    rmSync(temporal, { force: true });
  }
  return revision;
}

/**
 * Aplica un cambio del catálogo de Manos (hueco 4) sobre la revisión `base` de la Pi 4 (o el original)
 * y guarda el resultado como revisión nueva. Lo usa el chat cuando una persona aprueba una propuesta.
 * El DRC no se ejecuta: el boardview 1.4 no trae Edge.Cuts y KiCad no puede juzgarlo como placa completa.
 */
export function editarPi4(base: string | null, cambio: Cambio) {
  const original = leerPi4(base);
  const r = aplicarCambio(original, cambio);
  if (r.texto === original) throw new Error('El cambio no modifica la placa: la copia sería idéntica a la base.');
  return { revision: guardarCopia(r.texto), base, descripcion: r.descripcion.replace(/: lo dice el DRC\./, '.'), cambio: describirCambio(cambio), drc: 'not_executed' as const };
}

/** Paquete del chat para la Pi 4: piezas con su posición en la revisión pedida, armado por el servidor. */
export function contextoPi4(revision: string | null) {
  const texto = leerPi4(revision);
  const { componentes } = construirInventario(texto);
  const [x0, y0, x1, y1] = limitesPi4();
  return {
    texto,
    contexto: {
      placa: 'Raspberry Pi 4 Model B · rev. 1.4 (reconstrucción pública de dpetzel, boardview KiCad)',
      revision: revision ?? 'original',
      drc: 'not_executed: el boardview no trae Edge.Cuts; ningún cambio se juzga con KiCad aquí',
      envolventeMm: { x0, y0, x1, y1 },
      catalogo: [
        'mover_huella { referencia, dxMm, dyMm } — desplazamiento relativo en mm (−50 a 50). Las pistas no siguen a la pieza.',
        'quitar_huella { referencia } — quita la pieza y el cobre que quede suelto.',
      ],
      huellas: componentes.filter((c) => c.referencia).map((c) => ({
        referencia: c.referencia as string, valor: c.valor, huella: c.huella, capa: c.capa,
        x: Number(c.x.toFixed(3)), y: Number(c.y.toFixed(3)), giro: c.giro,
        redes: [...new Set(c.pads.flatMap((p) => (p.red ? [p.red] : [])))].slice(0, 8),
      })),
      pistasImplicadas: [] as { uuid: string }[],
    },
  };
}

/**
 * Mueve una pieza de la Pi 4 en una copia nueva. El original no se toca; cada revisión parte
 * de la referencia y se nombra por su hash. El DRC no se ejecuta aquí.
 */
export function moverPiezaPi4(ref: string, x: number, y: number) {
  const original = leerPi4();
  // El boardview 1.4 usa tabulaciones para las huellas de primer nivel y sus propiedades directas.
  const bloques = original.split(/(?=\n\t\(footprint\s)/);
  const coincidencias = bloques.filter((bloque) => bloque.match(/\n\t\t\(property "Reference" "([^"]+)"/)?.[1] === ref);
  if (coincidencias.length !== 1) throw new Error('Referencia inexistente o ambigua.');
  const bloque = coincidencias[0];
  const posicion = /(\n\t\t\(at )(-?[\d.]+) (-?[\d.]+)(?=[ )])/;
  const at = bloque.match(posicion);
  if (!at) throw new Error('No se encontró la posición de la pieza.');
  const texto = bloques.map((actual) => actual === bloque
    ? actual.replace(posicion, (_todo, prefijo: string) => `${prefijo}${x} ${y}`)
    : actual).join('');
  const revision = guardarCopia(texto);
  return { revision, ref, antes: { x: Number(at[2]), y: Number(at[3]) }, despues: { x, y }, drc: 'not_executed' as const };
}

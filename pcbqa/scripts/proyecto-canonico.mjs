import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const sha256 = b => createHash('sha256').update(b).digest('hex');
const CAD = new Set(['.kicad_pcb', '.kicad_pro', '.kicad_sch', '.kicad_dru', '.kicad_sym', '.kicad_mod', '.kicad_wks', '.step', '.stp', '.wrl']);
const TABLAS = new Set(['fp-lib-table', 'sym-lib-table']);

/** Reemplaza únicamente el nombre de proyecto de instancias, conservando el resto de bytes. */
export function canonizarInstancias(texto, proyecto) {
  const pila = [], cambios = [];
  for (let i = 0; i < texto.length;) {
    const c = texto[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === ';') { while (i < texto.length && texto[i] !== '\n') i++; continue; }
    if (c === '(') { pila.push({ cabeza: null, n: 0 }); i++; continue; }
    if (c === ')') { if (!pila.length) throw Error('Esquema con paréntesis de cierre sin apertura.'); pila.pop(); i++; continue; }
    const inicio = i;
    let valor;
    if (c === '"') {
      i++; let cerrado = false, contenido = '';
      while (i < texto.length) { if (texto[i] === '\\') { if (i + 1 >= texto.length) break; const e = texto[++i]; contenido += e === 'n' ? '\n' : e; i++; } else if (texto[i] === '"') { i++; cerrado = true; break; } else contenido += texto[i++]; }
      if (!cerrado) throw Error('Esquema con cadena sin cerrar.');
      valor = contenido;
    } else { while (i < texto.length && !/[\s()]/.test(texto[i])) i++; valor = texto.slice(inicio, i); }
    const nodo = pila.at(-1);
    if (!nodo) throw Error('Texto fuera de la expresión raíz del esquema.');
    if (nodo.n === 0) nodo.cabeza = valor;
    else if (nodo.n === 1 && nodo.cabeza === 'project' && pila.at(-2)?.cabeza === 'instances' && valor === proyecto) cambios.push({ inicio, fin: i, antes: texto.slice(inicio, i), despues: '"board"' });
    nodo.n++;
  }
  if (pila.length) throw Error('Esquema con paréntesis sin cerrar.');
  let salida = texto;
  for (const c of cambios.slice().reverse()) salida = salida.slice(0, c.inicio) + c.despues + salida.slice(c.fin);
  return { texto: salida, cambios };
}

/** Copia CAD y atribución locales. No recorre enlaces ni materializa paths externos. */
export async function copiarProyectoCanonico(archivoProyecto, destino) {
  const base = path.basename(archivoProyecto, '.kicad_pro'), origen = path.dirname(path.resolve(archivoProyecto));
  const relacion = path.relative(origen, path.resolve(destino));
  if (!relacion || !relacion.startsWith('..') && !path.isAbsolute(relacion)) throw Error('La copia debe guardarse fuera del directorio fuente.');
  if (!archivoProyecto.endsWith('.kicad_pro')) throw Error('Indica el archivo .kicad_pro raíz.');
  if ((await lstat(origen)).isSymbolicLink() || !(await lstat(archivoProyecto)).isFile()) throw Error('El proyecto raíz debe ser un directorio y archivo locales sin enlaces.');
  const archivos = []; let total = 0;
  async function recorrer(rel = '') {
    for (const e of await readdir(path.join(origen, rel), { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name.startsWith('~') || e.name.endsWith('-backups')) continue;
      if (e.isSymbolicLink()) throw Error('El proyecto contiene un enlace simbólico: ' + e.name);
      const nombre = path.posix.join(rel, e.name), src = path.join(origen, nombre);
      if (e.isDirectory()) { await recorrer(nombre); continue; }
      if (!e.isFile() || !CAD.has(path.extname(e.name).toLowerCase()) && !TABLAS.has(e.name) && !/^(?:LICENSE|LICENCIA|COPYING|ATRIBUCION|NOTICE)(?:[._-]|$)/i.test(e.name)) continue;
      const stat = await lstat(src); total += stat.size;
      if (archivos.length >= 512 || total > 64 * 1024 * 1024) throw Error('El proyecto excede 512 archivos o 64 MiB.');
      const bytes = await readFile(src); if (bytes.length !== stat.size) throw Error('El archivo cambió durante la lectura.');
      archivos.push({ nombre, bytes, sha256: sha256(bytes) });
    }
  }
  await recorrer();
  for (const ext of ['pcb', 'pro', 'sch']) if (!archivos.some(f => f.nombre === `${base}.kicad_${ext}`)) throw Error(`Falta el archivo raíz ${base}.kicad_${ext}.`);
  await mkdir(destino); await mkdir(path.join(destino, 'fuente')); await mkdir(path.join(destino, 'cad'));
  const originales = [], canonicos = [], transformaciones = [], nombres = new Set();
  for (const f of archivos) {
    const esRaiz = ['pcb', 'pro', 'sch', 'dru'].some(ext => f.nombre === `${base}.kicad_${ext}`);
    const nombre = esRaiz ? 'board' + path.extname(f.nombre) : f.nombre;
    if (nombres.has(nombre)) throw Error('La normalización produciría nombres duplicados.'); nombres.add(nombre);
    let bytes = f.bytes;
    if (f.nombre.endsWith('.kicad_sch')) {
      const c = canonizarInstancias(bytes.toString('utf8'), base); bytes = Buffer.from(c.texto);
      if (c.cambios.length) transformaciones.push({ archivo: f.nombre, canonical: nombre, tipo: 'nombre_proyecto_instancias', cantidad: c.cambios.length, sha256Antes: f.sha256, sha256Despues: sha256(bytes) });
    }
    for (const [carpeta, name, contenido] of [['fuente', f.nombre, f.bytes], ['cad', nombre, bytes]]) { const dst = path.join(destino, carpeta, name); await mkdir(path.dirname(dst), { recursive: true }); await writeFile(dst, contenido, { flag: 'wx' }); }
    originales.push({ nombre: f.nombre, sha256: f.sha256, bytes: f.bytes.length });
    canonicos.push({ nombre, sha256: sha256(bytes), bytes: bytes.length });
  }
  const contenidoEsquemas = new Map();
  for (const f of canonicos.filter(f => f.nombre.endsWith('.kicad_sch'))) contenidoEsquemas.set(f.nombre, (await readFile(path.join(destino, 'cad', f.nombre))).toString());
  const jerarquia = new Map();
  for (const [nombre, texto] of contenidoEsquemas) for (const m of texto.matchAll(/\(property\s+"Sheetfile"\s+"((?:\\.|[^"\\])*)"/g)) {
    const sheet = m[1];
    const destinoHoja = path.posix.normalize(path.posix.join(path.posix.dirname(nombre), sheet));
    if (path.isAbsolute(sheet) || /^[a-zA-Z]:/.test(sheet) || sheet.split(/[\\/]/).some(p => p === '..' || p === '') || !contenidoEsquemas.has(destinoHoja)) throw Error('Una hoja jerárquica apunta fuera del proyecto o no está incluida: ' + sheet);
    jerarquia.set(nombre, [...(jerarquia.get(nombre) ?? []), destinoHoja]);
  }
  function revisarHoja(nombre, padres = new Set()) { if (padres.has(nombre)) throw Error('La jerarquía de esquemas contiene una referencia circular.'); const siguientes = new Set([...padres, nombre]); for (const hija of jerarquia.get(nombre) ?? []) revisarHoja(hija, siguientes); }
  revisarHoja('board.kicad_sch');
  const manifiesto = { version: 'pcbqa.proyecto-canonico.v1', origen, basenameOriginal: base, originales, canonicos, transformaciones, limites: ['No se materializaron bibliotecas ni modelos referenciados fuera del proyecto.', 'El cambio de nombre de proyecto no demuestra paridad; se vuelve a medir con KiCad.'] };
  await writeFile(path.join(destino, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2), { flag: 'wx' });
  return manifiesto;
}

/** ZIP sin compresión: los nombres y bytes provienen del manifiesto local verificado. */
export function proyectoZip(archivos) {
  const tabla = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c >>> 0; });
  const locales = [], centrales = []; let desplazamiento = 0;
  for (const archivo of archivos) {
    if (!archivo.nombre || path.isAbsolute(archivo.nombre) || archivo.nombre.split(/[\\/]/).some(p => !p || p === '..' || p === '.')) throw Error('Nombre de archivo ZIP inválido.');
    const nombre = Buffer.from(archivo.nombre), datos = Buffer.from(archivo.bytes); let crc = 0xffffffff;
    for (const b of datos) crc = tabla[(crc ^ b) & 255] ^ crc >>> 8;
    crc = (crc ^ 0xffffffff) >>> 0;
    const cab = Buffer.alloc(30); cab.writeUInt32LE(0x04034b50, 0); cab.writeUInt16LE(20, 4); cab.writeUInt16LE(0x800, 6); cab.writeUInt16LE(0x21, 12); cab.writeUInt32LE(crc, 14); cab.writeUInt32LE(datos.length, 18); cab.writeUInt32LE(datos.length, 22); cab.writeUInt16LE(nombre.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(0x21, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(datos.length, 20); central.writeUInt32LE(datos.length, 24); central.writeUInt16LE(nombre.length, 28); central.writeUInt32LE(desplazamiento, 42);
    locales.push(cab, nombre, datos); centrales.push(central, nombre); desplazamiento += cab.length + nombre.length + datos.length;
  }
  const centro = Buffer.concat(centrales), fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10); fin.writeUInt32LE(centro.length, 12); fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, centro, fin]);
}

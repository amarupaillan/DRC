/** Modelos de componentes de la revisión actual. El sustrato siempre sale de sus Edge.Cuts. */
import { createHash } from 'node:crypto';
import { readFile, mkdir, realpath, rename, stat, writeFile, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { atomo, esLista, escribir, hijo, leer, nombre, texto, type Lista } from '../../../plataforma/src/diseno/sexpr';
import { kicadCliStatus, kicadEnv, locateKicadCli } from '@/server/kicad/locate';
import { stateDir } from '@/server/state';
import { ejecutarFijo } from '@/huecos/agente/diseno/producto/proceso';

const sha = (s: Buffer | string) => createHash('sha256').update(s).digest('hex');
export const ARGV_MODELOS = ['pcb', 'export', 'glb', '--no-board-body', '--subst-models', '--user-origin', '0x0mm', '--output', 'modelos.glb', 'board.kicad_pcb'] as const;
const pendientes = new Map<string, Promise<Buffer>>();

async function bibliotecaLocal() {
  const candidatos = [process.env.PCBQA_KICAD_3DMODEL_DIR,
    '/Applications/KiCad/KiCad.app/Contents/SharedSupport/3dmodels',
    '/usr/share/kicad/3dmodels',
    ...['10.0', '9.0'].map(v => process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'KiCad', v, 'share', 'kicad', '3dmodels'))];
  for (const c of candidatos) if (c) { try { if ((await stat(c)).isDirectory()) return await realpath(c); } catch { /* siguiente */ } }
  throw new Error('No se encontró la biblioteca 3D local de KiCad. Configura PCBQA_KICAD_3DMODEL_DIR.');
}

/** Solo resuelve la biblioteca instalada; una ruta del CAD nunca puede leer otros archivos del servidor. */
export async function prepararModelos(placa: string, biblioteca: string) {
  const raiz = leer(placa)[0];
  if (!esLista(raiz) || nombre(raiz) !== 'kicad_pcb') throw new Error('Archivo KiCad inválido.');
  const root = await realpath(biblioteca);
  const fuentes = new Map<string, { archivo: string; bytes: number; modificado: number }>();
  let omitidos = 0;
  async function recorrer(n: Lista): Promise<void> {
    for (let i = n.length - 1; i >= 0; i--) {
      const c = n[i];
      if (!esLista(c)) continue;
      if (nombre(c) !== 'model') { await recorrer(c); continue; }
      const raw = texto(c, 1).replace(/\\/g, '/');
      const m = /^\$\{(?:KICAD(?:[6-9]|10)?_3DMODEL_DIR|KISYS3DMOD)\}\/(.+)$/.exec(raw);
      const rel = m?.[1];
      let elegido: string | null = null;
      if (rel && !rel.split('/').includes('..') && /\.(wrl|step|stp)$/i.test(rel)) {
        const opciones = /\.wrl$/i.test(rel) ? [rel.replace(/\.wrl$/i, '.step'), rel.replace(/\.wrl$/i, '.stp'), rel] : [rel];
        for (const op of opciones) try {
          const ruta = await realpath(path.join(root, op));
          if (!ruta.startsWith(root + path.sep)) continue;
          const info = await stat(ruta);
          if (!info.isFile()) continue;
          elegido = ruta;
          fuentes.set(ruta, { archivo: path.relative(root, ruta), bytes: info.size, modificado: info.mtimeMs });
          break;
        } catch { /* siguiente formato */ }
      }
      if (!elegido) { n.splice(i, 1); omitidos++; }
      else {
        c[1] = atomo(elegido, true);
        // KiCad respeta los modelos ocultos del CAD; no se muestran por fuerza.
        if (hijo(c, 'hide')) continue;
      }
    }
  }
  await recorrer(raiz);
  return { texto: escribir(raiz), fuentes: [...fuentes.values()], omitidos };
}

export async function modelosNativos(bytes: Buffer) {
  const boardHash = sha(bytes), biblioteca = await bibliotecaLocal();
  const [entrada, version, bin] = await Promise.all([prepararModelos(bytes.toString('utf8'), biblioteca), kicadCliStatus(), locateKicadCli()]);
  if (!bin || !version.available) throw new Error('KiCad CLI no está disponible para preparar los modelos.');
  if (!entrada.fuentes.length) throw new Error('Esta placa no tiene modelos disponibles en la biblioteca instalada.');
  const cacheKey = sha(JSON.stringify({ boardHash, version: version.version, biblioteca, fuentes: entrada.fuentes, receta: 1 }));
  const dir = path.join(stateDir(), 'modelos-nativos', cacheKey);
  const guardado = await readFile(path.join(dir, 'modelos.glb')).catch(() => null);
  if (guardado) return { bytes: guardado, boardHash };
  let pendiente = pendientes.get(cacheKey);
  if (!pendiente) {
    pendiente = (async () => {
      await mkdir(dir, { recursive: true });
      const trabajo = await mkdtemp(path.join(dir, 'export-'));
      await writeFile(path.join(trabajo, 'board.kicad_pcb'), entrada.texto);
      const resultado = await ejecutarFijo(bin, ARGV_MODELOS, { cwd: trabajo, env: kicadEnv() as Record<string, string>, timeoutMs: 120000, maxOutputBytes: 1024 * 1024 });
      await writeFile(path.join(trabajo, 'exportacion.json'), JSON.stringify({ boardHash, entradaExportacionHash: sha(entrada.texto), motor: version.version, argv: ARGV_MODELOS, bibliotecas: entrada.fuentes, modelosOmitidos: entrada.omitidos, ...resultado }, null, 2));
      if (resultado.exitCode !== 0 || resultado.timedOut || resultado.outputTruncated) throw new Error('KiCad no terminó de exportar los modelos. La placa se mantiene visible con las piezas estimadas.');
      const glb = await readFile(path.join(trabajo, 'modelos.glb'));
      if (glb.length > 25 * 1024 * 1024 || glb.length < 20 || glb.readUInt32LE(0) !== 0x46546c67) throw new Error('La exportación no produjo un GLB válido de hasta 25 MiB.');
      await rename(path.join(trabajo, 'modelos.glb'), path.join(dir, 'modelos.glb'));
      return glb;
    })().finally(() => pendientes.delete(cacheKey));
    pendientes.set(cacheKey, pendiente);
  }
  return { bytes: await pendiente, boardHash };
}

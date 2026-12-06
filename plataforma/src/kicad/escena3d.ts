// .kicad_pcb → escena 3D liviana: contorno, caras exteriores (cobre, máscara, serigrafía) y una caja por componente.
// Las caras se pintan como textura en el cliente; cada componente es una caja con altura estimada por
// tipo hasta que exista el GLB de su modelo. Sirve para cualquier placa KiCad 6 a 10.
import { idHuella, uuidKiCad } from './identidad-huella.ts';

type SNode = string | SNode[];
interface Pt { x: number; y: number }

function parseSexpr(src: string): SNode[] {
  const root: SNode[] = [];
  const stack: SNode[][] = [root];
  let i = 0;
  while (i < src.length) {
    const c = src.charCodeAt(i);
    if (c === 40) { const l: SNode[] = []; stack[stack.length - 1].push(l); stack.push(l); i++; }
    else if (c === 41) {
      if (stack.length === 1) throw new Error(`Paréntesis de cierre sin apertura (posición ${i}).`);
      stack.pop(); i++;
    } else if (c === 34) {
      let j = i + 1, seg = j, out = '';
      while (j < src.length) {
        const d = src.charCodeAt(j);
        if (d === 92) { out += src.slice(seg, j) + (src[j + 1] === 'n' ? '\n' : src[j + 1]); j += 2; seg = j; }
        else if (d === 34) break;
        else j++;
      }
      if (j >= src.length) throw new Error('Cadena sin cerrar: el archivo parece truncado.');
      stack[stack.length - 1].push(out + src.slice(seg, j));
      i = j + 1;
    } else if (c <= 32) i++;
    else {
      let j = i;
      while (j < src.length) { const d = src.charCodeAt(j); if (d <= 32 || d === 40 || d === 41) break; j++; }
      stack[stack.length - 1].push(src.slice(i, j));
      i = j;
    }
  }
  if (stack.length !== 1) throw new Error('Faltan paréntesis de cierre: el archivo parece truncado.');
  return root;
}
const isList = (n: SNode | undefined): n is SNode[] => Array.isArray(n);
const head = (n: SNode): string => (isList(n) && typeof n[0] === 'string' ? n[0] : '');
const children = (n: SNode[], name: string): SNode[][] => n.filter((c, i): c is SNode[] => i > 0 && isList(c) && c[0] === name);
const child = (n: SNode[], name: string): SNode[] | undefined => children(n, name)[0];
function num(n: SNode[] | undefined, idx: number, fallback = 0): number {
  const v = n?.[idx];
  const f = typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(f) ? f : fallback;
}
const str = (n: SNode[] | undefined, idx: number): string => { const v = n?.[idx]; return typeof v === 'string' ? v : ''; };

/** KiCad: eje Y hacia abajo, ángulo positivo = antihorario en pantalla. */
function rot(p: Pt, deg: number): Pt {
  if (!deg) return p;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: p.x * c + p.y * s, y: -p.x * s + p.y * c };
}

/** Arco por inicio, punto medio y fin → polilínea. */
function arcPts(s: Pt, m: Pt, e: Pt): Pt[] {
  const d = 2 * (s.x * (m.y - e.y) + m.x * (e.y - s.y) + e.x * (s.y - m.y));
  if (Math.abs(d) < 1e-9) return [s, e];
  const ss = s.x * s.x + s.y * s.y, mm = m.x * m.x + m.y * m.y, ee = e.x * e.x + e.y * e.y;
  const cx = (ss * (m.y - e.y) + mm * (e.y - s.y) + ee * (s.y - m.y)) / d;
  const cy = (ss * (e.x - m.x) + mm * (s.x - e.x) + ee * (m.x - s.x)) / d;
  const r = Math.hypot(s.x - cx, s.y - cy);
  const TAU = Math.PI * 2;
  const norm = (a: number) => ((a % TAU) + TAU) % TAU;
  const a0 = Math.atan2(s.y - cy, s.x - cx);
  const total = norm(Math.atan2(e.y - cy, e.x - cx) - a0);
  const sweep = norm(Math.atan2(m.y - cy, m.x - cx) - a0) <= total ? total : total - TAU;
  const steps = Math.max(4, Math.ceil(Math.abs(sweep) / (Math.PI / 16)));
  return Array.from({ length: steps + 1 }, (_, i) => ({ x: cx + r * Math.cos(a0 + (sweep * i) / steps), y: cy + r * Math.sin(a0 + (sweep * i) / steps) }));
}

/** Piezas con huella que no son componentes montados. */
const NO_COMPONENTE = /MountingHole|TestPoint|Fiducial|Logo|NetTie|SolderJumper|Symbol/i;

export type Lado = 'F' | 'B';

/** Polilínea plana [x0, y0, x1, y1, …] en mm, coordenadas KiCad (y hacia abajo). */
export interface Trazo { p: number[]; w: number; relleno: boolean }
export interface Texto { t: string; x: number; y: number; a: number; h: number; w: number; alin: 'izq' | 'centro' | 'der' }
export interface PadPlano { f: 'c' | 'o' | 'r' | 'rr'; x: number; y: number; w: number; h: number; a: number; rr: number; abierto: boolean }
export interface Cara {
  /** Pistas planas [x1, y1, x2, y2, ancho, …]. */
  pistas: number[];
  zonas: number[][];
  pads: PadPlano[];
  /** Geometría de aperturas de máscara, independiente del cobre. */
  aperturas: PadPlano[];
  serigrafia: Trazo[];
  textos: Texto[];
}
export type Clase =
  | 'resistencia' | 'condensador' | 'tantalio' | 'inductor' | 'led' | 'ic'
  | 'metal' | 'plastico' | 'gris' | 'modulo';

export interface Componente {
  id: string;
  ref: string;
  huella: string;
  modelo: string;
  lado: Lado;
  origen: [number, number];
  /** Centro del cuerpo en la placa, ángulo KiCad en grados (antihorario en pantalla). */
  x: number; y: number; a: number;
  w: number; h: number;
  /** Altura sobre la cara y despegue desde ella (módulos montados sobre conectores). */
  alto: number; z0: number;
  clase: Clase;
  /** Pines pasantes visibles [x, y, …] para cabezales. */
  pines: number[];
  /** Terminales metálicos de pasivos de dos pads: [x, y, largo, ancho, …] en ejes del componente. */
  terminales: number[];
}
export interface Escena3D {
  nombre: string;
  bbox: [number, number, number, number];
  grosor: number;
  /** Contornos de Edge.Cuts: el primero es el exterior, el resto son recortes. */
  contornos: number[][];
  /** Agujeros grandes que se recortan en la geometría [x, y, diámetro, …]. */
  agujeros: number[];
  /** Taladros pintados en la textura [x, y, ancho, alto, ángulo, …]. */
  taladros: number[];
  /** Vías [x, y, diámetro, taladro, …]. */
  vias: number[];
  caras: Record<Lado, Cara>;
  componentes: Componente[];
  avisos: string[];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const xy = (n: SNode[] | undefined): Pt => ({ x: num(n, 1), y: num(n, 2) });
const AGUJERO_GEOMETRIA_MM = 2;

function trazoPrimitiva(n: SNode[], kind: string): Trazo | null {
  const w = num(child(n, 'width') ?? child(child(n, 'stroke') ?? [], 'width'), 1, 0.12);
  const filled = str(child(n, 'fill'), 1);
  const relleno = filled === 'solid' || filled === 'yes';
  const s = xy(child(n, 'start'));
  const e = xy(child(n, 'end'));
  let pts: Pt[] = [];
  let cerrado = false;
  if (kind === 'line') pts = [s, e];
  else if (kind === 'rect') { pts = [s, { x: e.x, y: s.y }, e, { x: s.x, y: e.y }]; cerrado = true; }
  else if (kind === 'arc') { const m = child(n, 'mid'); pts = m ? arcPts(s, xy(m), e) : [s, e]; }
  else if (kind === 'circle') {
    const c = xy(child(n, 'center'));
    const r = Math.hypot(e.x - c.x, e.y - c.y);
    for (let i = 0; i < 36; i++) pts.push({ x: c.x + r * Math.cos((i / 36) * Math.PI * 2), y: c.y + r * Math.sin((i / 36) * Math.PI * 2) });
    cerrado = true;
  } else if (kind === 'poly') {
    const p = child(n, 'pts');
    if (p) pts = children(p, 'xy').map(xy);
    cerrado = true;
  } else return null;
  if (pts.length < 2) return null;
  if (cerrado) pts.push(pts[0]);
  return { p: pts.flatMap((q) => [q.x, q.y]), w, relleno: relleno || (kind === 'poly' && !child(n, 'fill')) };
}

/** Une segmentos sueltos de Edge.Cuts en contornos cerrados. */
function cerrarContornos(segs: [Pt, Pt][]): number[][] {
  const key = (p: Pt) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  const porPunto = new Map<string, number[]>();
  segs.forEach(([a, b], i) => {
    for (const k of [key(a), key(b)]) porPunto.set(k, [...(porPunto.get(k) ?? []), i]);
  });
  const usado = new Set<number>();
  const loops: Pt[][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (usado.has(i)) continue;
    usado.add(i);
    const loop = [segs[i][0], segs[i][1]];
    for (;;) {
      const fin = loop[loop.length - 1];
      const sig = (porPunto.get(key(fin)) ?? []).find((j) => !usado.has(j));
      if (sig === undefined) break;
      usado.add(sig);
      const [a, b] = segs[sig];
      loop.push(key(a) === key(fin) ? b : a);
    }
    if (loop.length > 3 && key(loop[0]) === key(loop[loop.length - 1])) loops.push(loop.slice(0, -1));
  }
  const area = (l: Pt[]) => Math.abs(l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  return loops.sort((a, b) => area(b) - area(a)).map((l) => l.flatMap((p) => [r3(p.x), r3(p.y)]));
}

/** Altura y aspecto estimados por tipo. Se reemplazan por el modelo real cuando exista su GLB. */
function tipo(huella: string, modelo: string, ref: string): { clase: Clase; alto: number; z0?: number; pines?: boolean; terminales?: boolean } {
  const n = `${huella} ${modelo}`;
  const chip = (m: RegExpExecArray | null, tabla: Record<string, number>, def: number) => (m ? tabla[m[1]] ?? def : def);
  if (/Compute-Module|CM4\.step/i.test(n)) return { clase: 'modulo', alto: 1.2, z0: 1.5 };
  if (/PinHeader|171826/i.test(n)) return { clase: 'plastico', alto: 2.5, pines: true };
  if (/USB_67298|UBF-23/i.test(n)) return { clase: 'metal', alto: 15.6 };
  if (/TRJG|RJ45/i.test(n)) return { clase: 'metal', alto: 13.4 };
  if (/690-019|JTHDA|HDMI/i.test(n)) return { clase: 'metal', alto: 6.3 };
  if (/USB_Micro/i.test(n)) return { clase: 'metal', alto: 2.6 };
  if (/SDCARD|503398/i.test(n)) return { clase: 'metal', alto: 1.4 };
  if (/PCIe/i.test(n)) return { clase: 'plastico', alto: 11 };
  if (/BarrelJack|DC-001/i.test(n)) return { clase: 'plastico', alto: 11 };
  if (/BatteryHolder/i.test(n)) return { clase: 'plastico', alto: 4.2 };
  if (/FH12/i.test(n)) return { clase: 'gris', alto: 2 };
  if (/HC49/i.test(n)) return { clase: 'metal', alto: 4 };
  if (/Crystal_SMD_3215|ECS-\.327/i.test(n)) return { clase: 'metal', alto: 0.9 };
  if (/L_Bourns|Inductor/i.test(n)) return { clase: 'inductor', alto: 4.5 };
  if (/CP_EIA/i.test(n)) return { clase: 'tantalio', alto: 3.1, terminales: true };
  if (/LED_\d{4}/i.test(n)) return { clase: 'led', alto: 0.8, terminales: true };
  if (/^\S*:?R_\d{4}/i.test(huella)) return { clase: 'resistencia', alto: chip(/R_(\d{4})/.exec(n), { '0402': 0.35, '0603': 0.45, '0805': 0.5, '1206': 0.55 }, 0.5), terminales: true };
  if (/^\S*:?C_\d{4}/i.test(huella)) return { clase: 'condensador', alto: chip(/C_(\d{4})/.exec(n), { '0402': 0.5, '0603': 0.8, '0805': 1.25, '1206': 1.6 }, 1), terminales: true };
  if (/SOIC|HSOP/i.test(n)) return { clase: 'ic', alto: 1.75 };
  if (/MSOP|SOT-23|SOT-353|SC-70/i.test(n)) return { clase: 'ic', alto: 1.1 };
  if (/QFN|DFN|USON|SON|PowerDI/i.test(n)) return { clase: 'ic', alto: 0.85 };
  if (/^(J|P|CN)\d/.test(ref)) return { clase: 'plastico', alto: 5 };
  return { clase: 'ic', alto: 1 };
}

export function construirEscena(text: string, nombre: string, contornoVisual?: number[]): Escena3D {
  const idsHuellas = new Map<string, number>();
  const root = parseSexpr(text).find((n) => head(n) === 'kicad_pcb') as SNode[] | undefined;
  if (!root) throw new Error('No es un archivo .kicad_pcb: falta el bloque (kicad_pcb …).');

  const avisos: string[] = [];
  const caras: Record<Lado, Cara> = {
    F: { pistas: [], zonas: [], pads: [], aperturas: [], serigrafia: [], textos: [] },
    B: { pistas: [], zonas: [], pads: [], aperturas: [], serigrafia: [], textos: [] },
  };
  const ladoCobre = (l: string): Lado | null => (l === 'F.Cu' ? 'F' : l === 'B.Cu' ? 'B' : null);
  const ladoSerigrafia = (l: string): Lado | null => (l === 'F.SilkS' || l === 'F.Silkscreen' ? 'F' : l === 'B.SilkS' || l === 'B.Silkscreen' ? 'B' : null);
  const capas = (n: SNode[]): string[] => {
    const l = child(n, 'layers');
    if (l) return l.slice(1).filter((v): v is string => typeof v === 'string');
    const one = child(n, 'layer');
    return one ? [str(one, 1)] : [];
  };
  const tiene = (ls: string[], lado: Lado, sufijo: 'Cu' | 'Mask') =>
    ls.some((l) => l === `${lado}.${sufijo}` || l === `*.${sufijo}` || l === `F&B.${sufijo}`);

  const bordes: [Pt, Pt][] = [];
  const agujeros: number[] = [];
  const taladros: number[] = [];
  const vias: number[] = [];
  const componentes: Componente[] = [];
  const setup = child(root, 'setup') ?? [];
  const margenPlaca = num(child(setup, 'pad_to_mask_clearance'), 1);
  let grosor = num(child(child(root, 'general') ?? [], 'thickness'), 1, 1.6);

  const texto = (n: SNode[], lado: Lado, pos: Pt, absAngle: number, contenido: string) => {
    const fx = child(n, 'effects');
    if (!fx || n.includes('hide') || fx.includes('hide') || str(child(fx, 'hide') ?? [], 1) === 'yes') return;
    const font = child(fx, 'font');
    const size = child(font ?? [], 'size');
    const just = child(fx, 'justify') ?? [];
    let a = ((absAngle % 360) + 360) % 360;
    if (a > 90 && a <= 270) a -= 180;
    caras[lado].textos.push({
      t: contenido, x: r3(pos.x), y: r3(pos.y), a,
      h: num(size, 1, 1), w: num(child(font ?? [], 'thickness'), 1, 0.15),
      alin: just.includes('left') ? 'izq' : just.includes('right') ? 'der' : 'centro',
    });
  };

  for (let i = 1; i < root.length; i++) {
    const n = root[i];
    if (!isList(n)) continue;
    const tag = n[0];
    if (tag === 'setup') {
      const espesor = child(child(n, 'stackup') ?? [], 'thickness');
      if (espesor) grosor = num(espesor, 1, grosor);
    } else if (tag === 'segment' || tag === 'arc') {
      const lado = ladoCobre(str(child(n, 'layer'), 1));
      if (!lado) continue;
      const s = xy(child(n, 'start'));
      const e = xy(child(n, 'end'));
      const m = child(n, 'mid');
      const pts = tag === 'arc' && m ? arcPts(s, xy(m), e) : [s, e];
      const w = num(child(n, 'width'), 1);
      for (let k = 0; k + 1 < pts.length; k++) caras[lado].pistas.push(r3(pts[k].x), r3(pts[k].y), r3(pts[k + 1].x), r3(pts[k + 1].y), w);
    } else if (tag === 'via') {
      const at = xy(child(n, 'at'));
      vias.push(r3(at.x), r3(at.y), num(child(n, 'size'), 1), num(child(n, 'drill'), 1));
    } else if (tag === 'zone') {
      for (const fp of children(n, 'filled_polygon')) {
        const lado = ladoCobre(str(child(fp, 'layer'), 1));
        const pts = child(fp, 'pts');
        if (lado && pts) caras[lado].zonas.push(children(pts, 'xy').flatMap((q) => [r3(num(q, 1)), r3(num(q, 2))]));
      }
    } else if (typeof tag === 'string' && tag.startsWith('gr_')) {
      const capa = str(child(n, 'layer'), 1);
      if (tag === 'gr_text') {
        const lado = ladoSerigrafia(capa);
        const at = child(n, 'at');
        if (lado) for (const [k, linea] of str(n, 1).split('\n').entries()) {
          const h = num(child(child(child(n, 'effects') ?? [], 'font') ?? [], 'size'), 1, 1);
          texto(n, lado, { x: num(at, 1), y: num(at, 2) + k * h * 1.6 }, num(at, 3), linea);
        }
        continue;
      }
      if (capa === 'Edge.Cuts') {
        const t = trazoPrimitiva(n, tag.slice(3));
        if (t) for (let k = 0; k + 3 < t.p.length; k += 2) bordes.push([{ x: t.p[k], y: t.p[k + 1] }, { x: t.p[k + 2], y: t.p[k + 3] }]);
      }
      const lado = ladoSerigrafia(capa);
      const t = lado && trazoPrimitiva(n, tag.slice(3));
      if (lado && t) caras[lado].serigrafia.push(t);
    } else if (tag === 'footprint' || tag === 'module') {
      const at = child(n, 'at');
      const origen = xy(at);
      const angulo = num(at, 3);
      const lado: Lado = str(child(n, 'layer'), 1) === 'B.Cu' ? 'B' : 'F';
      const aPlaca = (p: Pt): Pt => { const r = rot(p, angulo); return { x: origen.x + r.x, y: origen.y + r.y }; };
      const huella = str(n, 1);
      const propiedadRef = children(n, 'property').find((p) => str(p, 1).toLowerCase() === 'reference');
      const legadoRef = children(n, 'fp_text').find((p) => str(p, 1) === 'reference');
      const ref = str(propiedadRef ?? legadoRef, 2);
      const uuid = uuidKiCad(str(child(n, 'uuid'), 1), str(child(n, 'tstamp'), 1));
      const id = idHuella(idsHuellas, uuid, ref || null, huella);
      const margenHuella = num(child(n, 'solder_mask_margin'), 1, margenPlaca);

      const cajas: Record<'fab' | 'crt' | 'serig' | 'pads', [number, number, number, number]> = {
        fab: [Infinity, Infinity, -Infinity, -Infinity], crt: [Infinity, Infinity, -Infinity, -Infinity],
        serig: [Infinity, Infinity, -Infinity, -Infinity], pads: [Infinity, Infinity, -Infinity, -Infinity],
      };
      const crecer = (k: keyof typeof cajas, x: number, y: number) => {
        const b = cajas[k];
        b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
      };

      const pines: number[] = [];
      const padsLocales: Pt[] = [];
      for (const c of n) {
        if (!isList(c) || typeof c[0] !== 'string') continue;
        if (c[0] === 'fp_text' || c[0] === 'property') {
          const ls = ladoSerigrafia(str(child(c, 'layer'), 1));
          const cat = child(c, 'at');
          if (ls) texto(c, ls, aPlaca(xy(cat)), num(cat, 3), str(c, 2) === '%R' ? ref : str(c, 2));
        } else if (c[0] === 'pad') {
          const pat = child(c, 'at');
          const local = xy(pat);
          const centro = aPlaca(local);
          const size = child(c, 'size');
          const w = num(size, 1), h = num(size, 2, w);
          const forma = str(c, 3);
          const ls = capas(c);
          const tipoPad = str(c, 2);
          const reach = Math.max(w, h) / 2;
          crecer('pads', local.x - reach, local.y - reach);
          crecer('pads', local.x + reach, local.y + reach);
          padsLocales.push(local);
          const margen = num(child(c, 'solder_mask_margin'), 1, margenHuella);
          const pad: Omit<PadPlano, 'abierto'> = {
            f: forma === 'circle' ? 'c' : forma === 'oval' ? 'o' : forma === 'roundrect' ? 'rr' : 'r',
            x: r3(centro.x), y: r3(centro.y), w, h, a: num(pat, 3),
            rr: num(child(c, 'roundrect_rratio'), 1, 0.25),
          };
          const aw = w + 2 * margen, ah = h + 2 * margen;
          for (const l of ['F', 'B'] as const) {
            const abierto = tiene(ls, l, 'Mask') && aw > 0 && ah > 0;
            if (tipoPad !== 'np_thru_hole' && tiene(ls, l, 'Cu') && w > 0 && h > 0) caras[l].pads.push({ ...pad, abierto });
            if (abierto) {
              const radio = Math.max(0, Math.min(w, h) * pad.rr + margen);
              caras[l].aperturas.push({ ...pad, w: aw, h: ah, rr: Math.min(0.5, radio / Math.min(aw, ah)), abierto });
            }
          }
          const drill = child(c, 'drill');
          if (drill) {
            const vals = drill.slice(1).filter((v): v is string => typeof v === 'string' && v !== 'oval').map(parseFloat).filter(Number.isFinite);
            const dw = vals[0] ?? 0, dh = vals[1] ?? dw;
            if (dw > 0) {
              if (dw === dh && dw >= AGUJERO_GEOMETRIA_MM) agujeros.push(r3(centro.x), r3(centro.y), dw);
              else taladros.push(r3(centro.x), r3(centro.y), dw, dh, num(pat, 3));
              if (tipoPad === 'thru_hole') pines.push(r3(centro.x), r3(centro.y));
            }
          }
        } else if (c[0].startsWith('fp_')) {
          const capa = str(child(c, 'layer'), 1);
          const t = trazoPrimitiva(c, c[0].slice(3));
          if (!t) continue;
          const k = /\.Fab$/.test(capa) ? 'fab' : /\.CrtYd$/.test(capa) ? 'crt' : /\.SilkS$/.test(capa) ? 'serig' : null;
          if (k) for (let j = 0; j + 1 < t.p.length; j += 2) crecer(k, t.p[j], t.p[j + 1]);
          const enPlaca: number[] = [];
          for (let j = 0; j + 1 < t.p.length; j += 2) { const q = aPlaca({ x: t.p[j], y: t.p[j + 1] }); enPlaca.push(r3(q.x), r3(q.y)); }
          if (capa === 'Edge.Cuts') for (let j = 0; j + 3 < enPlaca.length; j += 2) bordes.push([{ x: enPlaca[j], y: enPlaca[j + 1] }, { x: enPlaca[j + 2], y: enPlaca[j + 3] }]);
          const ls = ladoSerigrafia(capa);
          if (ls) caras[ls].serigrafia.push({ ...t, p: enPlaca });
        }
      }

      const modelos = children(n, 'model').map((m) => str(m, 1).split(/[\\/]/).pop() ?? '');
      if (NO_COMPONENTE.test(huella) || (child(n, 'attr') ?? []).includes('board_only')) continue;
      const modelo = modelos.join(' + ');
      const t = tipo(huella, modelo, ref);
      const valida = (b: number[]) => Number.isFinite(b[0]) && b[2] - b[0] > 0.05 && b[3] - b[1] > 0.05;
      const caja = t.clase === 'modulo' && valida(cajas.serig) ? cajas.serig
        : valida(cajas.fab) ? cajas.fab : valida(cajas.crt) ? cajas.crt : valida(cajas.pads) ? cajas.pads : null;
      if (!caja) continue;
      const centro = aPlaca({ x: (caja[0] + caja[2]) / 2, y: (caja[1] + caja[3]) / 2 });
      const w = caja[2] - caja[0], h = caja[3] - caja[1];

      const terminales: number[] = [];
      if (t.terminales && padsLocales.length === 2) {
        const largoX = w >= h;
        const largo = (largoX ? w : h) * 0.22;
        const cx = (caja[0] + caja[2]) / 2, cy = (caja[1] + caja[3]) / 2;
        for (const s of [-1, 1]) {
          const dx = largoX ? s * ((w - largo) / 2) : 0;
          const dy = largoX ? 0 : s * ((h - largo) / 2);
          const q = aPlaca({ x: cx + dx, y: cy + dy });
          terminales.push(r3(q.x), r3(q.y), r3(largoX ? largo : w), r3(largoX ? h : largo));
        }
      }
      componentes.push({
        id, ref, huella, modelo, lado, origen: [r3(origen.x), r3(origen.y)],
        x: r3(centro.x), y: r3(centro.y), a: angulo, w: r3(w), h: r3(h),
        alto: t.alto, z0: t.z0 ?? 0, clase: t.clase,
        pines: t.pines ? pines : [], terminales,
      });
    }
  }

  const contornos = cerrarContornos(bordes);
  if (!contornos.length && contornoVisual) {
    contornos.push(contornoVisual);
    avisos.push('Contorno aproximado para la vista previa.');
  }
  if (!contornos.length) throw new Error('Sin contorno cerrado en Edge.Cuts: no se puede levantar la placa en 3D.');
  const ext = contornos[0];
  const bbox: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k + 1 < ext.length; k += 2) {
    bbox[0] = Math.min(bbox[0], ext[k]); bbox[1] = Math.min(bbox[1], ext[k + 1]);
    bbox[2] = Math.max(bbox[2], ext[k]); bbox[3] = Math.max(bbox[3], ext[k + 1]);
  }
  const omitidas = children(root, 'footprint').length + children(root, 'module').length - componentes.length;
  if (omitidas > 0) avisos.push(`${omitidas} huellas no se dibujan: agujeros de montaje, puntos de prueba, fiduciales o sin geometría.`);
  return { nombre, bbox, grosor, contornos, agujeros, taladros, vias, caras, componentes, avisos };
}

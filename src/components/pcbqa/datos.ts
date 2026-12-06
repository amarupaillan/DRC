/**
 * De dónde salen las corridas del panel. Se programa contra el contrato (`PCBQA_ROUTES`):
 * si el servidor de corridas responde, se usan sus datos; si no, los ejemplos rotulados,
 * y la pantalla dice por qué.
 */
import { z } from 'zod';
import {
  PCBQA_ID_PATTERN,
  PCBQA_REVISION_LABEL_MAX,
  PCBQA_ROUTES,
  PCBQA_RUN_UPLOAD_FIELDS,
  PCBQA_UPLOAD_LIMITS,
  PcbQaComparison,
  PcbQaExamples,
  PcbQaRun,
} from '@/contracts/pcbqa';

export type Origen = 'servidor' | 'ejemplo';

export interface Fuente {
  origen: Origen;
  /** Por qué no se usó el servidor. `null` cuando el servidor respondió. */
  motivo: string | null;
  runs: PcbQaRun[];
  comparisons: PcbQaComparison[];
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const describir = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function leerJson(fetcher: Fetch, ruta: string, init?: RequestInit): Promise<{ ok: true; data: unknown } | { ok: false; motivo: string }> {
  let res: Response;
  try {
    res = await fetcher(ruta, { cache: 'no-store', signal: AbortSignal.timeout(15_000), ...init });
  } catch (e) {
    return { ok: false, motivo: `${init?.method ?? 'GET'} ${ruta} no respondió (${describir(e)})` };
  }
  if (!res.ok) return { ok: false, motivo: `${init?.method ?? 'GET'} ${ruta} respondió ${res.status}` };
  try {
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, motivo: `${init?.method ?? 'GET'} ${ruta} no devolvió JSON` };
  }
}

/** Corridas reales si el servidor las entrega y cumplen el contrato; si no, los ejemplos. */
export async function cargarFuente(fetcher: Fetch = fetch): Promise<Fuente> {
  const vivo = await leerJson(fetcher, PCBQA_ROUTES.runs);
  let motivo: string;
  if (vivo.ok) {
    const runs = z.array(PcbQaRun).safeParse(vivo.data);
    if (runs.success) return { origen: 'servidor', motivo: null, runs: runs.data, comparisons: [] };
    motivo = `GET ${PCBQA_ROUTES.runs} devolvió datos que no cumplen pcbqa.v1`;
  } else {
    motivo = vivo.motivo;
  }
  const ej = await leerJson(fetcher, PCBQA_ROUTES.examples);
  if (!ej.ok) throw new Error(`${motivo}. Tampoco se pudieron leer los ejemplos: ${ej.motivo}.`);
  const ejemplos = PcbQaExamples.safeParse(ej.data);
  if (!ejemplos.success) throw new Error(`${motivo}. Los ejemplos no cumplen pcbqa.v1.`);
  return { origen: 'ejemplo', motivo, runs: ejemplos.data.runs, comparisons: ejemplos.data.comparisons };
}

export interface CamposSubida {
  board: File | null;
  project: File | null;
  rules: File | null;
  projectId: string;
  revisionId: string;
  revisionLabel: string;
}

/** Lo que el servidor rechazaría con 400 o 413, revisado antes de subir. */
export function validarSubida(c: CamposSubida): string[] {
  const errores: string[] = [];
  const archivo = (f: File | null, campo: 'board' | 'project' | 'rules', ext: string, obligatorio: boolean) => {
    if (!f) {
      if (obligatorio) errores.push(`Falta la placa (${ext}).`);
      return;
    }
    if (!f.name.toLowerCase().endsWith(ext)) errores.push(`${f.name}: se espera un archivo ${ext}.`);
    if (f.size > PCBQA_UPLOAD_LIMITS[campo]) errores.push(`${f.name}: pesa ${f.size} bytes y el límite es ${PCBQA_UPLOAD_LIMITS[campo]}.`);
  };
  archivo(c.board, 'board', '.kicad_pcb', true);
  archivo(c.project, 'project', '.kicad_pro', false);
  archivo(c.rules, 'rules', '.kicad_dru', false);
  if (!PCBQA_ID_PATTERN.test(c.projectId)) errores.push('projectId: letras, números, punto, guion o guion bajo; empieza con letra o número; hasta 64.');
  if (!PCBQA_ID_PATTERN.test(c.revisionId)) errores.push('revisionId: mismo formato que projectId, por ejemplo A o B.');
  if (c.revisionLabel.length > PCBQA_REVISION_LABEL_MAX) errores.push(`revisionLabel: hasta ${PCBQA_REVISION_LABEL_MAX} caracteres.`);
  return errores;
}

export type ResultadoSubida = { ok: true; run: PcbQaRun } | { ok: false; motivo: string };

export async function subirRevision(c: CamposSubida, fetcher: Fetch = fetch): Promise<ResultadoSubida> {
  const form = new FormData();
  const F = PCBQA_RUN_UPLOAD_FIELDS;
  if (c.board) form.set(F.board, c.board);
  if (c.project) form.set(F.project, c.project);
  if (c.rules) form.set(F.rules, c.rules);
  form.set(F.projectId, c.projectId);
  form.set(F.revisionId, c.revisionId);
  if (c.revisionLabel) form.set(F.revisionLabel, c.revisionLabel);

  let res: Response;
  try {
    res = await fetcher(PCBQA_ROUTES.runs, { method: 'POST', body: form });
  } catch (e) {
    return { ok: false, motivo: `El servidor de corridas no respondió (${describir(e)}). No se ejecutó nada.` };
  }
  // Sin la ruta, Next responde 404, o 409 «Server Action unavailable» si el cuerpo es multipart.
  const sinRuta = res.status === 404 || res.status === 405
    || (res.status === 409 && (await res.clone().text().catch(() => '')).startsWith('Server Action'));
  if (sinRuta) {
    return { ok: false, motivo: `El servidor de corridas no está conectado: POST ${PCBQA_ROUTES.runs} respondió ${res.status}. No se ejecutó nada.` };
  }
  if (res.status === 400 || res.status === 413) {
    const texto = await res.text().catch(() => '');
    return { ok: false, motivo: `El servidor rechazó la subida (${res.status})${texto ? `: ${texto.slice(0, 300)}` : ''}. No se ejecutó nada.` };
  }
  if (res.status !== 201 && !res.ok) return { ok: false, motivo: `POST ${PCBQA_ROUTES.runs} respondió ${res.status}.` };
  const run = PcbQaRun.safeParse(await res.json().catch(() => null));
  if (!run.success) return { ok: false, motivo: `POST ${PCBQA_ROUTES.runs} respondió algo que no cumple pcbqa.v1.` };
  return { ok: true, run: run.data };
}

/**
 * Cuerpo `{ baseRunId, headRunId }`, confirmado por Motores en su tablero.
 */
export async function pedirComparacion(baseRunId: string, headRunId: string, fetcher: Fetch = fetch): Promise<{ ok: true; comparison: PcbQaComparison } | { ok: false; motivo: string }> {
  const r = await leerJson(fetcher, PCBQA_ROUTES.comparisons, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseRunId, headRunId }),
  });
  if (!r.ok) return { ok: false, motivo: `${r.motivo}. La comparación no se calculó.` };
  const c = PcbQaComparison.safeParse(r.data);
  return c.success ? { ok: true, comparison: c.data } : { ok: false, motivo: 'La comparación recibida no cumple pcbqa.v1.' };
}

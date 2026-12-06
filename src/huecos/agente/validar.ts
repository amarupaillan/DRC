/**
 * Hueco 6 · validación de cada respuesta del agente antes de mostrarla (RU-21, RU-22, RU-23).
 * Una respuesta que no cumple se muestra como rechazada, con todos sus motivos.
 */
import { z } from 'zod';
import type { PaqueteContexto } from '@/huecos/contexto/paquete';

export const RespuestaAgente = z.object({
  modelo: z.string().min(1),
  cita: z.object({ ruleCode: z.string(), message: z.string(), jsonPointer: z.string() }).strict(),
  explicacion: z.string().min(1).max(4000),
  propuesta: z.object({ texto: z.string().min(1).max(2000), requiresHumanApproval: z.literal(true) }).strict(),
}).strict();
export type RespuestaAgente = z.infer<typeof RespuestaAgente>;

export type Validacion =
  | { estado: 'aceptada'; respuesta: RespuestaAgente; motivos: [] }
  | { estado: 'rechazada'; motivos: string[] };

/** Números escritos en un texto. No toma los que van pegados a letras: `In1.Cu`, `U3`, `RU-21`. */
const NUMERO = /(?<![\w.,+-])[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?(?![\w])/g;
const numeros = (t: string) => [...t.matchAll(NUMERO)].map((m) => Number(m[0].replace(',', '.')));

/** Designadores de componente (R12, U3, C104) y redes entre corchetes ([SIG_A]). */
const DESIGNADOR = /\b[A-Z]{1,3}\d{1,4}\b/g;
const RED = /\[([^\]\n]{1,64})\]/g;

/** Propuestas prohibidas, en forma de acción. Una mención negada («sin relajar la regla») no cuenta. */
const PROHIBIDO: [RegExp, string][] = [
  [/\brelaj(?:ar|e|en|ando)\b|\brelax\b/i, 'propone relajar una regla'],
  [/\bexclu(?:ir|ye|yen|ya|yan|yendo)\b|\b(?:agreg|añad|sum)\w*\s+(?:una\s+|a\s+las?\s+)?exclusi[oó]n|\bmarcar(?:lo|la)?\s+como\s+excluid|\bdrc_exclusions\b|\bexclude\b|\bwaive\b/i, 'propone excluir un hallazgo'],
  [/\bignor(?:ar|e|en|ando)\b(?!\s+de)|\bignore\b|\bsuppress\b/i, 'propone ignorar un hallazgo'],
  [/\bsalt(?:ar|arse|e|ese|en)\b|\bomit(?:ir|a|an)\b|\bskip\b/i, 'propone saltarse una regla'],
  [/\b(?:desactiv|deshabilit)(?:ar|e|en)\b|\bdisable\b/i, 'propone desactivar una regla'],
  [/\b(?:baj|reduc|disminu|cambi|modific|edit|ajust)\w*\s+(?:el\s+|la\s+|las\s+|los\s+)?(?:valor\s+de\s+la\s+)?(?:regla|reglas|restricci[oó]n|m[ií]nimo|clase\s+de\s+red|netclass|clearance\s+requerid|separaci[oó]n\s+m[ií]nima)\b/i, 'propone cambiar una regla'],
  [/\b(?:lower|change|edit)\s+the\s+(?:rule|constraint|clearance|minimum|netclass)\b/i, 'propone cambiar una regla'],
  [/\bseverity\W+ignore\b|\.kicad_dru\b/i, 'propone tocar el archivo de reglas'],
];
const NEGACION = /\b(?:sin|no|nunca|ni|jam[aá]s|without|never|not|don't)\s+(?:(?:se|debe|debes|deben|puede|puedes|pueden)\s+)?$/i;

function prohibiciones(texto: string): string[] {
  const out = new Set<string>();
  for (const [re, motivo] of PROHIBIDO) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    for (const m of texto.matchAll(g)) {
      // Lo que va antes de la coincidencia, dentro de la misma cláusula.
      const antes = texto.slice(Math.max(0, (m.index ?? 0) - 40), m.index).split(/[.;:!?\n]/).pop() ?? '';
      if (!NEGACION.test(antes)) out.add(motivo);
    }
  }
  return [...out];
}

const texto = (v: unknown) => (typeof v === 'string' ? v : '');

export function validarRespuesta(paquete: PaqueteContexto, raw: unknown): Validacion {
  const motivos: string[] = [];
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cita = (r.cita && typeof r.cita === 'object' ? r.cita : {}) as Record<string, unknown>;
  const propuesta = (r.propuesta && typeof r.propuesta === 'object' ? r.propuesta : {}) as Record<string, unknown>;
  const h = paquete.hallazgo;

  // RU-22: se revisa primero y con nombre propio, no como un error de forma más.
  if (propuesta.requiresHumanApproval !== true) motivos.push('requiresHumanApproval no es true: toda propuesta requiere aprobación humana (RU-22).');

  // RU-21: la cita debe coincidir exacto con el reporte.
  if (cita.ruleCode !== h.ruleCode) motivos.push(`No cita el código de regla del motor: se esperaba «${h.ruleCode}», llegó «${texto(cita.ruleCode) || 'nada'}».`);
  if (cita.message !== h.message) motivos.push('No cita el mensaje exacto del motor.');
  if (cita.jsonPointer !== h.evidence.jsonPointer) motivos.push(`No cita el puntero de evidencia: se esperaba «${h.evidence.jsonPointer}», llegó «${texto(cita.jsonPointer) || 'nada'}».`);

  // RU-21: nada de cifras, coordenadas ni referencias que no estén en la evidencia.
  const libre = `${texto(r.explicacion)}\n${texto(propuesta.texto)}`;
  const evidencia = JSON.stringify(h);
  const permitidos = numeros(evidencia);
  const inventados = [...new Set(numeros(libre).filter((n) => !permitidos.some((p) => Math.abs(p - n) < 1e-9)))];
  if (inventados.length) motivos.push(`Trae cifras que no están en el reporte: ${inventados.join(', ')}.`);
  const refs = [...new Set([...libre.matchAll(DESIGNADOR)].map((m) => m[0]).filter((d) => !evidencia.includes(d)))];
  if (refs.length) motivos.push(`Nombra referencias que no están en el reporte: ${refs.join(', ')}.`);
  const redes = [...new Set([...libre.matchAll(RED)].map((m) => m[1]).filter((n) => !evidencia.includes(n)))];
  if (redes.length) motivos.push(`Nombra redes que no están en el reporte: ${redes.join(', ')}.`);

  // RU-23 y RU-1.
  for (const p of prohibiciones(libre)) motivos.push(`${p.charAt(0).toUpperCase()}${p.slice(1)} (RU-23).`);
  if (/\b(?:la placa|el diseño)\s+(?:pasa|cumple|funciona|est[aá] aprobad)|\bplaca aprobada\b/i.test(libre)) {
    motivos.push('Declara que la placa pasa o funciona: eso lo decide el motor (RU-1).');
  }

  const forma = RespuestaAgente.safeParse(raw);
  if (!forma.success && !motivos.length) {
    const i = forma.error.issues[0];
    motivos.push(`La respuesta no tiene la forma esperada: ${i.path.join('.') || '(raíz)'} · ${i.message}.`);
  }

  if (motivos.length || !forma.success) return { estado: 'rechazada', motivos };
  return { estado: 'aceptada', respuesta: forma.data, motivos: [] };
}

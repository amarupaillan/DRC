/** Factibilidad inicial del compositor rectangular; no valida encaje físico. */
export function dimensionesRaspberry(valor: string | null | undefined) {
  const texto = valor?.trim() ?? '';
  const provisional = !texto || /^(?:el\s+)?tama[ñn]o\s+(?:todav[ií]a\s+)?(?:es\s+)?flexible[.!]?$|^(?:por definir|sin definir|no s[eé](?:,? recomi[eé]ndame)?)[.!]?$/i.test(texto);
  if (provisional) return { medidas: { anchoMm: 140, altoMm: 90 }, bloqueo: null, limitacion: 'Hipótesis provisional del compositor: 140 × 90 mm. El usuario no fijó medidas; encaje y montaje siguen pendientes.' };
  const fallo = (bloqueo: string) => ({ medidas: null, bloqueo, limitacion: 'No se reemplazó la envolvente solicitada por medidas predeterminadas.' });
  if (/circular|redond[ao]|pol[ií]gono|triangul|calad[ao]|ranura|\bradio\b|di[aá]metro|altura|\balto\s+m[aá]ximo\s+3d|\b3\s*d\b/i.test(texto)) return fallo('El compositor Raspberry solo admite una envolvente rectangular 2D. La forma, altura o calado solicitado requiere otro operador y comprobación mecánica.');
  const numero = '(\\d+(?:[.,]\\d+)?)', unidad = '(mm|cm)?';
  const patron = new RegExp(`${numero}\\s*${unidad}\\s*[x×]\\s*${numero}\\s*${unidad}`, 'gi');
  const pares = [...texto.matchAll(patron)];
  if (pares.length !== 1) return fallo('Indica una única envolvente rectangular con dos medidas y unidad, por ejemplo 160 × 100 mm.');
  const m = pares[0];
  const antes = texto.slice(0, m.index), despues = texto.slice((m.index ?? 0) + m[0].length);
  if (/[\p{L}\p{N}.,+\-]$/u.test(antes) || /^[\p{L}\p{N}²³_+\-]|^[.,]\d/u.test(despues)) return fallo('Las medidas deben ser números positivos completos con unidades mm o cm. No se interpretan signos, notación incompleta ni unidades de área.');
  if (/^\s*[x×]/i.test(despues) || /\d+(?:[.,]\d+)?\s*(?:mm|cm)/i.test(texto.replace(m[0], ''))) return fallo('La especificación incluye una tercera medida u otra cota sin resolver. Aclara la envolvente 2D antes de construir.');
  const u1 = m[2]?.toLowerCase(), u2 = m[4]?.toLowerCase();
  if (!u1 && !u2) return fallo('Falta la unidad de las medidas. Indica mm o cm; no se supone una unidad.');
  const ancho = Number(m[1].replace(',', '.')) * ((u1 ?? u2) === 'cm' ? 10 : 1);
  const alto = Number(m[3].replace(',', '.')) * ((u2 ?? u1) === 'cm' ? 10 : 1);
  // El serializador del compositor (plataforma/src/diseno/sexpr.ts, fmt) usa seis decimales.
  const anchoMm = Math.round(ancho * 1e6) / 1e6, altoMm = Math.round(alto * 1e6) / 1e6;
  if (![ancho, alto].every(Number.isFinite) || Math.abs(ancho - anchoMm) > 1e-10 || Math.abs(alto - altoMm) > 1e-10) return fallo('La precisión solicitada excede la cuadrícula del compositor (0,000001 mm). Aclara la cota; no se redondea el requisito silenciosamente.');
  if (anchoMm < 140 || altoMm < 90 || anchoMm > 400 || altoMm > 300) return fallo(`La envolvente solicitada (${anchoMm} × ${altoMm} mm) queda fuera del rango actual del compositor: ancho de 140 a 400 mm y alto de 90 a 300 mm. Hace falta otro layout; no se construye una placa con medidas distintas.`);
  return { medidas: { anchoMm, altoMm }, bloqueo: null, limitacion: `Envolvente del requisito: ${anchoMm} × ${altoMm} mm, convertida desde «${texto}». El contorno se generará con esas medidas; posición de conectores, alturas, tolerancias y encaje físico siguen pendientes.` };
}

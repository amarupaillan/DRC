/**
 * Borradores sin guardar del panel (#31). Cada panel que tiene trabajo sin guardar se anota con una
 * frase que dice qué se perdería. Antes de cambiar de revisión o de hallazgo, el panel pregunta.
 */
import type { DatosPersona } from '@/huecos/contexto/paquete';

/** Qué se perdería en «Proponer», o `null` si no hay nada sin guardar. */
export function pendienteEnPropuesta(p: {
  ruleCode: string; persona: DatosPersona; vacia: DatosPersona; hayRespuesta: boolean; decision: string | null; motivo: string; guardada: boolean;
}): string | null {
  if (p.guardada) return null;
  const partes: string[] = [];
  if (p.persona.notas.trim() || p.persona.fabricante.trim() || p.persona.tipoPlaca !== p.vacia.tipoPlaca) partes.push('los datos de la placa');
  if (p.hayRespuesta) partes.push('la respuesta del agente');
  if (p.decision || p.motivo.trim()) partes.push('la decisión');
  return partes.length ? `la propuesta de ${p.ruleCode} (${partes.join(', ')})` : null;
}

/** Pregunta de confirmación, o `null` si no hay nada que perder. */
export function mensajeDescartar(pendientes: Iterable<string>): string | null {
  const lista = [...new Set(pendientes)];
  if (!lista.length) return null;
  return `Tienes cambios sin guardar en ${lista.join(' y ')}. Si sigues, se descartan. ¿Continuar?`;
}

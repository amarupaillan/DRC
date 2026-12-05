// Corrección base por tipo de chequeo. Es una plantilla calculada con lo medido,
// no una recomendación del modelo: la del modelo llega por /solve y se muestra aparte.
import { fmt, type Finding } from './engine';
import type { Rule } from './rules';

export function baseSolution(f: Finding, rule: Rule): string {
  const gap = fmt(Math.abs(f.required - f.measured));
  const where = f.layer ? ` en ${f.layer}` : '';
  const net = f.net ? ` (red ${f.net})` : '';
  switch (rule.check?.type) {
    case 'track_width':
      return f.bound === 'min'
        ? `Ensanchar la pista${where}${net} de ${fmt(f.measured)} a ${fmt(f.required)} o más. Si no cabe, llevar el tramo a otra capa o revisar la clase de red asignada.`
        : `Reducir la pista${where}${net} a ${fmt(f.required)} o menos, o excluir esta red del alcance de la regla si el ancho es intencional.`;
    case 'clearance':
      return `Faltan ${gap} de separación entre ${f.subject}${where}. Desplazar el elemento que no esté fijado por una huella, o re-rutear el tramo por otra capa.`;
    case 'edge_clearance':
      return `Alejar ${f.subject} del borde ${gap} más${where}. Si es un conector de canto, declarar la excepción en la capa de reglas en vez de ignorar el hallazgo.`;
    case 'via_drill':
      return `Subir el taladro de la vía${net} de ${fmt(f.measured)} a ${fmt(f.required)}, manteniendo el anillo. Revisar que el nuevo diámetro exterior no rompa la separación.`;
    case 'via_diameter':
      return `Subir el diámetro exterior de la vía${net} de ${fmt(f.measured)} a ${fmt(f.required)}.`;
    case 'annular_ring':
      return `El anillo de ${f.subject}${net} mide ${fmt(f.measured)}. Aumentar el diámetro exterior ${fmt(2 * (f.required - f.measured))} o reducir el taladro en la misma medida.`;
    case 'hole_size':
      return `Taladro de ${f.subject} bajo el mínimo fabricable. Subirlo a ${fmt(f.required)} o confirmar con el fabricante una clase de taladrado más fina.`;
    case 'hole_to_hole':
      return `Separar los taladros (${f.subject}) ${gap} más: el material entre ambos es insuficiente y la broca puede desviarse.`;
    case 'layer_count':
      return `La placa tiene ${f.measured} capas de cobre y la regla pide ${f.bound === 'min' ? 'al menos' : 'como máximo'} ${f.required}. Cambiar el apilado o usar la capa de reglas que corresponde a este tipo de placa.`;
    default:
      return 'Sin corrección base para este tipo de regla.';
  }
}

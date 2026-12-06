import { describe, expect, it } from 'vitest';
import { mensajeDescartar, pendienteEnPropuesta } from './borradores';

const vacia = { tipoPlaca: 'sin_especificar' as const, fabricante: '', notas: '' };
const base = { ruleCode: 'clearance', persona: vacia, vacia, hayRespuesta: false, decision: null, motivo: '', guardada: false };

describe('#31 · borradores de «Proponer»', () => {
  it('sin nada escrito no hay borrador', () => {
    expect(pendienteEnPropuesta(base)).toBeNull();
    expect(mensajeDescartar([])).toBeNull();
  });
  it('las notas, la respuesta del agente o la decisión sin guardar son borrador', () => {
    expect(pendienteEnPropuesta({ ...base, persona: { ...vacia, notas: 'U3 no se mueve' } })).toMatch(/datos de la placa/);
    expect(pendienteEnPropuesta({ ...base, hayRespuesta: true })).toMatch(/respuesta del agente/);
    expect(pendienteEnPropuesta({ ...base, decision: 'aprobada', motivo: 'separa bien' })).toMatch(/decisión/);
  });
  it('una vez guardada la decisión ya no hay nada que perder', () => {
    expect(pendienteEnPropuesta({ ...base, hayRespuesta: true, decision: 'aprobada', motivo: 'x', guardada: true })).toBeNull();
  });
  it('la pregunta nombra qué se perdería', () => {
    expect(mensajeDescartar(['la propuesta de clearance (la decisión)'])).toMatch(/sin guardar en la propuesta de clearance.*¿Continuar\?/);
  });
});

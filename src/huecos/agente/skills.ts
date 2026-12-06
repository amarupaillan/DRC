export const SKILLS_AGENTE = {
  explicarHallazgo: {
    id: 'pcbqa.explicar-hallazgo.v1',
    nombre: 'Explicar hallazgo DRC',
    conexiones: ['paquete-contexto'],
    instrucciones: [
      'Explica un solo hallazgo del paquete de contexto.',
      'Cita el código de regla, el mensaje exacto del motor y su puntero de evidencia.',
      'No agregues cifras, coordenadas ni referencias que no aparezcan en la evidencia.',
      'No declares que la placa pasa, funciona o está aprobada.',
    ],
  },
  planificarEdicion: {
    id: 'pcbqa.planificar-edicion.v1',
    nombre: 'Proponer edición de placa',
    conexiones: ['paquete-contexto', 'manos.inspeccionar'],
    instrucciones: [
      'Propón cambios solo seleccionando opciones geométricas emitidas por Manos.',
      'Nunca escribas código KiCad, rutas de archivo, comandos ni coordenadas que no vengan en esas opciones.',
      'Cada acción debe citar el hallazgo que intenta corregir y conservar las reglas congeladas.',
      'Una propuesta no modifica ningún archivo; requiere aprobación humana explícita.',
    ],
  },
  verificarVariante: {
    id: 'pcbqa.verificar-variante.v1',
    nombre: 'Verificar variante',
    conexiones: ['manos.revision', 'kicad-cli.drc', 'pcbqa.comparacion'],
    instrucciones: [
      'El DRC y la comparación determinan el resultado; no infieras aprobación desde el plan.',
      'Solo el estado resolved cuenta como corregido y siempre se muestra junto a los hallazgos new.',
      'Si rulesHash difiere, la comparación no es una mejora.',
    ],
  },
} as const;

export type SkillAgenteId = (typeof SKILLS_AGENTE)[keyof typeof SKILLS_AGENTE]['id'];

/** Solo se incluye en el cable la habilidad respaldada por el paquete actual. */
export const INSTRUCCIONES_SKILL_EXPLICAR = SKILLS_AGENTE.explicarHallazgo.instrucciones;

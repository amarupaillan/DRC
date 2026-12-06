import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { camposNoAplican, camposPendientes, etiquetaCampo, preguntaDiseno, PREGUNTAS_DISENO, PREGUNTAS_FAMILIA, type CampoDiseno, type FamiliaDiseno, type SesionDiseno } from './diseno';
import { prepararPaqueteDiseno } from './conocimiento-diseno';

function sesion(familia: FamiliaDiseno, requisitos: [CampoDiseno, string][] = []): SesionDiseno {
  const ahora = new Date().toISOString();
  return { version: 'pcbqa.diseno-local.v1', id: randomUUID(), creada: ahora, actualizada: ahora, revision: 0,
    idea: 'Portadora para Raspberry Pi CM4 con Ethernet', familia, estado: 'aclarando', mensajes: [],
    requisitos: requisitos.map(([campo, valor]) => ({ campo, valor, origen: 'usuario', mensajeId: randomUUID() })),
    pregunta: null, plan: null, revisionCad: null, fichaTecnica: null, cargaEsfuerzo: null, fuentes: [], error: null,
    propuestas: [], aprobacion: null };
}

describe('preguntas de la entrevista por familia', () => {
  it('Raspberry no ofrece opciones de bicicleta ni de batería', () => {
    const montaje = preguntaDiseno('raspberry', 'montaje').opciones;
    const energia = preguntaDiseno('raspberry', 'energia').opciones;
    expect(montaje).toEqual(['En una caja de escritorio', 'En un rack o panel', 'Placa abierta sobre separadores', 'No sé, recomiéndame']);
    expect(montaje.join(' ')).not.toMatch(/bicicleta/i);
    expect(energia.join(' ')).not.toMatch(/bater[ií]a|USB-C|PoE/i);
    expect(energia).toContain('12 V por jack DC (como la CM4 IO)');
  });

  it('el modelo acepta como mucho 4 opciones por pregunta', () => {
    for (const porCampo of Object.values(PREGUNTAS_FAMILIA)) for (const p of Object.values(porCampo ?? {})) expect(p.opciones.length).toBeLessThanOrEqual(4);
  });

  it('las demás familias conservan sus preguntas', () => {
    expect(preguntaDiseno('otro', 'montaje')).toBe(PREGUNTAS_DISENO.montaje);
    expect(preguntaDiseno('gps', 'funcion').texto).toMatch(/recorridos/);
    expect(preguntaDiseno('temperatura', 'funcion').texto).toMatch(/controlar un equipo/);
  });

  it('el paquete del agente lleva las preguntas de la familia', () => {
    const paquete = prepararPaqueteDiseno(sesion('raspberry'), []);
    const energia = paquete.preguntasPermitidas.find((p) => p.campo === 'energia');
    expect(energia?.opciones).toEqual(PREGUNTAS_FAMILIA.raspberry?.energia?.opciones);
  });

  it('nombra la interfaz de una portadora como uso de la placa', () => {
    expect(etiquetaCampo('raspberry', 'interfaz')).toBe('Cómo usarás la placa');
    expect(etiquetaCampo('gps', 'interfaz')).toBe('Cómo verás los datos');
  });
});

describe('decisiones que no aplican', () => {
  it('Raspberry oculta autonomía, antena y equipo controlado', () => {
    expect(camposNoAplican(sesion('raspberry'))).toEqual(['autonomia', 'antena', 'control']);
    expect(camposNoAplican(sesion('gps'))).toEqual([]);
  });

  it('nunca oculta un campo que el servidor exige ni uno con dato', () => {
    const conBateria = sesion('raspberry', [['energia', 'Con batería'], ['antena', 'Externa']]);
    expect(camposPendientes(conBateria)).toContain('autonomia');
    expect(camposNoAplican(conBateria)).toEqual(['control']);
    for (const familia of ['raspberry', 'gps', 'temperatura', 'divisor', 'otro'] as const) {
      const s = sesion(familia);
      expect(camposNoAplican(s).filter((c) => camposPendientes(s).includes(c))).toEqual([]);
    }
  });
});

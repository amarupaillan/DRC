import { describe, it, expect } from 'vitest';
import { EJEMPLO_LAB, FASES_LAB, PeticionLab, prepararContextoDiseno, puedeRegistrarMejora, type RevisionLab } from './laboratorio';

function ejemplo(): RevisionLab {
  return { version: 'pcbqa.laboratorio.v1', id: '845c931a-3aef-45ef-994c-9ca560443886', padre: null, creada: '2026-12-06T00:00:00Z',
    idea: EJEMPLO_LAB.idea, ficha: structuredClone(EJEMPLO_LAB.ficha) as RevisionLab['ficha'], cargaEsfuerzo: [10000, 20000],
    isSampleData: true, boardHash: 'board-hash', propuesta: null, aprobacion: null, actividad: [],
    fases: Object.fromEntries(FASES_LAB.map((id) => [id, { estado: 'completed', detalle: 'Medido', datos: {}, fecha: '2026-12-06' }])) as RevisionLab['fases'] };
}
describe('laboratorio de diseño con evidencia', () => {
  it('requiere confirmar supuestos y rechaza código, campos extra y valores fuera del catálogo', () => {
    const request = { accion: 'crear', ...EJEMPLO_LAB, confirmarSupuestos: true };
    expect(PeticionLab.safeParse(request).success).toBe(true);
    for (const cambio of [{ confirmarSupuestos: false }, { comando: 'rm' }, { ficha: { ...request.ficha, superiores_ohm: [999] } }, { ficha: { ...request.ficha, vin_V: [3.4, 3.2] } }]) {
      expect(PeticionLab.safeParse({ ...request, ...cambio }).success).toBe(false);
    }
    expect(PeticionLab.safeParse({ accion: 'aplicar', id: ejemplo().id, propuestaId: ejemplo().id, aprobada: false }).success).toBe(false);
  });
  it('solo prepara una opción respaldada por el catálogo y no envía CAD ni rutas al agente', () => {
    const r = ejemplo(); r.fases.esfuerzo.estado = 'findings';
    const paquete = prepararContextoDiseno(r);
    expect(paquete.opciones[0].ficha.superiores_ohm).toEqual([100, 100, 200]);
    expect(JSON.stringify(paquete)).not.toMatch(/\(kicad_pcb|\/Users\/|\.kicad_pcb/);
    r.ficha.valores_permitidos_ohm = [1000, 2000, 4000];
    expect(prepararContextoDiseno(r).opciones).toHaveLength(0);
    r.fases.esfuerzo.estado = 'tool_error';
    expect(prepararContextoDiseno(r).opciones).toHaveLength(0);
  });
  it('una mejora necesita el requisito resuelto sin cambiar límites ni reglas, y motores completos', () => {
    const base = ejemplo(), variante = ejemplo(); base.fases.esfuerzo.estado = 'findings';
    base.fases.tecnica.datos.rulesHash = variante.fases.tecnica.datos.rulesHash = 'rules';
    expect(puedeRegistrarMejora(true, base, variante)).toBe(true);
    expect(puedeRegistrarMejora(false, base, variante)).toBe(false);
    variante.ficha.salida_V = [1, 2];
    expect(puedeRegistrarMejora(true, base, variante)).toBe(false);
    variante.ficha = structuredClone(base.ficha);
    for (const fase of ['tecnica', 'electrica', 'esfuerzo'] as const) {
      variante.fases[fase].estado = 'tool_error'; expect(puedeRegistrarMejora(true, base, variante)).toBe(false);
      variante.fases[fase].estado = 'completed';
    }
    variante.fases.tecnica.datos.rulesHash = 'otras';
    expect(puedeRegistrarMejora(true, base, variante)).toBe(false);
  });
});

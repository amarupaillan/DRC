import { describe, expect, it } from 'vitest';
import { fuenteCad } from './fuente-cad';

describe('procedencia del CAD en el panel', () => {
  it('mantiene el CAD archivado del servidor para un ensayo sample con revisión editada', () => {
    const run = { runId: 'run-ensayo-real', revisionId: 'edit-contorno', isSampleData: true };
    expect(fuenteCad('servidor', run)).toEqual({ tipo: 'servidor', runId: run.runId });
  });
  it('no sustituye una revisión A del servidor por la fixture A', () => {
    const run = { runId: 'run-servidor-A', revisionId: 'A', isSampleData: true };
    expect(fuenteCad('servidor', run)).toEqual({ tipo: 'servidor', runId: run.runId });
  });
  it('usa las fixtures A y B únicamente cuando la fuente es el fallback de ejemplos', () => {
    expect(fuenteCad('ejemplo', { runId: 'sample-a', revisionId: 'A' })).toEqual({ tipo: 'fixture', revisionId: 'A', ref: 'fixture-A' });
    expect(fuenteCad('ejemplo', { runId: 'sample-b', revisionId: 'B' })).toEqual({ tipo: 'fixture', revisionId: 'B', ref: 'fixture-B' });
  });
  it('no inventa una referencia de geometría para otras revisiones del fallback', () => {
    expect(fuenteCad('ejemplo', { runId: 'sample-edit', revisionId: 'edit-contorno' })).toEqual({ tipo: 'sin_geometria' });
  });
  it('no selecciona un CAD sin una corrida y una procedencia conocidas', () => {
    expect(fuenteCad('servidor', null)).toEqual({ tipo: 'sin_geometria' });
    expect(fuenteCad(null, { runId: 'run-a', revisionId: 'A' })).toEqual({ tipo: 'sin_geometria' });
  });
});

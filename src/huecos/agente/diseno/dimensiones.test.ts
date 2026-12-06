import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SesionDiseno } from '@/huecos/contexto/diseno';
import { actuarDiseno } from './servicio';

describe('plan Raspberry conserva las restricciones antes del CAD', () => {
  // Integra disco y catálogo real en cuatro planes; permite I/O bajo concurrencia de la suite sin relajar aserciones.
  it('acepta envolvente compatible y bloquea la imposible sin sustituirla (catálogo real, sin llamar al modelo)', async () => {
    const temporal = await mkdtemp(path.join(os.tmpdir(), 'pcbqa-dimensiones-test-'));
    vi.stubEnv('PCBQA_STATE_DIR', temporal);
    try {
      for (const valor of ['16 × 10 cm', '100 × 80 mm', '160 × 100 × 20 mm', 'El tamaño todavía es flexible']) {
        const id = randomUUID(), fecha = new Date().toISOString();
        const s = SesionDiseno.parse({ version: 'pcbqa.diseno-local.v1', id, creada: fecha, actualizada: fecha, revision: 0, idea: 'Portadora Raspberry CM4 con Ethernet', familia: 'raspberry', estado: 'aclarando', mensajes: [], requisitos: [{ campo: 'dimensiones', valor, origen: 'usuario', mensajeId: randomUUID() }], pregunta: null, plan: null, revisionCad: null, fichaTecnica: null, cargaEsfuerzo: null, fuentes: [], error: null, aprobacion: null, isSampleData: true });
        await mkdir(path.join(temporal, 'disenos', id), { recursive: true });
        await writeFile(path.join(temporal, 'disenos', id, 'sesion.json'), JSON.stringify(s));
        const r = await actuarDiseno({ accion: 'preparar', id, revision: 0 });
        if (valor === '16 × 10 cm') {
          expect(r.plan?.construccion).toMatchObject({ tipo: 'referencia', anchoMm: 160, altoMm: 100 });
          expect(r.plan?.limitaciones?.join(' ')).toContain('Envolvente del requisito');
        } else if (valor === 'El tamaño todavía es flexible') {
          expect(r.plan?.construccion).toMatchObject({ anchoMm: 140, altoMm: 90 });
          expect(r.plan?.limitaciones?.join(' ')).toContain('Hipótesis provisional');
        } else {
          expect(r.plan?.estado).toBe('bloqueado'); expect(r.plan?.construccion).toBeNull();
          expect(r.productoId).toBeNull(); expect(r.aprobacion).toBeNull();
        }
      }
    } finally { vi.unstubAllEnvs(); await rm(temporal, { recursive: true, force: true }); }
  }, 15_000);
});

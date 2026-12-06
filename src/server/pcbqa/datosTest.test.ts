import { describe, expect, it } from 'vitest';
import { locateKicadCli } from '@/server/kicad/locate';
import { evaluarDatosTest } from './datosTest';
import { tempDir } from './testkit';

const bin = await locateKicadCli();

describe.skipIf(!bin)('datos de test con el motor real', () => {
  it('los tres casos de la sonda aciertan, y la segunda vez se reutiliza el resultado', async () => {
    process.env.PCBQA_STATE_DIR = await tempDir('datos');
    try {
      const ev = await evaluarDatosTest();
      expect(ev.casos.filter((c) => !c.acierto)).toEqual([]);
      expect(ev.aciertos).toBe(3);
      expect(ev.total).toBe(3);
      const again = await evaluarDatosTest();
      expect(again.evaluadoEn).toBe(ev.evaluadoEn);
    } finally {
      delete process.env.PCBQA_STATE_DIR;
    }
  });
});

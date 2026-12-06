import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aplicarCorreccion } from '../../../plataforma/src/diseno/clasificar-huellas';
import { inventariarCopia } from './inventario';

const cm4 = readFileSync('pcbqa/references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb');
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

describe('clasificación funcional sobre el inventario de revisión', () => {
  it('cubre las 151 huellas de CM4 IO y documenta sus roles con evidencia propia', () => {
    const inv = inventariarCopia(cm4, digest(cm4))!;
    const fichas = Object.values(inv.clasificacion);
    const ficha = (ref: string) => inv.clasificacion[inv.componentes.find((p) => p.referencia === ref)!.id];
    expect(fichas).toHaveLength(151);
    expect(fichas.filter((f) => f.bloque?.evidencia.origen === 'catalogo')).toHaveLength(143);
    expect(ficha('H1').primaria).toMatchObject({ rol: 'mecanica', confianza: 'confirmado' });
    expect(ficha('TP1').primaria).toMatchObject({ rol: 'test', evidencia: { origen: 'kicad' } });
    expect(ficha('U1').primaria).toMatchObject({ rol: 'proteccion', evidencia: { origen: 'esquema' } });
    expect(ficha('U16').primaria).toMatchObject({ rol: 'alimentacion', confianza: 'confirmado' });
    expect(ficha('J11').primaria).toMatchObject({ rol: 'interfaz', confianza: 'confirmado' });
    expect(ficha('J11').secundarias[0].rol).toBe('alimentacion');
    expect(ficha('C1')).toMatchObject({ estado: 'desconocido', primaria: null, requiereRevision: true });
    expect(fichas).toEqual(expect.arrayContaining([expect.objectContaining({
      primaria: expect.objectContaining({ rol: 'desacoplo', confianza: 'inferido', evidencia: expect.objectContaining({ origen: 'topologia' }) }),
    })]));

  });

  it('protege el hash de corrida y solo aplica el BOM a la referencia exacta', () => {
    const modificada = Buffer.from(cm4.toString('utf8').replace('TPD4EUSB30', 'otro-valor'));
    expect(inventariarCopia(modificada, digest(cm4))).toBeNull();
    const inv = inventariarCopia(modificada, digest(modificada))!;
    expect(Object.values(inv.clasificacion).every((f) => f.bloque?.evidencia.origen !== 'catalogo')).toBe(true);
  });

  it('da prioridad a la revisión humana y la invalida si cambia la evidencia', () => {
    const inv = inventariarCopia(cm4)!;
    const c1 = inv.componentes.find((p) => p.referencia === 'C1')!;
    const original = inv.clasificacion[c1.id];
    const correccion = { rol: 'desacoplo' as const, motivo: 'Revisado contra el esquema', revisionEvidencia: original.revisionEvidencia };
    expect(aplicarCorreccion(original, correccion).primaria).toMatchObject({ rol: 'desacoplo', evidencia: { origen: 'humano' } });
    const revisada = { ...original, revisionEvidencia: 'otra' };
    expect(aplicarCorreccion(revisada, correccion)).toMatchObject({ primaria: null, requiereRevision: true });
  });
});

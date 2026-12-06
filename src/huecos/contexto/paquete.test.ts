import { describe, expect, it } from 'vitest';
import { armarPaquete, buscarCredencial, validarPaquete, type DatosPersona } from './paquete';
import { corridaDeEjemplo } from '../panel/prueba-datos';

const persona: DatosPersona = { tipoPlaca: 'placa_base', fabricante: 'JLCPCB, 4 capas', notas: 'Las pistas SIG_A y SIG_B son un par diferencial.' };

describe('hueco 5 · paquete de contexto', () => {
  it('lleva solo el hallazgo, su evidencia, lo no comprobado y lo que contó la persona', async () => {
    const run = await corridaDeEjemplo();
    const r = armarPaquete(run, run.findings[0], persona);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.paquete).sort()).toEqual(['cobertura', 'hallazgo', 'instrucciones', 'origen', 'persona', 'version']);
    expect(r.paquete.hallazgo.message).toBe(run.findings[0].message);
    expect(r.paquete.hallazgo.evidence.jsonPointer).toBe('/violations/0');
    expect(r.paquete.cobertura.notChecked).toEqual(run.coverage.notChecked);
    expect(r.paquete.origen.isSampleData).toBe(true);
  });

  it('no lleva el diseño, nombres de archivo, argumentos del motor ni la propuesta previa', async () => {
    const run = await corridaDeEjemplo();
    const r = armarPaquete(run, run.findings[0], persona);
    if (!r.ok) throw new Error(r.motivo);
    const json = JSON.stringify(r.paquete);
    for (const fuera of ['kicad_pcb', 'kicad_pro', '"argv"', '"inputs"', '"reports"', '"proposal"', '"verification"', run.findings[0].proposal!.text]) {
      expect(json).not.toContain(fuera);
    }
  });

  it('rechaza un campo de más: el paquete no puede crecer por la puerta de atrás', async () => {
    const run = await corridaDeEjemplo();
    const r = armarPaquete(run, run.findings[0], persona);
    if (!r.ok) throw new Error(r.motivo);
    const conDiseno = { ...r.paquete, diseno: '(kicad_pcb …)' };
    expect(validarPaquete(conDiseno).ok).toBe(false);
  });

  it('no se arma si las notas traen una credencial', async () => {
    const run = await corridaDeEjemplo();
    for (const notas of ['mi api_key: abc123', 'usa sk-ant-0123456789abcdefghij', 'token=ghp_0123456789abcdefghijABCD', '-----BEGIN RSA PRIVATE KEY-----']) {
      const r = armarPaquete(run, run.findings[0], { ...persona, notas });
      expect(r.ok, notas).toBe(false);
    }
    expect(buscarCredencial('El fabricante pide 0.2 mm de separación')).toBeNull();
  });

  it('no arma un paquete con un hallazgo de otra corrida', async () => {
    const run = await corridaDeEjemplo();
    const ajeno = { ...run.findings[0], findingId: 'violations/7' };
    expect(armarPaquete(run, ajeno, persona).ok).toBe(false);
  });

  it('rechaza credenciales en la evidencia y diseños pegados en las notas', async () => {
    const run = await corridaDeEjemplo();
    const f = run.findings[0];
    const conToken = { ...f, evidence: { ...f.evidence, raw: { description: 'api_key=abc123' } } };
    expect(armarPaquete(run, conToken, persona).ok).toBe(false);
    expect(armarPaquete(run, f, { ...persona, notas: '(kicad_pcb (version 20240108))' }).ok).toBe(false);
  });
});

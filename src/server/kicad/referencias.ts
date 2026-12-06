/** Solo estas referencias versionadas se resuelven a archivos del repositorio. */
const REFERENCIAS: Record<string, { archivo: string; nombre: string }> = {
  cm4io: { archivo: 'references/raspberry-pi/CM4IO/CM4IOv5.kicad_pcb', nombre: 'Raspberry Pi CM4 IO' },
  cm5io: { archivo: 'references/raspberry-pi/CM5IO/CM5IO.kicad_pcb', nombre: 'Raspberry Pi CM5 IO' },
  'fixture-A': { archivo: 'examples/kicad-10.0.8-sonda/A/placa.kicad_pcb', nombre: 'Fixture A' },
  'fixture-B': { archivo: 'examples/kicad-10.0.8-sonda/B/placa.kicad_pcb', nombre: 'Fixture B' },
};

export const referenciasKiCad = Object.keys(REFERENCIAS);
export const referenciaKiCad = (id: string) => Object.hasOwn(REFERENCIAS, id) ? REFERENCIAS[id] : undefined;

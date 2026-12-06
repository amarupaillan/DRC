'use client';

import { useState } from 'react';
import { Visor3D } from './placa3d/Visor3D';

const LIMITE_MB = 80;

/** Cualquier .kicad_pcb en 3D. El archivo se convierte en el navegador: no se sube ni se guarda. */
export function VistaArchivo3D() {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const elegir = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.kicad_pcb')) return setError('Elige un archivo .kicad_pcb.');
    if (f.size > LIMITE_MB * 1024 * 1024) return setError(`El archivo supera ${LIMITE_MB} MB.`);
    setArchivo(f);
  };
  return <section className="raspberry-preview" aria-labelledby="archivo3d-title">
    <div className="visual-panel__head">
      <div><span className="eyebrow">Archivo local · solo visualización</span><h2 id="archivo3d-title">{archivo ? archivo.name : 'Abrir una placa en 3D'}</h2></div>
      <label className="pq-btn">Elegir .kicad_pcb<input type="file" accept=".kicad_pcb" hidden onChange={(e) => elegir(e.target.files?.[0])} /></label>
    </div>
    <div className="board-stage">
      {archivo ? <Visor3D key={`${archivo.name}-${archivo.lastModified}`} fuente={{ archivo }} />
        : <p className="pq-empty" role={error ? 'alert' : undefined}>{error ?? 'Cualquier placa KiCad 6 a 10. Se convierte en este navegador; no se sube ni se ejecuta ningún test.'}</p>}
    </div>
    <div className="visual-caption"><span>Caras pintadas desde el archivo. Componentes como cajas con alto estimado por tipo: faltan sus modelos 3D.</span>{archivo && <span className="mono">{(archivo.size / 1024 / 1024).toFixed(1)} MB</span>}</div>
  </section>;
}

'use client';

import { useState } from 'react';

/** Una petición explícita; preparar el plan sigue decidiendo qué se puede construir. */
export function ConfigurarCamaraPCB({ ocupado, aplicar }: { ocupado: boolean; aplicar: (idea: string) => void }) {
  const [modulo, setModulo] = useState('CM4');
  return <details className="camera-request"><summary>Preparar una portadora de cámara</summary><div className="camera-request__body">
    <p>Selecciona el Compute Module. Este primer caso conserva el bloque CSI de su placa IO de referencia.</p>
    <div className="lab-form-grid"><label className="pq-field"><span>Compute Module</span><select className="pq-input" disabled={ocupado} value={modulo} onChange={e => setModulo(e.target.value)}><option value="CM4">Raspberry Pi CM4 · CM4 IO</option><option value="CM5">Raspberry Pi CM5 · CM5 IO</option></select></label><label className="pq-field"><span>Cámara exacta disponible</span><select className="pq-input" disabled={ocupado} defaultValue="camera-module-3-standard"><option value="camera-module-3-standard">Camera Module 3 Standard · IMX708</option></select></label></div>
    <p className="mono">1 cámara · CSI CAM0 · Standard-Mini · 160 × 100 mm · {modulo === 'CM4' ? '12 V DC / jumpers J6' : 'USB-C 5 V'}</p>
    <p className="pq-hint">El plan comprobará selección, pinout y alimentación. Ruteo, esquema, funcionamiento de la cámara y espacio del cable se muestran con su cobertura real.</p>
    <button className="pq-btn" type="button" disabled={ocupado} onClick={() => aplicar(`Quiero una portadora Raspberry Pi ${modulo} para una Camera Module 3 Standard IMX708, una cámara por CSI CAM0 con cable Raspberry Pi Standard-Mini, de 160 × 100 mm. Conserva el bloque CSI de la placa IO oficial. Alimentación ${modulo === 'CM4' ? '12 V DC; J6 con dos jumpers CAM0 pendientes de montaje' : 'USB-C 5 V'}. El espacio para el cable y la altura de carcasa están por definir.`)}>Usar esta configuración en mi idea</button>
  </div></details>;
}

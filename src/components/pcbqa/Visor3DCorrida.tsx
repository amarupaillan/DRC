'use client';

import { useEffect, useState } from 'react';
import { Visor3D, type Seleccion3D } from './placa3d/Visor3D';

/** Vista 3D de una corrida real: trae la copia del .kicad_pcb que recibió el motor y la convierte en el navegador. */
export function Visor3DCorrida({ runId, ...seleccion }: { runId: string } & Seleccion3D) {
  const [r, setR] = useState<{ runId: string; archivo: File | null; error: string | null; hash?: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/pcbqa/board?runId=${encodeURIComponent(runId)}&formato=kicad`, { cache: 'no-store' })
      .then(async (x) => {
        if (!x.ok) throw new Error(`El servidor respondió ${x.status}.`);
        const texto = await x.text();
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
        const hash = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
        if (vivo) setR({ runId, archivo: new File([texto], `${runId}.kicad_pcb`, { type: 'text/plain' }), hash, error: null });
      })
      .catch((e: unknown) => { if (vivo) setR({ runId, archivo: null, error: e instanceof Error ? e.message : String(e) }); });
    return () => { vivo = false; };
  }, [runId]);
  if (!r || r.runId !== runId) return <p className="pq-empty" aria-busy="true">Trayendo la placa de la corrida…</p>;
  if (!r.archivo) return <p className="pq-empty" role="alert">No se pudo traer la placa para la vista 3D. {r.error}</p>;
  return <Visor3D key={runId} fuente={{ archivo: r.archivo, modelosUrl: `/pcbqa/modelos?runId=${encodeURIComponent(runId)}`, boardHash: r.hash }} {...seleccion} />;
}

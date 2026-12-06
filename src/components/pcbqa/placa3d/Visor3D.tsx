'use client';

import dynamic from 'next/dynamic';

export type { FuentePlaca, Seleccion3D } from './VisorPlaca3D';

/** three.js y el conversor solo se descargan cuando alguien abre una vista 3D. */
export const Visor3D = dynamic(() => import('./VisorPlaca3D').then((m) => m.VisorPlaca3D), {
  ssr: false,
  loading: () => <p className="pq-empty" aria-busy="true">Cargando el visor 3D…</p>,
});

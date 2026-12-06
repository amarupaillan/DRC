/** Íconos de trazo de 1,5 px en una caja de 20. Monocromos: heredan currentColor. Sin emoji. */
import type { ReactNode } from 'react';

const Svg = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const IconoRevision = () => <Svg><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M7 4v12M3 9h4M3 12h4" /><circle cx="12" cy="10" r="1.6" /></Svg>;
export const IconoPropuesta = () => <Svg><path d="M4 15.5 4.6 12l7.7-7.7a1.6 1.6 0 0 1 2.3 0l1.1 1.1a1.6 1.6 0 0 1 0 2.3L8 15.4z" /><path d="M11 5.5 14.5 9" /></Svg>;
export const IconoComparar = () => <Svg><rect x="2.5" y="4" width="6" height="12" rx="1.5" /><rect x="11.5" y="4" width="6" height="12" rx="1.5" /><path d="M8.5 10h3" /></Svg>;
export const IconoDecisiones = () => <Svg><path d="M5 10.5 8.2 13.5 15 6.5" /><rect x="2.5" y="2.5" width="15" height="15" rx="3" /></Svg>;
export const IconoSubir = () => <Svg><path d="M10 13V4M6.5 7.5 10 4l3.5 3.5" /><path d="M3.5 13v1.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V13" /></Svg>;
export const IconoMarco = () => <Svg><rect x="3" y="3" width="5.5" height="5.5" rx="1.2" /><rect x="11.5" y="3" width="5.5" height="5.5" rx="1.2" /><rect x="3" y="11.5" width="5.5" height="5.5" rx="1.2" /><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.2" /></Svg>;

export const IconoChat = () => <Svg><path d="M4 14.5V6a2.5 2.5 0 0 1 2.5-2.5h7A2.5 2.5 0 0 1 16 6v5a2.5 2.5 0 0 1-2.5 2.5H7.5L4 16.5z" /><path d="M7.5 8h5M7.5 10.5h3" /></Svg>;
export const IconoEnviar = () => <Svg size={18}><path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9" /></Svg>;
export const IconoCerrar = () => <Svg size={18}><path d="M5 5l10 10M15 5 5 15" /></Svg>;
export const IconoAdjuntar = () => <Svg size={16}><path d="M13.5 9.5 9 14a3.2 3.2 0 0 1-4.5-4.5l5.3-5.3a2.1 2.1 0 0 1 3 3L7.6 12.4a1 1 0 0 1-1.5-1.5L10.5 6.5" /></Svg>;
export const IconoPlaca = () => <Svg size={16}><circle cx="10" cy="10" r="2.2" /><circle cx="10" cy="10" r="6.5" /></Svg>;
export const IconoFijar = () => <Svg size={16}><path d="M7.5 3.5h5l-.8 4.2 2.3 2.3H6l2.3-2.3z" /><path d="M10 10v6.5" /></Svg>;
export const IconoFlecha = () => <Svg size={16}><path d="M4 10h11M11 6l4 4-4 4" /></Svg>;
export const IconoDetalles = () => <Svg><circle cx="10" cy="10" r="7" /><path d="M10 9v4.5M10 6.5v.01" /></Svg>;
export const IconoEditar = () => <Svg><path d="M3.5 6.5h13M3.5 13.5h13" /><circle cx="7" cy="6.5" r="1.8" /><circle cx="13" cy="13.5" r="1.8" /></Svg>;
export const IconoMas = () => <Svg size={18}><path d="M10 4.5v11M4.5 10h11" /></Svg>;
export const IconoContexto = () => <Svg><rect x="4" y="2.5" width="12" height="15" rx="2" /><path d="M7.5 7h5M7.5 10h5M7.5 13h2.5" /><path d="M8 2.5v1.5h4V2.5" /></Svg>;
/** Menos piezas: tres bloques que se reducen a uno. */
export const IconoSimplificar = () => <Svg><rect x="2.5" y="4" width="4" height="4" rx="1" /><rect x="2.5" y="12" width="4" height="4" rx="1" /><path d="M6.5 6h2.5a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 9 14H6.5M10.5 10h2" /><rect x="12.5" y="7.5" width="5" height="5" rx="1.2" /></Svg>;
/** Crear una PCB desde un prompt: placa con una pista y un trazo de «nuevo». */
export const IconoCrearPcb = () => <Svg><rect x="2.5" y="5" width="11" height="11" rx="2" /><path d="M5.5 13h2.2l2.3-2.3V8" /><circle cx="10" cy="7.2" r="0.9" /><path d="M16 2.5v4.5M13.75 4.75h4.5" /></Svg>;
export const IconoDeshacer = () => <Svg size={18}><path d="M7.5 4.5 4 8l3.5 3.5" /><path d="M4 8h7.5a4.5 4.5 0 0 1 0 9H9" /></Svg>;
export const IconoRehacer = () => <Svg size={18}><path d="M12.5 4.5 16 8l-3.5 3.5" /><path d="M16 8H8.5a4.5 4.5 0 0 0 0 9H11" /></Svg>;

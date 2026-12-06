/**
 * Política de framing del panel (issue #47). El panel tiene acciones humanas de autorización,
 * así que ninguna otra página lo puede incluir en un marco. La landing no lo incrusta: `/panel`
 * redirige al panel. Las usan `next.config.ts` (toda respuesta de Next) y `src/proxy.ts` (el 401,
 * que no pasa por las cabeceras de next.config).
 */
export const CABECERAS_MARCO: ReadonlyArray<{ key: string; value: string }> = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
];

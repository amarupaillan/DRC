/**
 * Acceso al panel publicado. Si el servidor define PANEL_USUARIO y PANEL_CLAVE (en Vercel),
 * toda página y ruta pide usuario y clave (HTTP Basic). En local, sin esas variables, no cambia nada.
 */
import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { CABECERAS_MARCO } from '@/marco/cabeceras';

function igual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

export function proxy(request: NextRequest) {
  const usuario = process.env.PANEL_USUARIO?.trim();
  const clave = process.env.PANEL_CLAVE?.trim();
  if (!usuario || !clave) return NextResponse.next();

  const m = /^Basic\s+(.+)$/i.exec(request.headers.get('authorization') ?? '');
  if (m) {
    const texto = Buffer.from(m[1], 'base64').toString('utf8');
    const i = texto.indexOf(':');
    if (i > 0 && igual(texto.slice(0, i), usuario) && igual(texto.slice(i + 1), clave)) return NextResponse.next();
  }
  return new NextResponse('Acceso restringido. Pide acceso en la web de DRC.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="Panel DRC", charset="UTF-8"',
      'Cache-Control': 'no-store',
      ...Object.fromEntries(CABECERAS_MARCO.map((c) => [c.key, c.value])),
    },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

export function NavegacionPCB({ activa, puedeSalir }: { activa: 'biblioteca' | 'crear' | 'revision' | 'agentes'; puedeSalir?: () => boolean }) {
  const router = useRouter();
  return <nav className="pcb-navigation" aria-label="Espacio de PCB">
    <Link href="/pcbqa/biblioteca" onClick={e => { if (puedeSalir && !puedeSalir()) e.preventDefault(); }} aria-current={activa === 'biblioteca' ? 'page' : undefined}>Biblioteca</Link>
    <Link href="/pcbqa/crear?nueva=1" onClick={e => {
      if (puedeSalir && !puedeSalir()) { e.preventDefault(); return; }
      // Una sesión iniciada aquí puede conservar la misma key de «nueva» tras cambiar la URL.
      // Entrar de nuevo debe comenzar una entrevista, incluso desde esta misma página.
      if (activa === 'crear' && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); router.push(`/pcbqa/crear?nueva=1&inicio=${Date.now().toString(36)}`); }
    }} aria-current={activa === 'crear' ? 'page' : undefined}>Crear PCB</Link>
    <Link href="/pcbqa/agentes" onClick={e => { if (puedeSalir && !puedeSalir()) e.preventDefault(); }} aria-current={activa === 'agentes' ? 'page' : undefined}>Chat y agentes</Link>
    <Link href="/pcbqa" onClick={e => { if (puedeSalir && !puedeSalir()) e.preventDefault(); }} aria-current={activa === 'revision' ? 'page' : undefined}>Revisar PCB</Link>
  </nav>;
}

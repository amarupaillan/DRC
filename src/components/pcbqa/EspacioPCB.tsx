import Link from 'next/link';
import type { ReactNode } from 'react';
import { FondoVivo } from './FondoVivo';
import { NavegacionPCB } from './NavegacionPCB';
import './panel.css';
import './estudio.css';
import './biblioteca.css';

/** Biblioteca y creación comparten la misma superficie y navegación de Estudio. */
export function EspacioPCB({ children, activa, descripcion, destino, className = '' }: {
  children: ReactNode;
  activa: 'biblioteca' | 'crear' | 'revision';
  descripcion: string;
  destino: string;
  className?: string;
}) {
  return <div className={`dx dx-space ${className}`}>
    <FondoVivo />
    <a className="dx-skip" href={`#${destino}`}>Saltar al contenido</a>
    <header className="dx-top">
      <Link href="/" className="dx-marca">DRC</Link>
      <NavegacionPCB activa={activa} />
      <span className="dx-top__producto">{descripcion}</span>
    </header>
    {children}
  </div>;
}

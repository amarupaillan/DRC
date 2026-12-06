import Link from 'next/link';
import { EstudioDiseno } from '@/components/pcbqa/EstudioDiseno';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const metadata = { title: 'PCB QA · crear y evaluar' };
export default function PaginaCrear() {
  return <><header className="bar lab-bar"><span className="bar__name">PCB QA</span><span className="bar__sep">/</span><span>Crear y evaluar</span>
    <nav className="bar__nav" aria-label="Secciones"><Link href="/">Marco</Link><Link href="/pcbqa">Revisiones y Raspberry</Link><Link href="/pcbqa/crear" aria-current="page">Crear PCB</Link></nav>
    <div className="bar__meta mono">diseño local · v2</div></header><EstudioDiseno /></>;
}

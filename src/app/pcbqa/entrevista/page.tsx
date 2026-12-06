import { redirect } from 'next/navigation';

/** La entrevista vive ahora en el panel, como vista 01 · Contexto. Esta ruta queda para los enlaces viejos. */
export default function PaginaEntrevista() {
  redirect('/pcbqa#contexto');
}

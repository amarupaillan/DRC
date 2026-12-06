'use client';

import { useEffect, useMemo, useState } from 'react';
import type { FichasHuellas } from '../../../plataforma/src/diseno/clasificar-huellas';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';
import { useCorreccionesHuellas } from './useCorreccionesHuellas';

type Cara = 'todas' | 'frente' | 'reverso';
type Preferencias = {
  niveles: Record<string, number>;
  capaSolo: string | null;
  cara: Cara;
  seleccionado: string | null;
};
const INICIO: Preferencias = { niveles: {}, capaSolo: null, cara: 'todas', seleccionado: null };

type Carga = {
  clave: string;
  inventario: (InventarioPlaca & { clasificacion?: FichasHuellas }) | null;
  error?: string;
};

export function useExploradorPlaca(runId: string | null, ref: string | null, projectId?: string, boardHash?: string) {
  const clave = runId ? `runId=${encodeURIComponent(runId)}` : ref ? `ref=${encodeURIComponent(ref)}` : null;
  const [carga, setCarga] = useState<Carga | null>(null);
  const [preferencias, setPreferencias] = useState<Record<string, Preferencias>>({});
  const activa = clave && carga?.clave === clave ? carga : null;
  const placa = activa?.inventario ?? null;
  const controles = (clave && preferencias[clave]) || INICIO;
  const clasificador = useCorreccionesHuellas(runId && projectId ? `proyecto:${projectId}` : clave,
    placa?.clasificacion, boardHash ?? clave);

  useEffect(() => {
    if (!clave) return;
    const controller = new AbortController();
    fetch(`/api/pcbqa/inventario?${clave}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (respuesta) => {
        const datos = await respuesta.json() as { inventario?: Carga['inventario']; error?: string };
        if (!respuesta.ok || !datos.inventario) throw new Error(datos.error ?? 'El inventario no está disponible.');
        if (!controller.signal.aborted) setCarga({ clave, inventario: datos.inventario });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setCarga({ clave, inventario: null, error: error instanceof Error ? error.message : String(error) });
      });
    return () => controller.abort();
  }, [clave]);

  const nivelesEfectivos = useMemo(() =>
    placa ? Object.fromEntries(placa.capas.map(({ nombre }) => {
      const caraOculta = (controles.cara === 'frente' && nombre.startsWith('B.'))
        || (controles.cara === 'reverso' && nombre.startsWith('F.'));
      const nivel = controles.capaSolo
        ? Number(nombre === controles.capaSolo)
        : caraOculta ? 0 : controles.niveles[nombre] ?? 1;
      return [nombre, nivel];
    })) : undefined,
  [placa, controles]);

  function modificar(actualizar: (actual: Preferencias) => Preferencias) {
    if (!clave) return;
    setPreferencias((actual) => ({ ...actual, [clave]: actualizar(actual[clave] ?? INICIO) }));
  }

  return {
    clave, placa, error: activa?.error, cargando: !!clave && !activa, controles, nivelesEfectivos, ...clasificador,
    ponerNivel: (capa: string, nivel: number) => modificar((actual) => ({
      ...actual, niveles: { ...actual.niveles, [capa]: nivel },
    })),
    ponerSolo: (capaSolo: string | null) => modificar((actual) => ({ ...actual, capaSolo })),
    ponerCara: (cara: Cara) => modificar((actual) => ({ ...actual, cara })),
    seleccionar: (seleccionado: string | null) => modificar((actual) => ({ ...actual, seleccionado })),
    seleccionarEnRevision: (revisionId: string, seleccionado: string) => {
      const destino = `runId=${encodeURIComponent(revisionId)}`;
      setPreferencias((actual) => ({ ...actual, [destino]: { ...controles, seleccionado } }));
    },
  };
}

'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { aplicarCorreccion, normalizarRol, ROLES_HUELLA, type CorreccionHuella, type FichasHuellas, type RolHuella }
  from '../../../plataforma/src/diseno/clasificar-huellas';
import { NOMBRE_ROL, type CorreccionClasificacion } from '../../../plataforma/src/kicad/clasificacion';

const CAMBIO = 'pcbqa:correccion-huella';
const VACIO = '{}';

function suscribir(cambio: () => void) {
  window.addEventListener(CAMBIO, cambio);
  window.addEventListener('storage', cambio);
  return () => {
    window.removeEventListener(CAMBIO, cambio);
    window.removeEventListener('storage', cambio);
  };
}

function leer(clave: string) {
  try { return window.localStorage.getItem(clave) ?? VACIO; }
  catch { return VACIO; }
}

function entradas(texto: string): [string, unknown][] {
  try {
    const valor = JSON.parse(texto);
    return valor && typeof valor === 'object' && !Array.isArray(valor) ? Object.entries(valor) : [];
  } catch { return []; }
}

function interpretar(texto: string) {
  return new Map(entradas(texto).filter((entrada): entrada is [string, CorreccionHuella | null] => {
    const c = entrada[1] as CorreccionHuella | null;
    return c === null || (!!c && typeof c.motivo === 'string' && typeof c.revisionEvidencia === 'string'
      && (c.rol === null || Object.hasOwn(ROLES_HUELLA, c.rol)));
  }));
}

export function useCorreccionesHuellas(ambito: string | null, fichas: FichasHuellas | undefined, revision: string | null) {
  const clave = `pcbqa:roles:v1:${ambito ?? ''}`;
  const texto = useSyncExternalStore(suscribir, () => ambito ? leer(clave) : VACIO, () => VACIO);
  const textoPrevio = useSyncExternalStore(suscribir, () => revision ? leer(`drc:clasificacion:v1:${revision}`) : VACIO, () => VACIO);
  const correcciones = useMemo(() => {
    const actuales = interpretar(texto);
    for (const [id, valor] of entradas(textoPrevio)) {
      const anterior = valor as CorreccionClasificacion | null;
      if (actuales.has(id) || !fichas?.[id] || !anterior || typeof anterior.motivo !== 'string'
          || !Object.hasOwn(NOMBRE_ROL, anterior.rol)) continue;
      actuales.set(id, { ...anterior, rol: normalizarRol(anterior.rol), revisionEvidencia: fichas[id].revisionEvidencia });
    }
    return Object.fromEntries([...actuales].filter((entrada): entrada is [string, CorreccionHuella] => entrada[1] !== null));
  }, [texto, textoPrevio, fichas]);
  const clasificacion = useMemo(() => fichas && Object.fromEntries(Object.entries(fichas).map(([id, ficha]) => [
    id, Object.hasOwn(correcciones, id) ? aplicarCorreccion(ficha, correcciones[id]) : ficha,
  ])), [fichas, correcciones]);

  function corregir(id: string, contenido: { rol: RolHuella | null; motivo: string } | null) {
    if (!ambito || !fichas || !Object.hasOwn(fichas, id)) return false;
    const actuales = interpretar(leer(clave));
    actuales.set(id, contenido ? { ...contenido, revisionEvidencia: fichas[id].revisionEvidencia } : null);
    try {
      window.localStorage.setItem(clave, JSON.stringify(Object.fromEntries(actuales)));
      window.dispatchEvent(new Event(CAMBIO));
      return true;
    } catch { return false; }
  }

  return { clasificacion, correcciones, corregir };
}

'use client';

import { useId, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';
import {
  clasificarInventario, NOMBRE_CONFIANZA, NOMBRE_ROL,
  type ClasificacionComponente, type CorreccionClasificacion, type RolComponente,
} from '../../../plataforma/src/kicad/clasificacion';
import './capas-explorador.css';

type Cara = 'todas' | 'frente' | 'reverso';

interface PanelCapasProps {
  inventario: InventarioPlaca;
  niveles: Readonly<Record<string, number>>;
  onNivel: (capa: string, nivel: number) => void;
  capaSolo: string | null;
  onSolo: (capa: string | null) => void;
  cara: Cara;
  onCara: (cara: Cara) => void;
  seleccionado: string | null;
  onSeleccion: (id: string) => void;
  claveRevision?: string;
}

const caras = [
  { id: 'todas', nombre: 'Ambas' },
  { id: 'frente', nombre: 'Frente' },
  { id: 'reverso', nombre: 'Reverso' },
] as const;

const ORIGEN = { humano: 'Corrección humana', inferido: 'Inferido', desconocido: 'Desconocido' } as const;
const FUENTES = { humana: 'Motivo', hoja: 'Hoja declarada', huella: 'Huella', valor: 'Valor declarado', pines: 'Pines', topologia: 'Topología' } as const;
const EVENTO_CORRECCIONES = 'drc-clasificacion-actualizada';
const normalizarBusqueda = (texto: string) => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function suscribirCorrecciones(aviso: () => void) {
  window.addEventListener('storage', aviso);
  window.addEventListener(EVENTO_CORRECCIONES, aviso);
  return () => {
    window.removeEventListener('storage', aviso);
    window.removeEventListener(EVENTO_CORRECCIONES, aviso);
  };
}

function leerCorrecciones(clave: string | null): string {
  try { return clave ? window.localStorage.getItem(clave) ?? '{}' : '{}'; }
  catch { return '{}'; }
}

function interpretarCorrecciones(serial: string): Record<string, CorreccionClasificacion> {
  try {
    const datos: unknown = JSON.parse(serial);
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return {};
    return Object.fromEntries(Object.entries(datos).filter(([, entrada]) =>
      entrada && typeof entrada.rol === 'string' && Object.hasOwn(NOMBRE_ROL, entrada.rol) && typeof entrada.motivo === 'string',
    ));
  } catch {
    return {};
  }
}

function CorreccionHumana({ ficha, guardar }: {
  ficha: ClasificacionComponente;
  guardar: (correccion: CorreccionClasificacion | null) => boolean;
}) {
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState(false);
  function guardarFormulario(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const motivo = String(datos.get('motivo') ?? '').trim();
    if (!motivo) {
      setError('Escribe el motivo de la corrección.');
      return;
    }
    const guardado = guardar({ rol: datos.get('rol') as RolComponente, motivo });
    setError(guardado ? '' : 'No se pudo guardar la corrección en este navegador.');
    if (guardado) setAbierto(false);
  }
  return <>
    <button type="button" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>Corregir función</button>
    {abierto && <form className="capas-explorador__correccion" onSubmit={guardarFormulario}>
      <label>Función<select name="rol" defaultValue={ficha.rol}>
        {Object.entries(NOMBRE_ROL).map(([rol, nombre]) => <option value={rol} key={rol}>{nombre}</option>)}
      </select></label>
      <label>Motivo<input name="motivo" required maxLength={240} autoComplete="off" /></label>
      <button type="submit">Guardar en este navegador</button>
      {ficha.origen === 'humano' && <button type="button" onClick={() => {
        const guardado = guardar(null);
        setError(guardado ? '' : 'No se pudo guardar la corrección en este navegador.');
        if (guardado) setAbierto(false);
      }}>Restablecer inferencia</button>}
    </form>}
    {error && <p role="alert">{error}</p>}
  </>;
}

export function PanelCapas({ inventario, niveles, onNivel, capaSolo, onSolo, cara, onCara, seleccionado, onSeleccion, claveRevision }: PanelCapasProps) {
  const id = useId();
  const [filtro, setFiltro] = useState('');
  const [seccion, setSeccion] = useState<'capas' | 'componentes'>('capas');
  const consulta = normalizarBusqueda(filtro.trim());
  const claveCorrecciones = claveRevision ? `drc:clasificacion:v1:${claveRevision}` : null;
  const correccionesSerializadas = useSyncExternalStore(suscribirCorrecciones, () => leerCorrecciones(claveCorrecciones), () => '{}');
  const fichas = useMemo(() => clasificarInventario(inventario, interpretarCorrecciones(correccionesSerializadas)), [inventario, correccionesSerializadas]);
  const pendientes = [...fichas.values()].filter((ficha) => ficha.rol === 'desconocido').length;
  const componentes = useMemo(() => inventario.componentes.map((componente) => ({
    componente,
    redes: [...new Set(componente.pads.flatMap((p) => p.red ? [p.red] : []))],
  })), [inventario]);
  const filtrados = componentes.filter(({ componente, redes }) => {
    const ficha = fichas.get(componente.id);
    return [componente.referencia, componente.valor, componente.huella, ficha?.bloque,
      ficha && NOMBRE_ROL[ficha.rol], ficha && NOMBRE_CONFIANZA[ficha.confianza],
      ...(ficha?.secundarios.map((rol) => NOMBRE_ROL[rol]) ?? []), ...redes]
      .some((dato) => dato && normalizarBusqueda(dato).includes(consulta));
  });
  const activo = componentes.find(({ componente }) => componente.id === seleccionado)?.componente;
  const fichaActiva = activo ? fichas.get(activo.id) : undefined;

  function guardarCorreccion(idComponente: string, correccion: CorreccionClasificacion | null) {
    if (!claveCorrecciones) return false;
    const nuevas = interpretarCorrecciones(leerCorrecciones(claveCorrecciones));
    const entradas = Object.entries(nuevas).filter(([idPieza]) => idComponente !== idPieza);
    if (correccion) entradas.push([idComponente, correccion]);
    try {
      window.localStorage.setItem(claveCorrecciones, JSON.stringify(Object.fromEntries(entradas)));
      window.dispatchEvent(new Event(EVENTO_CORRECCIONES));
      return true;
    } catch {
      return false;
    }
  }

  return (
    <section className="dx-card capas-explorador" aria-labelledby={`${id}-titulo`}>
      <div className="capas-explorador__cabecera">
        <h2 id={`${id}-titulo`}>Capas y componentes</h2>
        <span className="mono">{inventario.capas.length} capas</span>
      </div>
      <div className="capas-explorador__modos" role="group" aria-label="Sección del explorador">
        <button type="button" aria-pressed={seccion === 'capas'} onClick={() => setSeccion('capas')}>Capas</button>
        <button type="button" aria-pressed={seccion === 'componentes'} onClick={() => setSeccion('componentes')}>Componentes</button>
      </div>
      {seccion === 'capas' ? <>
        <div className="capas-explorador__opciones">
          <div className="capas-explorador__modos" role="group" aria-label="Cara de la placa">
            {caras.map(({ id, nombre }) => (
              <button type="button" key={id} aria-pressed={cara === id} onClick={() => onCara(id)}>{nombre}</button>
            ))}
          </div>
          {capaSolo && <button className="capas-explorador__solo" type="button" onClick={() => onSolo(null)}>Quitar aislamiento</button>}
        </div>
        {inventario.capas.length ? (
          <ul className="capas-explorador__lista" aria-label="Capas declaradas">
            {inventario.capas.map((capa) => {
              const nivel = niveles[capa.nombre] ?? 1;
              const nombre = capa.alias && capa.alias !== capa.nombre ? `${capa.nombre} · ${capa.alias}` : capa.nombre;
              return (
                <li key={capa.id} className="capas-explorador__capa" data-aislada={capaSolo === capa.nombre || undefined}>
                  <label title={nombre}>
                    <input type="checkbox" checked={nivel > 0} onChange={(e) => onNivel(capa.nombre, e.target.checked ? 1 : 0)} />
                    <span className="mono">{nombre}</span>
                  </label>
                  <input type="range" min={0} max={100} step={10} value={Math.round(nivel * 100)}
                    aria-label={`Opacidad de ${nombre}`} aria-valuetext={`${Math.round(nivel * 100)} %`}
                    onChange={(e) => onNivel(capa.nombre, e.target.valueAsNumber / 100)} />
                  <button className="capas-explorador__solo" type="button" aria-label={`Aislar ${nombre}`}
                    aria-pressed={capaSolo === capa.nombre} onClick={() => onSolo(capaSolo === capa.nombre ? null : capa.nombre)}>Solo</button>
                </li>
              );
            })}
          </ul>
        ) : <p className="capas-explorador__nota">La placa no declara capas.</p>}
      </> : <>
        <label className="capas-explorador__filtro">
          <span>Buscar por pieza, red, función o confianza</span>
          <input type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Referencia, función o red" />
        </label>
        {pendientes > 0 && <button className="capas-explorador__pendientes" type="button"
          onClick={() => setFiltro(NOMBRE_ROL.desconocido)}>{pendientes} por clasificar</button>}
        {activo && fichaActiva && <div className="capas-explorador__inspector" aria-label="Componente seleccionado">
          <strong className="mono">{activo.referencia || activo.huella || 'Huella sin referencia'}</strong>
          {activo.valor && <span>{activo.valor}</span>}
          <p>{NOMBRE_ROL[fichaActiva.rol]} · {ORIGEN[fichaActiva.origen]} · Confianza {NOMBRE_CONFIANZA[fichaActiva.confianza].toLowerCase()}</p>
          {fichaActiva.secundarios.length > 0 && <p>Funciones secundarias: {fichaActiva.secundarios.map((rol) => NOMBRE_ROL[rol]).join(', ')}</p>}
          <p>{fichaActiva.bloque ?? 'Sin hoja declarada'} · {activo.capa ?? 'Capa sin declarar'} · {activo.pads.length} pads</p>
          {fichaActiva.evidencia.length > 0 && <details>
            <summary>Ver evidencia de la función</summary>
            <ul>{fichaActiva.evidencia.map(({ fuente, detalle }) => <li key={fuente}>{FUENTES[fuente]} · {detalle}</li>)}</ul>
          </details>}
          {claveCorrecciones && <CorreccionHumana key={`${claveCorrecciones}:${activo.id}`} ficha={fichaActiva}
            guardar={(correccion) => guardarCorreccion(activo.id, correccion)} />}
          {activo.pads.length > 0 && <details>
            <summary>Ver pads y redes</summary>
            <ul>{activo.pads.map((pad) => <li key={pad.id}><span className="mono">{pad.numero || '—'}</span> {pad.red ?? 'Sin red'}</li>)}</ul>
          </details>}
        </div>}
        {filtrados.length ? <ul className="capas-explorador__lista capas-explorador__piezas" aria-label="Componentes">
          {filtrados.map(({ componente }) => (
            <li key={componente.id}>
              <button type="button" aria-pressed={seleccionado === componente.id} onClick={() => onSeleccion(componente.id)}>
                <span className="mono">{componente.referencia || '—'}</span>
                <span>{componente.valor || componente.huella || 'Sin valor'}</span>
              </button>
            </li>
          ))}
        </ul> : <p className="capas-explorador__nota">{consulta ? 'No hay componentes que coincidan.' : 'La placa no contiene componentes.'}</p>}
      </>}
    </section>
  );
}

'use client';

import { useId, useMemo, useRef, useState } from 'react';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';
import { crearVecindad, indexarGrafo, nombreComponente, nombreHoja, type VistaGrafo } from './grafo-inventario-modelo';
import './grafo-inventario.css';

const POR_PAGINA = 8;
const PLACA: VistaGrafo = { tipo: 'placa' };
const abreviar = (valor: string, max: number) => valor.length > max ? `${valor.slice(0, max - 1)}…` : valor;

function coordenada(i: number, total: number) {
  const izquierda = i % 2 === 0;
  const filas = izquierda ? Math.ceil(total / 2) : Math.floor(total / 2);
  const fila = Math.floor(i / 2);
  return { x: izquierda ? 104 : 536, y: 152 + (fila - (filas - 1) / 2) * 68 };
}

type Props = {
  inventario: InventarioPlaca;
  seleccionado: string | null;
  onSeleccion: (id: string) => void;
};

export function GrafoInventario({ inventario, seleccionado, onSeleccion }: Props) {
  const uid = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const indice = useMemo(() => indexarGrafo(inventario), [inventario]);
  const seleccionValida = seleccionado && indice.componentes.has(seleccionado) ? seleccionado : null;
  const [navegacion, setNavegacion] = useState<{ seleccion: string | null; vista: VistaGrafo }>({
    seleccion: seleccionValida, vista: seleccionValida ? { tipo: 'componente', id: seleccionValida } : PLACA,
  });
  // Un cambio desde el visor o el inventario abre el mismo componente sin robar el foco.
  const actual = useMemo<VistaGrafo>(() => {
    if (navegacion.seleccion === seleccionValida) return navegacion.vista;
    return seleccionValida ? { tipo: 'componente', id: seleccionValida } : PLACA;
  }, [navegacion, seleccionValida]);
  const claveVista = actual.tipo === 'placa' ? actual.tipo : JSON.stringify([actual.tipo, actual.id]);
  const [filtro, setFiltro] = useState({ clave: '', consulta: '', pagina: 0 });
  const [mostrarGlobales, setMostrarGlobales] = useState(false);
  const busqueda = filtro.clave === claveVista ? filtro.consulta : '';
  const pagina = filtro.clave === claveVista ? filtro.pagina : 0;
  const { nombre, tipo, nodos, globales } = useMemo(
    () => crearVecindad(indice, actual, mostrarGlobales),
    [indice, actual, mostrarGlobales],
  );
  const consulta = busqueda.trim().toLocaleLowerCase('es');
  const filtrados = consulta ? nodos.filter((n) => n.buscar.toLocaleLowerCase('es').includes(consulta)) : nodos;
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, paginas - 1);
  const visibles = filtrados.slice(paginaActual * POR_PAGINA, (paginaActual + 1) * POR_PAGINA);
  const componente = actual.tipo === 'componente' ? indice.componentes.get(actual.id) : undefined;
  const origen = actual.tipo === 'red' && actual.origen ? indice.componentes.get(actual.origen) : undefined;

  function ir(vista: VistaGrafo) {
    const nuevaSeleccion = vista.tipo === 'componente' ? vista.id : seleccionValida;
    setNavegacion({ seleccion: nuevaSeleccion, vista });
    setFiltro({ clave: '', consulta: '', pagina: 0 });
    if (vista.tipo === 'componente') onSeleccion(vista.id);
    requestAnimationFrame(() => titulo.current?.focus());
  }

  return (
    <section className="dx-grafo" aria-labelledby={`${uid}-titulo`}>
      {actual.tipo !== 'placa' && (
        <nav className="dx-grafo__ruta" aria-label="Ruta del grafo">
          <button type="button" onClick={() => ir(PLACA)}>Hojas de la placa</button>
          {componente && <button type="button" onClick={() => ir({ tipo: 'hoja', id: componente.hoja || '' })}>
            {nombreHoja(componente.hoja || '')}
          </button>}
          {origen && <button type="button" onClick={() => ir({ tipo: 'componente', id: origen.id })}>
            Volver a {nombreComponente(origen)}
          </button>}
        </nav>
      )}
      <div className="dx-grafo__cabecera">
        <div>
          <p className="dx-grafo__tipo mono">{tipo}</p>
          <h3 id={`${uid}-titulo`} ref={titulo} tabIndex={-1}>{nombre}</h3>
        </div>
        <div className="dx-grafo__filtros">
          <label htmlFor={`${uid}-buscar`}>Buscar en esta vista</label>
          <input id={`${uid}-buscar`} type="search" value={busqueda} placeholder="Referencia o red"
            onChange={(event) => setFiltro({ clave: claveVista, consulta: event.target.value, pagina: 0 })} />
          {actual.tipo === 'componente' && <label className="dx-grafo__check">
            <input type="checkbox" checked={mostrarGlobales} onChange={(event) => setMostrarGlobales(event.target.checked)} />
            Mostrar redes de alimentación y masa{globales > 0 ? ` (${globales} ocultas)` : ''}
          </label>}
        </div>
      </div>
      {nodos.length > 0 ? (
        <>
          <svg className="dx-grafo__lienzo" viewBox="0 0 640 304" role="group" aria-label="Conexiones de la vista actual">
            {visibles.map((nodo, i) => {
              const { x, y } = coordenada(i, visibles.length);
              return <path key={nodo.vista.id} className="dx-grafo__arista" d={`M320 152 C${x} 152 320 ${y} ${x} ${y}`} />;
            })}
            <g className="dx-grafo__centro" transform="translate(320 152)">
              <rect x={-74} y={-27} width={148} height={54} rx={12} />
              <text y={-3}>{abreviar(nombre, 19)}</text>
              <text y={15} className="dx-grafo__subtexto">{tipo}</text>
            </g>
            {visibles.map((nodo, i) => {
              const { x, y } = coordenada(i, visibles.length);
              return (
                <g key={nodo.vista.id} className="dx-grafo__nodo" transform={`translate(${x} ${y})`}
                  role="button" tabIndex={0} aria-label={`Abrir ${nodo.nombre}. ${nodo.detalle}`}
                  onClick={() => ir(nodo.vista)} onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      ir(nodo.vista);
                    }
                  }}>
                  <title>{nodo.nombre} · {nodo.detalle}</title>
                  <rect x={-85} y={-24} width={170} height={48} rx={10} />
                  <text y={-2}>{abreviar(nodo.nombre, 22)}</text>
                  <text y={15} className="dx-grafo__subtexto">{abreviar(nodo.detalle, 26)}</text>
                </g>
              );
            })}
          </svg>
          <div className="dx-grafo__pagina">
            <span aria-live="polite">{filtrados.length === 0
              ? 'Sin coincidencias'
              : `${paginaActual * POR_PAGINA + 1}–${paginaActual * POR_PAGINA + visibles.length} de ${filtrados.length} relaciones`}</span>
            {paginas > 1 && <div className="dx-grafo__paginador">
              <button type="button" disabled={paginaActual === 0} onClick={() =>
                setFiltro({ clave: claveVista, consulta: busqueda, pagina: paginaActual - 1 })}>Anterior</button>
              <button type="button" disabled={paginaActual === paginas - 1} onClick={() =>
                setFiltro({ clave: claveVista, consulta: busqueda, pagina: paginaActual + 1 })}>Siguiente</button>
            </div>}
          </div>
          {visibles.length > 0 && <details className="dx-grafo__lista">
            <summary>Lista de relaciones visibles</summary>
            <ul>
              {visibles.map((nodo) => (
                <li key={nodo.vista.id}>
                  <button type="button" onClick={() => ir(nodo.vista)}>
                    <span className="mono">{nodo.nombre}</span>
                    <span>{nodo.detalle}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>}
        </>
      ) : <p className="dx-grafo__vacio">{globales ? 'En esta vista solo hay redes de alimentación o masa ocultas.' : 'Esta vista no tiene relaciones declaradas.'}</p>}
      {componente && <details className="dx-grafo__lista">
        <summary>Pads de {nombreComponente(componente)} ({componente.pads.length})</summary>
        {componente.pads.length ? <ul className="dx-grafo__pads">
          {componente.pads.map((pad) => <li key={pad.id}>
            <span className="mono">Pad {pad.numero || 'sin número'}</span>
            <span>{[pad.funcionPin, pad.red].filter(Boolean).join(' · ') || 'Sin red declarada'}</span>
          </li>)}
        </ul> : <p>Esta huella no tiene pads.</p>}
      </details>}
      <p className="dx-grafo__fuente">Hojas, redes y pads declarados en el archivo KiCad.</p>
    </section>
  );
}

'use client';

import { useId, useMemo, useState } from 'react';
import { ESTADOS_HUELLA, ROLES_HUELLA, type CorreccionHuella, type FichasHuellas }
  from '../../../plataforma/src/diseno/clasificar-huellas';
import type { InventarioPlaca } from '../../../plataforma/src/kicad/inventario';
import { ClasificacionHuella, type GuardarCorreccion } from './ClasificacionHuella';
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
  clasificacion?: FichasHuellas;
  correcciones: Readonly<Record<string, CorreccionHuella>>;
  corregir: (id: string, contenido: Parameters<GuardarCorreccion>[0]) => boolean;
}

const caras = [
  { id: 'todas', nombre: 'Ambas' },
  { id: 'frente', nombre: 'Frente' },
  { id: 'reverso', nombre: 'Reverso' },
] as const;
const normalizarBusqueda = (texto: string) => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function PanelCapas({ inventario, niveles, onNivel, capaSolo, onSolo, cara, onCara, seleccionado, onSeleccion,
  clasificacion, correcciones, corregir }: PanelCapasProps) {
  const id = useId();
  const [filtro, setFiltro] = useState('');
  const [seccion, setSeccion] = useState<'capas' | 'componentes'>('capas');
  const consulta = normalizarBusqueda(filtro.trim());
  const pendientes = Object.values(clasificacion ?? {}).filter((ficha) => ficha.requiereRevision).length;
  const componentes = useMemo(() => inventario.componentes.map((componente) => ({
    componente,
    redes: [...new Set(componente.pads.flatMap((p) => p.red ? [p.red] : []))],
  })), [inventario]);
  const filtrados = componentes.filter(({ componente, redes }) => {
    const ficha = clasificacion?.[componente.id];
    const funciones = ficha?.primaria ? [ficha.primaria, ...ficha.secundarias].map((f) => ROLES_HUELLA[f.rol]) : [];
    return [componente.referencia, componente.valor, componente.huella, ...redes, ...funciones,
      ficha?.bloque?.nombre, ficha && ESTADOS_HUELLA[ficha.estado], ficha?.requiereRevision ? 'Por revisar' : null]
      .some((dato) => dato && normalizarBusqueda(dato).includes(consulta));
  });
  const activo = componentes.find(({ componente }) => componente.id === seleccionado)?.componente;
  const fichaActiva = activo && clasificacion?.[activo.id];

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
          <span>Buscar por referencia, red, función o confianza</span>
          <input type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="p. ej. U1 o protección" />
        </label>
        {pendientes > 0 && <button className="capas-explorador__pendientes" type="button"
          onClick={() => setFiltro('por revisar')}>{pendientes} por revisar</button>}
        {activo && <div className="capas-explorador__inspector" aria-label="Componente seleccionado">
          <strong className="mono">{activo.referencia || activo.huella || 'Huella sin referencia'}</strong>
          {activo.valor && <span>{activo.valor}</span>}
          <p>{activo.capa ?? 'Capa sin declarar'} · {activo.pads.length} pads</p>
          {fichaActiva ? <ClasificacionHuella key={activo.id} ficha={fichaActiva} correccion={correcciones[activo.id]}
            guardar={(datos) => corregir(activo.id, datos)} /> : <p>Clasificación no disponible.</p>}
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

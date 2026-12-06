'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import type { SesionDiseno } from '@/huecos/contexto/diseno';
import type { RevisionProducto } from '@/huecos/contexto/construccion';
import type { GraficaProducto } from '@/huecos/contexto/inspeccion-producto';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import { EstadoHueco, ResultadoCorrida } from '@/marco/marcas';
import { Etiqueta, EtiquetaEjemplo, Severidad } from './etiquetas';
import { IconoCerrar, IconoCrearPcb, IconoFlecha } from './iconos';
import { VisorPlaca } from './VisorPlaca';
import {
  API_DISENO, EJEMPLOS_CREAR, ETIQUETA_PASO, IDEA_MAX, IDEA_MIN, TIEMPO_CREAR_MS,
  cifra, formatoDuracion, fraseResultado, leerConexion, pasoActual, pasosCrear,
  resumirMensajes, sesionDeEstaCorrida, sinRepetir, type Conexion, type EstadoPaso, type Paso, type ResumenSesion,
} from './crear-pcb-modelo';
import './crear-pcb.css';

/**
 * Hoja «Crear PCB» del panel Estudio: un prompt, el plan que sale de él y una copia que KiCad genera,
 * rutea y mide. Pulsar «Crear la PCB» aprueba ese plan. Los motores deciden el resultado; la hoja no
 * declara aprobada ninguna placa. Queda montada siempre: la petición larga sigue aunque se cierre.
 * El aviso hablado y la marca del dock viven en PanelCorridas, fuera de la hoja, para que se oigan
 * y se vean aunque la hoja esté cerrada (onAviso).
 */

export type AvisoCrear = { anuncio: string; enCurso: boolean };

export const HOJA_CREAR = {
  nombre: 'Crear PCB',
  ayuda: 'Describe la placa en una frase. KiCad la genera, la rutea y la mide en una copia.',
  hash: '#crear-pcb',
  icono: <IconoCrearPcb />,
};

type Cierre = { sinHallazgosCad: boolean; bloqueos: string[]; pendientes: string[]; alcance: string };
type Detalle = { revision: RevisionProducto; board: Board | null; grafica: GraficaProducto | null; run: PcbQaRun | null; ercRun: PcbQaRun | null; cierre: Cierre | null };
type Corrida = { inicio: number; idea: string };
type EnPanel = { estado: 'listo'; run: PcbQaRun } | { estado: 'error'; motivo: string };

const describir = (e: unknown) => (e instanceof Error ? e.message : String(e));
const archivo = (productoId: string, clave: string) => `${API_DISENO}?producto=${encodeURIComponent(productoId)}&archivo=${clave}`;
const DESCARGAS = [
  ['placa', 'Placa .kicad_pcb'], ['esquema', 'Esquema .kicad_sch'], ['drc', 'Reporte DRC'], ['bom', 'BOM y conexiones'], ['manifiesto', 'Manifiesto y hashes'],
] as const;

async function leerJson(ruta: string, ms = 15_000) {
  const res = await fetch(ruta, { cache: 'no-store', signal: AbortSignal.timeout(ms) });
  const d = await res.json().catch(() => null);
  if (!res.ok) throw new Error(d?.error ?? `GET ${ruta} respondió ${res.status}.`);
  return d;
}
const leerDetalle = (productoId: string) => leerJson(`${API_DISENO}?producto=${encodeURIComponent(productoId)}`, 30_000) as Promise<Detalle>;
const suave = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** Color del número y del nombre del paso: el mismo tono que su etiqueta. */
const clasePaso = (e: EstadoPaso) => e === 'hecho' ? 'is-done'
  : e === 'fallo' || e === 'bloqueado' || e === 'hallazgos' ? 'is-fallo'
  : e === 'error_motor' || e === 'sin_agente' ? 'is-aviso' : undefined;

function MarcaPaso({ paso }: { paso: Paso }) {
  const e = ETIQUETA_PASO[paso.estado];
  return <Etiqueta tono={e.tono} forma={e.forma} texto={e.texto} />;
}

export function CrearPcb({ activo, onCreada, onAbrir, onCerrar, onAviso }: {
  activo: boolean;
  onCreada: (run: PcbQaRun) => void;
  onAbrir: (run: PcbQaRun) => void;
  onCerrar: () => void;
  onAviso: (aviso: AvisoCrear) => void;
}) {
  const id = useId();
  const [conexion, setConexion] = useState<Conexion | null>(null);
  const [kicad, setKicad] = useState<{ disponible: boolean; version: string | null } | null>(null);
  const [idea, setIdea] = useState('');
  const [corrida, setCorrida] = useState<Corrida | null>(null);
  const [ahora, setAhora] = useState(0);
  const [duracion, setDuracion] = useState<number | null>(null);
  const [sesion, setSesion] = useState<SesionDiseno | null>(null);
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [error, setError] = useState('');
  const [enPanel, setEnPanel] = useState<EnPanel | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [foco, setFoco] = useState<{ destino: 'progreso' | 'resultado'; n: number } | null>(null);
  const [comprobando, setComprobando] = useState(false);
  // La petición se cortó sin respuesta (espera agotada o red): el servidor puede seguir construyendo.
  const [parcial, setParcial] = useState(false);
  // Al terminar, si el foco no se lleva al resultado, la región viva dice el resultado completo.
  const [anunciarResultado, setAnunciarResultado] = useState(false);
  const leida = useRef(false);
  const activoRef = useRef(activo);
  const focoAplicado = useRef<typeof foco>(null);
  const enfocarConexion = useRef(false);
  const raizRef = useRef<HTMLDivElement>(null);
  const conexionRef = useRef<HTMLElement>(null);
  const verRef = useRef<HTMLButtonElement>(null);
  const ticket = useRef(0);
  const sesionId = useRef<string | null>(null);
  const previas = useRef<string[] | null>(null);
  const consultando = useRef(false);
  const progresoRef = useRef<HTMLElement>(null);
  const resultadoRef = useRef<HTMLHeadingElement>(null);

  // Estado de la conexión: una vez, al abrir la hoja por primera vez. En Vercel la ruta responde 404.
  const comprobar = useCallback(() => {
    fetch(API_DISENO, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
      .then(async (r) => {
        const c = leerConexion(r.status, await r.json().catch(() => null));
        setConexion(c);
        setComprobando(false);
        if (c.tipo !== 'local') return;
        // Enlace desde otra hoja: ?idea= precarga el campo, sin enviarlo.
        const pedida = new URLSearchParams(location.search).get('idea');
        if (pedida) setIdea((actual) => actual || pedida.slice(0, IDEA_MAX));
        const salud = await leerJson('/api/pcbqa/health').catch(() => null) as { kicadCli?: { available?: boolean; version?: string | null } } | null;
        if (salud?.kicadCli) setKicad({ disponible: salud.kicadCli.available === true, version: salud.kicadCli.version ?? null });
      })
      .catch((e: unknown) => { setConexion({ tipo: 'error', detalle: `GET ${API_DISENO} no respondió (${describir(e)}).` }); setComprobando(false); });
  }, []);
  const volverAComprobar = () => {
    if (comprobando) return;
    enfocarConexion.current = true;
    setComprobando(true);
    comprobar();
  };
  // Si «Volver a comprobar» desaparece porque ya hay conexión, el foco va a la sección y no se pierde.
  useEffect(() => {
    if (!enfocarConexion.current || comprobando) return;
    enfocarConexion.current = false;
    const a = document.activeElement;
    if (!a || a === document.body) conexionRef.current?.focus({ preventScroll: true });
  }, [conexion, comprobando]);
  useEffect(() => { activoRef.current = activo; }, [activo]);
  useEffect(() => {
    if (!activo || leida.current) return;
    leida.current = true;
    comprobar();
  }, [activo, comprobar]);

  // Reloj visible de la corrida.
  useEffect(() => {
    if (!corrida) return;
    const reloj = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(reloj);
  }, [corrida]);

  // Progreso en vivo: la sesión aparece en la lista apenas el servidor la guarda; sus mensajes y las fases
  // del producto se leen mientras la petición principal sigue abierta.
  useEffect(() => {
    if (!corrida) return;
    const t = ticket.current;
    let vivo = true;
    const consultar = async () => {
      if (consultando.current) return;
      consultando.current = true;
      try {
        if (!sesionId.current && previas.current) {
          const d = await leerJson(API_DISENO) as { sesiones?: ResumenSesion[] };
          const hallada = sesionDeEstaCorrida(d.sesiones ?? [], corrida.idea, corrida.inicio, previas.current);
          if (!vivo || t !== ticket.current) return;
          sesionId.current = hallada;
        }
        if (!sesionId.current) return;
        const d = await leerJson(`${API_DISENO}?id=${encodeURIComponent(sesionId.current)}`) as { sesion: SesionDiseno };
        if (!vivo || t !== ticket.current) return;
        setSesion(d.sesion);
        if (d.sesion.productoId) {
          const p = await leerDetalle(d.sesion.productoId).catch(() => null);
          if (p && vivo && t === ticket.current) setDetalle(p);
        }
      } catch {
        // La petición principal conserva el error y el resultado.
      } finally {
        consultando.current = false;
      }
    };
    const reloj = setInterval(() => { void consultar(); }, 2000);
    return () => { vivo = false; clearInterval(reloj); };
  }, [corrida]);

  // El foco va al progreso al empezar (el botón queda deshabilitado) y al resultado al terminar, una
  // sola vez y solo si la persona seguía en esta hoja (crear() lo decide).
  useEffect(() => {
    if (!foco || !activo || focoAplicado.current === foco) return;
    const el = foco.destino === 'progreso' ? progresoRef.current : resultadoRef.current;
    if (!el) return;
    focoAplicado.current = foco;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ behavior: suave(), block: 'start' });
  }, [foco, activo]);

  const listo = conexion?.tipo === 'local' && kicad?.disponible !== false;
  const texto = idea.trim();
  const valida = texto.length >= IDEA_MIN && texto.length <= IDEA_MAX;

  async function crear(e: FormEvent) {
    e.preventDefault();
    if (corrida || !listo || !valida) return;
    const t = ++ticket.current;
    const inicio = Date.now();
    sesionId.current = null;
    previas.current = null;
    setError(''); setSesion(null); setDetalle(null); setEnPanel(null); setElegido(null); setDuracion(null); setParcial(false); setAnunciarResultado(false);
    setAhora(inicio);
    setCorrida({ inicio, idea: texto });
    setFoco({ destino: 'progreso', n: t });
    // Las sesiones que ya existían no son de esta corrida.
    previas.current = await leerJson(API_DISENO)
      .then((d: { sesiones?: ResumenSesion[] }) => (d.sesiones ?? []).map((s) => s.id))
      .catch(() => []);

    let final: SesionDiseno | null = null;
    let fallo = '';
    // Sin respuesta HTTP completa (espera agotada, red cortada, equipo suspendido) el servidor puede seguir.
    let corte = false;
    try {
      let res: Response;
      try {
        res = await fetch(API_DISENO, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'crear_desde_prompt', idea: texto, autorizarConstruccion: true }),
          signal: AbortSignal.timeout(TIEMPO_CREAR_MS),
        });
      } catch (e) { corte = true; throw e; }
      const d = await res.json().catch(() => null);
      if (res.ok && !d) { corte = true; throw new Error('La respuesta del servidor llegó incompleta'); }
      if (!res.ok || !d?.sesion) throw new Error(d?.error ?? `POST ${API_DISENO} respondió ${res.status}.`);
      final = d.sesion as SesionDiseno;
    } catch (err) {
      const agotada = err instanceof Error && err.name === 'TimeoutError';
      corte = corte || agotada;
      fallo = corte
        ? `${agotada ? 'Se agotó la espera de 20 min.' : `Se cortó la conexión con el servidor (${describir(err).replace(/\.$/, '')}).`} La construcción puede seguir en el servidor. Revisa la sesión guardada antes de reintentar.`
        : describir(err);
      if (sesionId.current) final = await leerJson(`${API_DISENO}?id=${encodeURIComponent(sesionId.current)}`).then((d: { sesion: SesionDiseno }) => d.sesion).catch(() => null);
    }
    let det: Detalle | null = null;
    if (final?.productoId) {
      det = await leerDetalle(final.productoId).catch((err: unknown) => {
        fallo ||= `La PCB se creó, pero no se pudo leer su detalle: ${describir(err)}`;
        return null;
      });
    }
    if (t !== ticket.current) return;
    // El foco va al resultado solo si la persona sigue en esta hoja; si trabaja en otra parte, no se le
    // quita: el resultado se anuncia por la región viva de PanelCorridas.
    const a = document.activeElement;
    const enHoja = activoRef.current && (!a || a === document.body || !!raizRef.current?.contains(a) || a === raizRef.current?.parentElement);
    setSesion(final);
    setDetalle(det);
    setError(fallo);
    setParcial(corte);
    setDuracion(Math.round((Date.now() - inicio) / 1000));
    setCorrida(null);
    setAnunciarResultado(!enHoja);
    if (enHoja) setFoco({ destino: 'resultado', n: t });
  }

  /**
   * La creación ya registró su DRC como corrida del panel (proyecto = sesión, revisión = producto),
   * medida con la biblioteca local del proyecto. Se abre esa misma corrida: no se sube ni se vuelve a
   * medir nada, así que el resultado del panel es el mismo que el del producto.
   */
  function abrirEnPanel() {
    const corridaPanel = detalle?.run;
    if (!corridaPanel) { setEnPanel({ estado: 'error', motivo: 'El DRC de este producto todavía no está registrado. Ábrelo desde el detalle completo.' }); return; }
    setEnPanel({ estado: 'listo', run: corridaPanel });
    onCreada(corridaPanel);
    onAbrir(corridaPanel);
  }
  // Si la hoja sigue abierta (por ejemplo, la persona no quiso descartar un borrador), el botón que
  // desapareció deja el foco en «Ver en el panel». Si la hoja se cerró, PanelCorridas lo devuelve al dock.
  useEffect(() => {
    if (enPanel?.estado !== 'listo') return;
    const a = document.activeElement;
    if (!a || a === document.body) verRef.current?.focus({ preventScroll: true });
  }, [enPanel]);

  // ---- Datos derivados -------------------------------------------------------------
  const revision = detalle?.revision ?? null;
  const pasos = pasosCrear({ enCurso: !!corrida, sesion, fases: revision?.fases ?? null, parcial });
  const actual = pasoActual(pasos);
  const segundos = corrida ? Math.max(0, Math.floor((ahora - corrida.inicio) / 1000)) : 0;
  const run = detalle?.run ?? null;
  const drcCompleto = run?.result === 'findings' || run?.result === 'no_findings';
  const hallazgos = run?.findings ?? [];
  // Lo excluido en el reporte no cuenta en las cifras; se dice cuánto es.
  const vigentes = hallazgos.filter((f) => !f.excluded);
  const excluidos = hallazgos.length - vigentes.length;
  const errores = vigentes.filter((f) => f.severity === 'error').length;
  const avisos = vigentes.filter((f) => f.severity === 'warning').length;
  const erc = detalle?.ercRun ?? null;
  const ercCompleto = erc?.result === 'findings' || erc?.result === 'no_findings';
  const frase = revision ? fraseResultado({
    boardHash: revision.boardHash,
    pistas: detalle?.board ? detalle.board.tracks.length : null,
    drc: run ? { result: run.result, errores, total: vigentes.length, excluidos } : null,
  }) : '';
  const plan = sesion?.plan ?? null;
  const bloqueado = !!plan && (plan.estado === 'bloqueado' || plan.bloqueos.length > 0);
  const terminado = !corrida && duracion !== null;
  const titulo = revision ? (parcial ? `Resultado parcial. ${frase}` : frase)
    : bloqueado ? 'No se construyó nada: el plan quedó bloqueado'
    : parcial ? 'Sin respuesta del servidor' : 'No se creó la PCB';
  // La región viva cambia solo con el paso y cada 30 s, para no anunciar cada segundo. Al terminar, si
  // el foco va al título, solo dice cuánto tardó: el título y su error se leen al recibir el foco.
  const anuncio = corrida
    ? `Creando la PCB. Paso ${Number(actual?.n ?? 1)} de 8: ${actual?.nombre ?? 'Prompt leído'}. ${formatoDuracion(Math.floor(segundos / 30) * 30)} transcurridos.`
    : terminado
      ? `Crear PCB terminó en ${formatoDuracion(duracion ?? 0)}.${anunciarResultado ? ` ${titulo}.${error ? ` ${error}` : ''}`.replace(/\.\./g, '.') : ''}`
      : '';
  useEffect(() => { onAviso({ anuncio, enCurso: !!corrida }); }, [anuncio, corrida, onAviso]);
  const conversacion = sesion ? resumirMensajes(sesion.mensajes, 10) : null;
  const noComprobado = revision ? sinRepetir(
    ...Object.values(revision.fases).map((f) => f.notChecked),
    run?.coverage.notChecked, erc?.coverage.notChecked,
  ) : [];
  const enlaceDetalle = sesion ? `/pcbqa/crear?sesion=${encodeURIComponent(sesion.id)}` : null;

  return (
    <div ref={raizRef} className={`dx-hoja__panel dx-crear${activo ? ' is-on' : ''}`}>
      <header className="dx-hoja__head">
        <div><h2>{HOJA_CREAR.nombre}</h2><p>{HOJA_CREAR.ayuda}</p></div>
        <button type="button" className="dx-icon-btn" onClick={onCerrar} aria-label={`Cerrar ${HOJA_CREAR.nombre}`}><IconoCerrar /></button>
      </header>
      <div className="dx-hoja__cuerpo">
        <div className="dx-crear__cuerpo">
          {/* Conexión: sin servidor local con KiCad no hay formulario activo. */}
          <section ref={conexionRef} tabIndex={-1} className="dx-crear__conexion" aria-label="Conexión">
            {!conexion ? <p className="dx-hoja__vacio" aria-busy="true">Comprobando el servidor local…</p>
            : conexion.tipo !== 'local' ? <>
              <EstadoHueco tipo={conexion.tipo === 'error' ? 'error' : 'sin_conectar'} />
              <p className="dx-crear__texto">{conexion.tipo === 'error' ? `Crear PCB solo funciona en el servidor local con KiCad. ${conexion.detalle}` : conexion.detalle}</p>
              <p className="dx-nota">Aquí no se genera, no se rutea ni se mide nada.</p>
              <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" onClick={volverAComprobar} aria-disabled={comprobando || undefined}><span className="dx-btn__label">{comprobando ? 'Comprobando…' : 'Volver a comprobar'}</span></button>
            </> : <>
              <div className="dx-crear__fila"><EstadoHueco tipo="conectado" /><span className="dx-crear__texto">Servidor local{kicad?.version ? <> · KiCad <span className="mono">{kicad.version}</span></> : ''}</span></div>
              {kicad?.disponible === false && <p className="dx-crear__texto" role="alert">KiCad no está instalado aquí: no se puede generar ni medir.</p>}
              {conexion.agente.disponible
                ? <p className="dx-nota">Agente: <span className="mono">{conexion.agente.etiqueta ?? conexion.agente.modelo ?? 'sin etiqueta'}</span></p>
                : <div className="dx-crear__aviso">
                  <Etiqueta tono="warn" forma="triangulo" texto="AGENTE NO DISPONIBLE" />
                  <p className="dx-crear__texto">{conexion.agente.detalle ?? 'El servidor no dio el motivo.'} El plan se arma solo con el catálogo y el texto del prompt.</p>
                </div>}
            </>}
          </section>

          {conexion?.tipo === 'local' && <form className="dx-crear__form" onSubmit={crear} aria-labelledby={`${id}-titulo-form`}>
            <h3 id={`${id}-titulo-form`} className="dx-crear__h">Tu placa en una frase</h3>
            <label className="dx-crear__campo" htmlFor={`${id}-idea`}>
              <span>Qué debe hacer, para qué y de qué tamaño</span>
            </label>
            <textarea id={`${id}-idea`} className="dx-crear__textarea" value={idea} onChange={(e) => setIdea(e.target.value)}
              rows={4} minLength={IDEA_MIN} maxLength={IDEA_MAX} required readOnly={!!corrida} aria-describedby={`${id}-cuenta`}
              placeholder="Por ejemplo: un termómetro USB de 80 x 55 mm para mi bodega" />
            <p id={`${id}-cuenta`} className="dx-nota">
              <span className="mono">{texto.length}/{IDEA_MAX}</span> caracteres. Mínimo <span className="mono">{IDEA_MIN}</span>. Hoy se construyen dos recetas: termómetro USB y GPS USB.
            </p>
            <div className="dx-crear__ejemplos" role="group" aria-label="Ejemplos que las recetas pueden construir">
              {EJEMPLOS_CREAR.map((ej) => <button key={ej} type="button" className="dx-chip-btn dx-crear__ejemplo" disabled={!!corrida} onClick={() => setIdea(ej)}>{ej}</button>)}
            </div>
            <p id={`${id}-aviso`} className="dx-crear__aprobacion">
              Al pulsar «Crear la PCB» apruebas el plan que salga de este prompt. KiCad genera, rutea y mide una copia. El resultado no aprueba fabricación ni funcionamiento.
            </p>
            <button type="submit" className="dx-btn dx-btn--primary" disabled={!!corrida || !listo || !valida} aria-describedby={`${id}-aviso`}>
              <span className="dx-btn__label">{corrida ? 'Creando y midiendo…' : 'Crear la PCB'}</span><span className="dx-btn__icon"><IconoFlecha /></span>
            </button>
          </form>}

          {(corrida || terminado) && <section ref={progresoRef} tabIndex={-1} className="dx-crear__progreso" aria-labelledby={`${id}-titulo-pasos`}>
            <div className="dx-crear__fila">
              <h3 id={`${id}-titulo-pasos`} className="dx-crear__h">{corrida ? 'En curso' : 'Pasos'}</h3>
              <span className="mono dx-crear__reloj" aria-hidden={!!corrida}>{formatoDuracion(corrida ? segundos : duracion ?? 0)}</span>
            </div>
            <ol className="dx-timeline">
              {pasos.map((p) => <li key={p.n} className={clasePaso(p.estado)} aria-current={p.estado === 'en_curso' ? 'step' : undefined}>
                <span className="dx-timeline__n mono">{p.n}</span>
                <div><b>{p.nombre}</b> <MarcaPaso paso={p} /><p>{p.detalle}</p></div>
                <span className="mono dx-timeline__origen">{p.origen}</span>
              </li>)}
            </ol>
          </section>}

          {terminado && <section className="dx-crear__resultado" aria-labelledby={`${id}-resultado`}>
            {revision ? <>
              <span className="eyebrow">{revision.construccion.tipo === 'producto' ? revision.construccion.receta : revision.construccion.fuente} · <span className="mono">{revision.construccion.anchoMm} × {revision.construccion.altoMm} mm</span></span>
              <h3 id={`${id}-resultado`} ref={resultadoRef} tabIndex={-1} className="dx-crear__titulo" aria-describedby={error ? `${id}-error` : undefined}>{titulo}</h3>
              <div className="dx-crear__marcas">
                {run ? <ResultadoCorrida result={run.result} /> : <Etiqueta tono="neutral" forma="hueco" texto="DRC NO EJECUTADO" />}
                {parcial && <Etiqueta tono="warn" forma="triangulo" texto="PARCIAL" />}
                {revision.isSampleData && <EtiquetaEjemplo />}
              </div>
              <p className="dx-nota">Prototipo de ingeniería. Las cifras salen del archivo KiCad generado y de sus motores; el contorno, del plan. No aprueba fabricación ni funcionamiento.</p>
              {error && <p id={`${id}-error`} className="dx-crear__error">{error}</p>}
              <dl className="dx-crear__cifras">
                <div><dt>Componentes</dt><dd className={detalle?.board ? 'mono' : 'mono is-texto'}>{cifra(detalle?.board?.footprints)}</dd></div>
                <div><dt>Segmentos de pista</dt><dd className={detalle?.board ? 'mono' : 'mono is-texto'}>{cifra(detalle?.board?.tracks.length)}</dd></div>
                <div className={drcCompleto && errores ? 'is-bad' : undefined}><dt>Errores DRC</dt><dd className={drcCompleto ? 'mono' : 'mono is-texto'}>{cifra(drcCompleto ? errores : null)}</dd></div>
                <div className={drcCompleto && avisos ? 'is-warn' : undefined}><dt>Avisos DRC</dt><dd className={drcCompleto ? 'mono' : 'mono is-texto'}>{cifra(drcCompleto ? avisos : null)}</dd></div>
                <div><dt>Entradas ERC</dt><dd className={ercCompleto ? 'mono' : 'mono is-texto'}>{cifra(ercCompleto ? erc?.findings.length : null)}</dd></div>
                <div><dt>Contorno · del plan</dt><dd className="mono is-texto">{revision.construccion.anchoMm} × {revision.construccion.altoMm} mm</dd></div>
              </dl>
              {excluidos > 0 && <p className="dx-nota">Las cifras del DRC no cuentan <span className="mono">{excluidos}</span> {excluidos === 1 ? 'entrada excluida' : 'entradas excluidas'} en el reporte.</p>}
              <div className="dx-crear__placa" aria-label="Vista 2D de la PCB generada" role="region">
                <VisorPlaca key={revision.id} board={detalle?.board ?? null} grafica={detalle?.grafica ?? null} findings={hallazgos}
                  selectedId={elegido} onSelect={(f) => setElegido((s) => (s === f ? null : f))} showReferences />
              </div>
              <p className="dx-nota">Geometría del archivo KiCad generado. No es una imagen de ejemplo.</p>
              {hallazgos.length > 0 && <ul className="dx-crear__hallazgos" aria-label="Hallazgos del DRC del producto">
                {hallazgos.map((f) => <li key={f.findingId}>
                  <button type="button" aria-pressed={elegido === f.findingId} onClick={() => setElegido((s) => (s === f.findingId ? null : f.findingId))}>
                    <Severidad f={f} /><span className="mono">{f.ruleCode}</span><span>{f.message}</span>
                  </button>
                </li>)}
              </ul>}

              <div className="dx-crear__acciones">
                <a className="dx-chip-btn dx-chip-btn--fuerte" href={archivo(sesion!.productoId!, 'proyecto-zip')} download>Descargar el proyecto KiCad (.zip)<IconoFlecha /></a>
                {enlaceDetalle && <a className="dx-btn dx-btn--ghost" href={enlaceDetalle}>Abrir el detalle completo</a>}
              </div>
              <nav className="dx-crear__descargas" aria-label="Más descargas">
                {DESCARGAS.map(([clave, nombre]) => <a key={clave} className="dx-chip-btn" href={archivo(sesion!.productoId!, clave)} download>{nombre}</a>)}
              </nav>

              {revision.boardHash && <section className="dx-crear__panel" aria-labelledby={`${id}-panel`}>
                <h4 id={`${id}-panel`}>Abrir en el panel</h4>
                <p className="dx-crear__texto">
                  Abre el DRC de esta placa como revisión del panel, con el mismo resultado que arriba. Desde ahí funcionan Agente, Simplificar, Editar y Comparar, siempre sobre copias. El producto original no cambia.
                </p>
                {enPanel?.estado === 'listo'
                  ? <div className="dx-crear__fila">
                    <ResultadoCorrida result={enPanel.run.result} />
                    <span className="dx-crear__texto">Revisión <span className="mono">{enPanel.run.revisionId.slice(0, 8)}</span> abierta en el panel.</span>
                    <button ref={verRef} type="button" className="dx-btn dx-btn--glass dx-btn--sm" onClick={() => onAbrir(enPanel.run)}><span className="dx-btn__label">Ver en el panel</span></button>
                  </div>
                  : <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" onClick={abrirEnPanel}>
                    <span className="dx-btn__label">Abrir en el panel</span>
                  </button>}
                {enPanel?.estado === 'error' && <p className="dx-crear__error" role="alert">{enPanel.motivo}</p>}
              </section>}

              {noComprobado.length > 0 && <section aria-labelledby={`${id}-no`}>
                <h4 id={`${id}-no`}>Qué no se comprobó</h4>
                <ul className="dx-reglas">{noComprobado.map((s) => <li key={s}>{s}</li>)}</ul>
                {detalle?.cierre && <>
                  {detalle.cierre.pendientes.length > 0 && <p className="dx-nota">Pendiente de revisión: {detalle.cierre.pendientes.join(' · ')}.</p>}
                  <p className="dx-nota">{detalle.cierre.alcance}</p>
                </>}
              </section>}

              <section aria-labelledby={`${id}-ficha`}>
                <h4 id={`${id}-ficha`}>Identidad</h4>
                <dl className="dx-ficha">
                  <div><dt>Sesión</dt><dd className="mono">{sesion!.id}</dd></div>
                  <div><dt>Producto</dt><dd className="mono">{revision.id}</dd></div>
                  <div><dt>SHA-256 de la placa</dt><dd className="mono">{revision.boardHash ?? 'no generada'}</dd></div>
                  <div><dt>SHA-256 de las reglas</dt><dd className="mono">{revision.rulesHash ?? 'no medidas'}</dd></div>
                </dl>
              </section>
            </> : sesion && bloqueado ? <>
              <h3 id={`${id}-resultado`} ref={resultadoRef} tabIndex={-1} className="dx-crear__titulo">{titulo}</h3>
              <div className="doc">
                <div className="doc__top"><Etiqueta tono="bad" forma="rombo" texto="BLOQUEADO" /></div>
                <ul className="dx-reglas dx-reglas--sin-numero">{plan!.bloqueos.map((b) => <li key={b}>{b}</li>)}</ul>
                <p className="doc__texto">Ajusta el prompt y vuelve a intentar, o revisa el plan en el detalle.</p>
                {enlaceDetalle && <div className="doc__acciones"><a className="dx-btn dx-btn--ghost" href={enlaceDetalle}>Abrir el detalle completo</a></div>}
              </div>
            </> : <>
              <h3 id={`${id}-resultado`} ref={resultadoRef} tabIndex={-1} className="dx-crear__titulo" aria-describedby={error ? `${id}-error` : undefined}>{titulo}</h3>
              {error ? <p id={`${id}-error`} className="dx-crear__error">{error}</p>
                : <p className="dx-crear__texto">{sesion?.error ?? (plan ? 'El plan quedó listo, pero no se construyó.' : 'El servidor no entregó un plan.')}</p>}
              {enlaceDetalle && <a className="dx-btn dx-btn--ghost" href={enlaceDetalle}>Abrir la sesión guardada</a>}
            </>}
          </section>}

          {conversacion && conversacion.items.length > 0 && <details className="dx-crear__conversacion" open={!!corrida}>
            <summary>Conversación · <span className="mono">{sesion!.mensajes.length}</span> mensajes</summary>
            {conversacion.omitidos > 0 && <p className="dx-nota">Se omiten <span className="mono">{conversacion.omitidos}</span> mensajes intermedios. El detalle completo los tiene.</p>}
            <ol className="dx-crear__hilo">
              {conversacion.items.map(({ mensaje: m, repeticiones }) => <li key={m.id} className={`msg ${m.rol === 'usuario' ? 'msg--persona' : 'msg--sistema'}`}>
                <span className="msg__autor mono">{m.rol === 'usuario' ? 'PERSONA' : m.rol === 'agente' ? 'AGENTE' : 'SISTEMA'} · {m.origen}{repeticiones > 1 ? ` · ×${repeticiones}` : ''}</span>
                <p className="msg__texto">{m.texto}</p>
              </li>)}
            </ol>
          </details>}
        </div>
      </div>
    </div>
  );
}

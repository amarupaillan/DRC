'use client';

import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { PcbQaRun, type PcbQaComparison } from '@/contracts/pcbqa';
import type { FichaGuardada, Respuestas } from '@/huecos/contexto/entrevista';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { GraficaProducto } from '@/huecos/contexto/inspeccion-producto';
import { AccionesHallazgo, AgenteAutonomo, IconoAgente, ProblemasGenerales, usePlanes, type Pedido } from './AccionesRapidas';
import type { Alcance } from '@/huecos/agente/acciones';
import { ChatContexto, MIME_HALLAZGO, type ResultadoAplicar } from './ChatContexto';
import type { Cambio } from '@/huecos/edicion/cambios';
import { Comparacion, etiquetaCorridaUuid, fechaCorrida } from './Comparacion';
import { FormSubida } from './Corridas';
import { cargarFuente, type Fuente } from './datos';
import { Decisiones } from './Decisiones';
import { EditarPlaca } from './EditarPlaca';
import { EditorHuella } from './EditorHuella';
import { Simplificar } from './Simplificar';
import { Entrevista } from './Entrevista';
import { Controles, FichaMetricas, FichaReglas, FichasHallazgo, useInfoCorrida } from './InfoCorrida';
import { FlujoAgente } from './FlujoAgente';
import { mensajeDescartar } from './borradores';
import { FondoVivo, pulsar } from './FondoVivo';
import { Severidad } from './etiquetas';
import { IconoAdjuntar, IconoChat, IconoCerrar, IconoComparar, IconoContexto, IconoDecisiones, IconoDeshacer, IconoDetalles, IconoEditar, IconoFlecha, IconoPropuesta, IconoRehacer, IconoSubir, IconoSimplificar } from './iconos';
import { atajo, depurar, deshacer, destinoDeshacer, destinoRehacer, esCampoEditable, HISTORIAL_VACIO, registrar, rehacer, type Historial, type Paso } from './historial';
import { VisorPlaca } from './VisorPlaca';
import { VistaArchivo3D } from './VistaArchivo3D';
import { VistaRaspberry } from './VistaRaspberry';
import { Visor3D } from './placa3d/Visor3D';
import { Visor3DCorrida } from './Visor3DCorrida';
import { PanelCapas } from './PanelCapas';
import { GrafoInventario } from './GrafoInventario';
import { useExploradorPlaca } from './useExploradorPlaca';
import './panel.css';
import './estudio.css';
import { CrearPcb, HOJA_CREAR, type AvisoCrear } from './CrearPcb';

/**
 * Una pantalla principal mínima (placa, resumen y hallazgos) y paneles que se abren a pedido.
 * Cada panel vive en el hash (#comparacion, #decisiones…) para poder enlazarlo.
 */

type Estado = { tipo: 'cargando' } | { tipo: 'error'; motivo: string } | { tipo: 'listo'; fuente: Fuente };
type Hoja = 'simplificar' | 'agente' | 'contexto' | 'propuesta' | 'editar' | 'comparar' | 'decisiones' | 'subir' | 'detalles' | 'chat' | 'grafo' | 'crear';

const RESULTADO: Record<PcbQaRun['result'], { estado: string; clase: string }> = {
  no_findings: { estado: 'Sin entradas', clase: 'ok' },
  findings: { estado: 'Con hallazgos', clase: 'bad' },
  tool_error: { estado: 'Error del motor', clase: 'bad' },
  not_executed: { estado: 'No ejecutada', clase: 'idle' },
};

const HOJAS: Record<Hoja, { nombre: string; ayuda: string; hash: string; icono: ReactNode }> = {
  simplificar: { nombre: 'Simplificar', ayuda: 'Algoritmo de cinco pasos: quita piezas en copias, KiCad decide y cada generación queda como revisión.', hash: '#simplificar', icono: <IconoSimplificar /> },
  agente: { nombre: 'Agente', ayuda: 'Resuelve hallazgos solo: prueba cambios en copias y el DRC decide qué sirve.', hash: '#agente', icono: <IconoAgente /> },
  contexto: { nombre: 'Contexto', ayuda: 'Completa la ficha de producto para orientar al agente.', hash: '#contexto', icono: <IconoContexto /> },
  propuesta: { nombre: 'Proponer', ayuda: 'Arma el paquete de un hallazgo, pide una propuesta y decide.', hash: '#propuesta', icono: <IconoPropuesta /> },
  editar: { nombre: 'Editar', ayuda: 'Aplica un cambio a una copia de la placa, vuelve a medir y compara.', hash: '#editar', icono: <IconoEditar /> },
  comparar: { nombre: 'Comparar', ayuda: 'Qué cambió entre dos revisiones del mismo proyecto.', hash: '#comparacion', icono: <IconoComparar /> },
  decisiones: { nombre: 'Decisiones', ayuda: 'Lo que aprobaste o rechazaste, con su motivo.', hash: '#decisiones', icono: <IconoDecisiones /> },
  subir: { nombre: 'Subir placa', ayuda: 'Crea una revisión desde un archivo KiCad. El original no cambia.', hash: '#subir-revision', icono: <IconoSubir /> },
  detalles: { nombre: 'Detalles', ayuda: 'Métricas, reglas congeladas, qué no se comprobó y controles del motor.', hash: '#detalles', icono: <IconoDetalles /> },
  chat: { nombre: 'Chat', ayuda: 'Conversación con el agente (knowledge-drc) sobre esta revisión; los cambios se aplican solo si los apruebas.', hash: '#chat', icono: <IconoChat /> },
  grafo: { nombre: 'Grafo', ayuda: 'Recorre las hojas, componentes y redes de esta placa.', hash: '#grafo', icono: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M5.5 14 9 6m2 0 3.5 8M7 15h6" /><circle cx="10" cy="4" r="2" /><circle cx="5" cy="15" r="2" /><circle cx="15" cy="15" r="2" />
    </svg>
  ) },
  crear: HOJA_CREAR,
};
const DOCK: Hoja[] = ['subir', 'contexto', 'agente', 'simplificar', 'propuesta', 'editar', 'comparar', 'decisiones', 'detalles'];
const PANELES: Hoja[] = [...DOCK, 'grafo'];
const hojaDeHash = (h: string): Hoja | null => (Object.keys(HOJAS) as Hoja[]).find((k) => HOJAS[k].hash === h) ?? null;
const RASPBERRY = '__raspberry_cm4io__';
const PI4 = '__raspberry_pi4__';
const ARCHIVO = '__archivo__';
const PASOS = ['Subir la placa', 'Revisar con KiCad', 'Elegir un hallazgo', 'Proponer y decidir'];
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
/** Con 900 px o menos la hoja tapa toda la pantalla: se comporta como modal (WCAG 2.4.11). */
const ANGOSTO = '(max-width: 900px)';
const suscribirAngosto = (aviso: () => void) => { const mq = matchMedia(ANGOSTO); mq.addEventListener('change', aviso); return () => mq.removeEventListener('change', aviso); };

/** Cifra que cuenta hasta su valor al cambiar. Con reduced-motion aparece directa. */
function Cifra({ valor }: { valor: number }) {
  const [vista, setVista] = useState(valor);
  const previo = useRef(valor);
  useEffect(() => {
    const desde = previo.current;
    previo.current = valor;
    if (desde === valor) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { requestAnimationFrame(() => setVista(valor)); return; }
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      const k = Math.min((t - t0) / 600, 1);
      setVista(Math.round(desde + (valor - desde) * (1 - Math.pow(1 - k, 4))));
      if (k < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return <>{vista}</>;
}

/** Luz que sigue al puntero en toda superficie con [data-spotlight]. Un solo oyente para el panel. */
function moverLuz(e: ReactPointerEvent<HTMLDivElement>) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-spotlight]');
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.left}px`);
  el.style.setProperty('--my', `${e.clientY - r.top}px`);
}

export function PanelCorridas({ boards, contrato, abrirPi4 = false, pi4Revision }: { boards: Record<string, Board>; contrato: string; abrirPi4?: boolean; pi4Revision?: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const [runId, setRunId] = useState<string | null>(null);
  const [findingId, setFindingId] = useState<string | null>(null);
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const [vistaLibre, setVistaLibre] = useState<null | 'raspberry' | 'pi4' | 'archivo'>(abrirPi4 ? 'pi4' : null);
  // Revisión de la Pi 4 a la vista: llega en la URL y cambia cuando el chat aplica un cambio aprobado en una copia.
  const [pi4Rev, setPi4Rev] = useState<string | undefined>(pi4Revision);
  const pi4RevRef = useRef(pi4Revision);
  /** Muestra una revisión de la Pi 4 (sin revisión = la original) y la deja en la URL. */
  const mostrarPi4 = useCallback((revision: string | undefined) => {
    pi4RevRef.current = revision;
    setPi4Rev(revision);
    const url = new URL(location.href);
    url.searchParams.set('placa', 'pi4');
    if (revision) url.searchParams.set('pi4Revision', revision); else url.searchParams.delete('pi4Revision');
    url.searchParams.delete('revision');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }, []);
  // Deshacer y rehacer: cada cambio crea una revisión nueva, así que deshacer es volver a la de origen.
  const [historial, setHistorial] = useState<Historial>(HISTORIAL_VACIO);
  const [anuncioHistorial, setAnuncioHistorial] = useState('');
  const verRevisionPi4 = useCallback((revision: string) => {
    const desde: Paso = { tipo: 'pi4', id: pi4RevRef.current ?? '' };
    setHistorial((h) => registrar(h, desde, { tipo: 'pi4', id: revision }));
    mostrarPi4(revision);
  }, [mostrarPi4]);
  const vistaRaspberry = vistaLibre !== null;
  const referenciaRaspberry = vistaLibre === 'pi4' ? 'pi4' : vistaLibre === 'raspberry' ? 'cm4io' : null;
  const [modoPlaca, setModoPlaca] = useState<'2d' | '3d'>('2d');
  const [versionDecisiones, setVersionDecisiones] = useState(0);
  const [adjuntos, setAdjuntos] = useState<string[]>([]);
  const hojaRef = useRef<HTMLDivElement>(null);
  const [geometria, setGeometria] = useState<{ runId: string; board: Board | null; grafica?: GraficaProducto } | null>(null);
  const [comparacionesServidor, setComparacionesServidor] = useState<PcbQaComparison[]>([]);
  const [ficha, setFicha] = useState<FichaGuardada | null>(null);
  const [respuestas, setRespuestas] = useState<Respuestas>({});
  const [pedidoAgente, setPedidoAgente] = useState<Pedido | null>(null);
  /** Copia editable de la CM4 IO: estado del POST a /api/pcbqa/referencias. */
  const [copiaCm4, setCopiaCm4] = useState<{ ocupado: boolean; error: string | null }>({ ocupado: false, error: null });
  // Crear PCB puede tardar minutos: su aviso hablado y su marca en el dock viven aquí, fuera de la hoja,
  // para que se oigan y se vean aunque la hoja esté cerrada. «Terminó» queda hasta que se abre la hoja.
  const [avisoCrear, setAvisoCrear] = useState<AvisoCrear>({ anuncio: '', enCurso: false });
  const [crearSinVer, setCrearSinVer] = useState(false);

  useEffect(() => {
    let activo = true;
    fetch('/api/contexto/ficha', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ficha: FichaGuardada | null } | null) => {
        if (activo && d?.ficha) setFicha((actual) => actual ?? d.ficha);
      })
      .catch(() => {});
    return () => { activo = false; };
  }, []);

  const leer = useCallback(() => {
    cargarFuente()
      .then((fuente) => {
        setEstado({ tipo: 'listo', fuente });
        // Enlace profundo: /pcbqa?revision=<runId> abre esa revisión si existe (#40).
        const pedida = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('revision') : null;
        setRunId((actual) => actual && fuente.runs.some((r) => r.runId === actual) ? actual
          : pedida && fuente.runs.some((r) => r.runId === pedida) ? pedida
          : fuente.runs[0]?.runId ?? null);
      })
      .catch((e: unknown) => setEstado({ tipo: 'error', motivo: e instanceof Error ? e.message : String(e) }));
  }, []);
  useEffect(leer, [leer]);

  // La revisión activa vive en la consulta (?revision=<runId>) para que el enlace se pueda copiar y
  // recargar sin perderla. El hash (#comparacion, #chat…) se conserva. Las vistas libres no la escriben.
  useEffect(() => {
    if (estado.tipo !== 'listo' || vistaLibre || !runId) return;
    const url = new URL(location.href);
    if (url.searchParams.get('revision') === runId) return;
    url.searchParams.set('revision', runId);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }, [estado.tipo, runId, vistaLibre]);

  // Comparaciones del servidor: se vuelven a pedir cuando aparece una revisión nueva (Editar, chat,
  // acciones rápidas, agente autónomo, subida) y cada vez que se abre Comparar. Así la sección abierta
  // muestra la comparación que el servidor ya guardó, sin recargar la página (#34).
  const revisionesServidor = estado.tipo === 'listo' && estado.fuente.origen === 'servidor' ? estado.fuente.runs.length : -1;
  const comparando = hoja === 'comparar';
  useEffect(() => {
    if (revisionesServidor < 0) return;
    let vivo = true;
    fetch('/api/pcbqa/comparisons', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => { if (vivo && Array.isArray(d)) setComparacionesServidor(d as PcbQaComparison[]); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [revisionesServidor, comparando]);

  // El foco vuelve al control que abrió el panel cuando se cierra (Escape, X o el mismo botón).
  const hojaAbierta = useRef<Hoja | null>(null);
  const disparador = useRef<HTMLElement | null>(null);
  const abrir = useCallback((h: Hoja | null) => {
    // Safari no enfoca un botón al hacer clic: sin un control enfocado, el foco vuelve a su botón del dock.
    if (h && !hojaAbierta.current) disparador.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : document.querySelector<HTMLElement>(`.dx-dock [data-hoja="${h}"]`);
    if (!h && hojaAbierta.current) {
      const el = disparador.current;
      requestAnimationFrame(() => { if (el?.isConnected) el.focus({ preventScroll: true }); });
    }
    hojaAbierta.current = h;
    setHoja(h);
    if (h === 'crear') setCrearSinVer(false);
    const hash = h ? HOJAS[h].hash : '';
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
    if (h) pulsar(0.9, 0.5);
  }, []);

  // El panel abierto vive en el hash: un enlace a #comparacion lo abre.
  useEffect(() => {
    const leerHash = () => {
      const h = hojaDeHash(location.hash);
      // Abierta por enlace: sin control que la abriera, el foco vuelve a su botón del dock o al contenido.
      if (h && !hojaAbierta.current) disparador.current = document.querySelector<HTMLElement>(`.dx-dock [data-hoja="${h}"]`) ?? document.getElementById('contenido');
      if (!h && hojaAbierta.current) { const el = disparador.current; requestAnimationFrame(() => { if (el?.isConnected) el.focus({ preventScroll: true }); }); }
      hojaAbierta.current = h; setHoja(h);
      if (h === 'crear') setCrearSinVer(false);
    };
    const raf = requestAnimationFrame(leerHash);
    addEventListener('hashchange', leerHash);
    return () => { cancelAnimationFrame(raf); removeEventListener('hashchange', leerHash); };
  }, []);
  useEffect(() => {
    if (!hoja) return;
    hojaRef.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') abrir(null); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [hoja, abrir]);
  const angosto = useSyncExternalStore(suscribirAngosto, () => matchMedia(ANGOSTO).matches, () => false);
  const modal = !!hoja && angosto;
  // Hoja modal: lo que queda debajo no recibe foco ni clics. Se quita antes de que el foco vuelva al dock.
  useLayoutEffect(() => {
    const fondo = modal ? [...(hojaRef.current?.parentElement?.querySelectorAll<HTMLElement>(':scope > .dx-skip, :scope > .dx-top, :scope > .dx-main, :scope > .dx-dock') ?? [])] : [];
    fondo.forEach((el) => { el.inert = true; });
    // Si la ventana se angosta con el foco fuera de la hoja, ese foco quedaría en algo inerte.
    if (modal && !hojaRef.current?.contains(document.activeElement)) hojaRef.current?.focus({ preventScroll: true });
    return () => fondo.forEach((el) => { el.inert = false; });
  }, [modal]);

  // Geometría de la placa real que recibió el motor, para dibujarla.
  const runReal = estado.tipo === 'listo' && !vistaRaspberry ? estado.fuente.runs.find((r) => r.runId === runId && !r.isSampleData)?.runId ?? null : null;
  useEffect(() => {
    if (!runReal) return;
    let vivo = true;
    fetch(`/api/pcbqa/board?runId=${encodeURIComponent(runReal)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { board?: Board; grafica?: GraficaProducto } | null) => {
        if (vivo) setGeometria({ runId: runReal, board: d?.board ?? null, grafica: d?.grafica });
      })
      .catch(() => { if (vivo) setGeometria({ runId: runReal, board: null }); });
    return () => { vivo = false; };
  }, [runReal]);

  const runActual = useRef<string | null>(null);
  // Borradores sin guardar (#31): antes de cambiar de revisión o de hallazgo, se pregunta.
  const borradores = useRef(new Map<string, string>());
  const avisarPropuesta = useCallback((pendiente: string | null) => {
    if (pendiente) borradores.current.set('propuesta', pendiente); else borradores.current.delete('propuesta');
  }, []);
  const hayBorrador = () => borradores.current.size > 0;
  const puedeDescartar = useCallback(() => {
    const pregunta = mensajeDescartar(borradores.current.values());
    return !pregunta || confirm(pregunta);
  }, []);
  useEffect(() => {
    const salir = (e: BeforeUnloadEvent) => { if (borradores.current.size) e.preventDefault(); };
    addEventListener('beforeunload', salir);
    return () => removeEventListener('beforeunload', salir);
  }, []);
  useEffect(() => { runActual.current = vistaRaspberry ? null : runId; }, [runId, vistaRaspberry]);
  /** Placa activa como paso del historial. Solo la Pi 4 y las corridas se editan; las demás vistas no cuentan. */
  const pasoActual: Paso | null = vistaLibre === 'pi4' ? { tipo: 'pi4', id: pi4Rev ?? '' } : !vistaLibre && runId ? { tipo: 'corrida', id: runId } : null;
  const pasoRef = useRef(pasoActual);
  useEffect(() => { pasoRef.current = pasoActual; });
  /** Un cambio o una acción abrió `hacia`: deshacer volverá a la placa que estaba activa. */
  const registrarPaso = (hacia: Paso) => { const desde = pasoRef.current; setHistorial((h) => registrar(h, desde, hacia)); };
  const irA = (p: Paso) => {
    if (p.tipo === 'pi4') { setVistaLibre('pi4'); mostrarPi4(p.id || undefined); }
    else { setVistaLibre(null); elegirCorrida(p.id); }
  };

  const reintentar = () => { setEstado({ tipo: 'cargando' }); leer(); };
  const elegirCorrida = (id: string) => { setRunId(id); setFindingId(null); setAdjuntos([]); };
  const agregar = (run: PcbQaRun) => {
    setEstado((e) => e.tipo === 'listo' ? { tipo: 'listo', fuente: { ...e.fuente, runs: [run, ...e.fuente.runs.filter((r) => r.runId !== run.runId)] } } : e);
    if (!puedeDescartar()) return;
    registrarPaso({ tipo: 'corrida', id: run.runId });
    setVistaLibre(null);
    elegirCorrida(run.runId);
    abrir(null);
  };
  /**
   * Una revisión nueva creada por una edición: se agrega a la lista sin cerrar el panel que muestra el resultado.
   * Se elige solo si la persona sigue en la revisión base; si ya eligió otra, no se le cambia.
   */
  const agregarEditada = (run: PcbQaRun, baseRunId?: string) => {
    setEstado((e) => e.tipo === 'listo' ? { tipo: 'listo', fuente: { ...e.fuente, runs: [run, ...e.fuente.runs.filter((r) => r.runId !== run.runId)] } } : e);
    // Con un borrador abierto no se cambia de revisión sola: queda en la lista para abrirla después.
    if ((!baseRunId || runActual.current === baseRunId) && !hayBorrador()) { registrarPaso({ tipo: 'corrida', id: run.runId }); elegirCorrida(run.runId); pulsar(0.6, 0.5); }
  };
  /** Aplica un cambio aprobado en el chat: copia, DRC y comparación con la revisión base. Elige la revisión nueva. */
  const aplicarCambio = async (baseRunId: string, cambio: Cambio): Promise<ResultadoAplicar> => {
    const res = await fetch('/api/pcbqa/edicion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRunId, cambio }) });
    const d = await res.json().catch(() => null);
    if (!res.ok || !d?.run) throw new Error(d?.error ?? `El servidor respondió ${res.status}.`);
    const nuevo = PcbQaRun.parse(d.run);
    agregarEditada(nuevo, baseRunId);
    const items = (d.comparacion?.items ?? []) as { status: string }[];
    return {
      revision: `${nuevo.projectId}/${nuevo.revisionId}`, descripcion: String(d.descripcion ?? ''),
      areaAntes: d.metricas?.antes?.areaMm2 ?? null, areaDespues: d.metricas?.despues?.areaMm2 ?? null,
      nuevos: items.filter((i) => i.status === 'new').length, resueltos: items.filter((i) => i.status === 'resolved').length,
      comparable: !!d.comparacion?.comparable,
    };
  };
  /** Una revisión creada por una acción rápida o el agente: entra a la lista sin cambiar la vista. */
  const agregarSinElegir = useCallback((run: PcbQaRun) => {
    setEstado((e) => e.tipo === 'listo' ? { tipo: 'listo', fuente: { ...e.fuente, runs: [run, ...e.fuente.runs.filter((r) => r.runId !== run.runId)] } } : e);
    pulsar(0.6, 0.5);
  }, []);
  const abrirRevision = useCallback((r: PcbQaRun) => {
    if (!puedeDescartar()) return;
    const desde = pasoRef.current;
    setHistorial((h) => registrar(h, desde, { tipo: 'corrida', id: r.runId }));
    setVistaLibre(null); setRunId(r.runId); setFindingId(null); setAdjuntos([]); abrir(null);
  }, [abrir, puedeDescartar]);
  /**
   * Crea (o reutiliza) una corrida sobre una copia de la CM4 IO y la abre como revisión activa:
   * así aparecen el visor 2D de la corrida, el explorador de piezas y el editor de huellas.
   */
  const editarCm4io = async () => {
    if (copiaCm4.ocupado) return;
    setCopiaCm4({ ocupado: true, error: null });
    try {
      const res = await fetch('/api/pcbqa/referencias', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ referencia: 'cm4io' }) });
      const d = await res.json().catch(() => null) as { run?: unknown; error?: string } | null;
      if (!res.ok || !d?.run) throw new Error(d?.error ?? `El servidor respondió ${res.status}.`);
      const nuevo = PcbQaRun.parse(d.run);
      setCopiaCm4({ ocupado: false, error: null });
      agregar(nuevo);
    } catch (e: unknown) {
      setCopiaCm4({ ocupado: false, error: `No se pudo crear la copia editable. ${e instanceof Error ? e.message : String(e)}` });
    }
  };
  const enCursoCrear = useRef(false);
  const avisarCrear = useCallback((a: AvisoCrear) => {
    if (enCursoCrear.current && !a.enCurso && hojaAbierta.current !== 'crear') setCrearSinVer(true);
    enCursoCrear.current = a.enCurso;
    setAvisoCrear(a);
  }, []);
  const marcaCrear = avisoCrear.enCurso ? 'en curso' : crearSinVer ? 'terminó' : null;
  const lanzarAgente = (alcance: Alcance) => { setPedidoAgente((p) => ({ alcance, n: (p?.n ?? 0) + 1 })); abrir('agente'); };
  const adjuntar = (id: string) => setAdjuntos((a) => a.includes(id) ? a : [...a, id]);
  const quitar = (id: string) => setAdjuntos((a) => a.filter((x) => x !== id));

  const fuente = estado.tipo === 'listo' ? estado.fuente : null;
  const run = vistaRaspberry || !fuente ? null : fuente.runs.find((r) => r.runId === runId) ?? null;
  const selected = run?.findings.find((f) => f.findingId === findingId) ?? null;
  const errors = run?.findings.filter((f) => f.severity === 'error') ?? [];
  const warnings = run?.findings.filter((f) => f.severity === 'warning') ?? [];
  const real = run && !run.isSampleData ? run.runId : null;
  const refInventario = referenciaRaspberry
    ?? (run?.isSampleData && ['A', 'B'].includes(run.revisionId) ? `fixture-${run.revisionId}` : null);
  const explorador = useExploradorPlaca(real, refInventario, run?.projectId, run?.boardHash);
  const { placa, controles } = explorador;
  const pieza = placa?.componentes.find((componente) => componente.id === controles.seleccionado);
  const seleccionarHallazgo = (id: string | null) => {
    if (id !== findingId && !puedeDescartar()) return;
    explorador.seleccionar(null);
    setFindingId(id);
  };
  const seleccionar = (id: string) => {
    seleccionarHallazgo(findingId === id ? null : id);
    pulsar(0.6, 0.5);
  };
  const seleccionarComponente = (id: string | null) => {
    if (findingId !== null && !puedeDescartar()) return;
    explorador.seleccionar(id);
    setFindingId(null);
  };
  const seleccionPlaca = placa ? {
    componenteSeleccionado: controles.seleccionado,
    onComponente: seleccionarComponente,
  } : {};
  const vista2D = {
    ...seleccionPlaca,
    nivelesCapas: explorador.nivelesEfectivos,
    componentesInventario: placa?.componentes,
  };
  const vista3D = { ...seleccionPlaca, cara: placa ? controles.cara : undefined };
  const board = run?.isSampleData ? boards[run.revisionId] ?? null : geometria && geometria.runId === real ? geometria.board : null;
  const info = useInfoCorrida(run);
  const { planes } = usePlanes(run);
  const arreglables = planes?.generales.reduce((s, g) => s + g.arreglables, 0) ?? 0;
  const modo3d = modoPlaca === '3d' && !!board;
  const drc = run ? RESULTADO[run.result] : null;

  // Deshacer / rehacer. Un paso a una corrida que ya no está en la lista se descarta.
  const existePaso = (p: Paso) => p.tipo === 'pi4' || !!fuente?.runs.some((r) => r.runId === p.id);
  const historialVivo = fuente ? depurar(historial, existePaso) : historial;
  const padreRunId = info?.origen?.padreRunId;
  const padre: Paso | null = run && padreRunId && fuente?.runs.some((r) => r.runId === padreRunId) ? { tipo: 'corrida', id: padreRunId } : null;
  const nombrePaso = (p: Paso) => {
    if (p.tipo === 'pi4') return `Raspberry Pi 4 · ${p.id ? `copia ${p.id.slice(0, 8)}` : 'original'}`;
    const r = fuente?.runs.find((x) => x.runId === p.id);
    return r ? `${r.projectId} / ${r.revisionId}` : p.id;
  };
  const destinoAtras = destinoDeshacer(historialVivo, pasoActual, padre);
  const destinoAdelante = destinoRehacer(historialVivo, pasoActual);
  const moverHistorial = (accion: 'deshacer' | 'rehacer') => {
    if (!pasoActual) return;
    const r = accion === 'deshacer' ? deshacer(historialVivo, pasoActual, padre) : rehacer(historialVivo, pasoActual);
    if (!r || !puedeDescartar()) return;
    setHistorial(r.historial);
    irA(r.destino);
    setAnuncioHistorial(`${accion === 'deshacer' ? 'Deshecho' : 'Rehecho'}: activa ${nombrePaso(r.destino)}. ${accion === 'deshacer' ? 'La revisión que dejaste sigue guardada.' : ''}`.trim());
    pulsar(0.6, 0.5);
  };
  const moverRef = useRef(moverHistorial);
  useEffect(() => { moverRef.current = moverHistorial; });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const accion = atajo(e, esCampoEditable(document.activeElement));
      if (!accion) return;
      e.preventDefault();
      moverRef.current(accion);
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, []);
  const mac = useSyncExternalStore(() => () => {}, () => /Mac|iPhone|iPad/.test(navigator.platform), () => true);
  const tecla = mac ? '⌘' : 'Ctrl+';

  // Una frase que responde «¿qué pasó y qué hago ahora?» sin conocer el sistema.
  const frase = !run ? '' : selected
    ? 'Revisa dónde está en la placa y prepara una propuesta.'
    : run.result === 'findings' ? `KiCad encontró ${plural(errors.length, 'error', 'errores')} y ${plural(warnings.length, 'aviso', 'avisos')}. Elige uno para ver dónde está.`
    : run.result === 'no_findings' ? 'KiCad terminó y el reporte no trae entradas. Eso no confirma que la placa funcione.'
    : run.result === 'tool_error' ? `El motor no terminó${run.toolError ? `: ${run.toolError.message}` : ''}. No cuenta como aprobado.`
    : `La prueba no se ejecutó${run.notExecutedReason ? `: ${run.notExecutedReason}` : ''}.`;
  const paso = !run ? 1 : selected ? 4 : run.findings.length ? 3 : 2;

  return (
    <div className={`dx${hoja ? ' dx--hoja' : ''}`} onPointerMove={moverLuz}>
      <FondoVivo />
      <a className="dx-skip" href="#contenido">Saltar al contenido</a>

      {/* Barra superior: qué es, qué placa estás viendo y si los datos son de ejemplo */}
      <header className="dx-top">
        <Link href="/" className="dx-marca" title="Marco: estado de los huecos del sistema">DRC</Link>
        <span className="dx-top__producto">Revisión de placas KiCad</span>
        <label className="dx-picker">
          <span className="sr-only">Placa o revisión activa</span>
          <select className="mono" value={vistaLibre === 'pi4' ? PI4 : vistaLibre === 'raspberry' ? RASPBERRY : vistaLibre === 'archivo' ? ARCHIVO : runId ?? ''} disabled={!fuente}
            onChange={(e) => {
              const v = e.target.value;
              if (!puedeDescartar()) return;
              // Elegir otra placa a mano empieza un historial nuevo. Deshacer aún vuelve a la revisión padre.
              setHistorial(HISTORIAL_VACIO);
              if (v === PI4) setVistaLibre('pi4');
              else if (v === RASPBERRY) setVistaLibre('raspberry');
              else if (v === ARCHIVO) setVistaLibre('archivo');
              else { setVistaLibre(null); elegirCorrida(v); }
            }}>
            <option value="">Sin revisión</option>
            <option value={RASPBERRY}>Raspberry Pi CM4 IO · solo vista</option>
            <option value={PI4}>Raspberry Pi 4 Model B · rev. 1.4</option>
            <option value={ARCHIVO}>Abrir archivo .kicad_pcb · 3D</option>
            {fuente?.runs.map((r) => <option key={r.runId} value={r.runId} title={`${r.projectId} / ${r.revisionId}`}>{etiquetaCorridaUuid(r) ?? `${r.projectId} / ${r.revisionId} · ${r.isSampleData ? 'EJEMPLO' : fechaCorrida(r.startedAt)}`}</option>)}
          </select>
        </label>
        <div className="dx-historial" role="group" aria-label="Deshacer y rehacer cambios">
          <button type="button" className="dx-icon-btn dx-icon-btn--sm" aria-disabled={!destinoAtras} onClick={() => moverHistorial('deshacer')}
            aria-label={destinoAtras ? `Deshacer: volver a ${nombrePaso(destinoAtras)}` : 'Deshacer: no hay un cambio que deshacer'} aria-keyshortcuts="Meta+Z Control+Z"
            title={destinoAtras ? `Deshacer (${tecla}Z): vuelve a ${nombrePaso(destinoAtras)}. La revisión actual sigue guardada.` : 'Nada que deshacer en esta placa'}>
            <IconoDeshacer />
          </button>
          <button type="button" className="dx-icon-btn dx-icon-btn--sm" aria-disabled={!destinoAdelante} onClick={() => moverHistorial('rehacer')}
            aria-label={destinoAdelante ? `Rehacer: ir a ${nombrePaso(destinoAdelante)}` : 'Rehacer: no hay un cambio que rehacer'} aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z Control+Y"
            title={destinoAdelante ? `Rehacer (${tecla}${mac ? '⇧Z' : 'Shift+Z'}): vuelve a ${nombrePaso(destinoAdelante)}.` : 'Nada que rehacer'}>
            <IconoRehacer />
          </button>
        </div>
        {fuente?.origen === 'ejemplo' && !vistaRaspberry && <span className="dx-muestra" role="status" title="La corrida proviene de datos de muestra; el motor no la produjo en esta sesión."><i />Ejemplo</span>}
      </header>

      {/* Pantalla principal: resumen y hallazgos a la izquierda, la placa ocupa el resto */}
      <main className="dx-main" id="contenido" tabIndex={-1}>
        <div className="dx-columna">
          {estado.tipo === 'cargando' && <section className="dx-card dx-resumen" aria-busy="true"><span className="dx-carga" /><p className="dx-resumen__frase">Cargando revisiones…</p></section>}
          {estado.tipo === 'error' && <section className="dx-card dx-resumen" role="alert"><span className="status-mark status-mark--bad"><i />Sin datos</span><h1>No se pudieron cargar las corridas</h1><p className="dx-resumen__frase">{estado.motivo}</p><button className="dx-btn dx-btn--glass dx-btn--sm" type="button" onClick={reintentar}><span className="dx-btn__label">Reintentar</span></button></section>}

          {fuente && vistaLibre && <section className="dx-card dx-resumen">
            <span className="eyebrow">Solo vista</span><h1>{vistaLibre === 'pi4' ? 'Raspberry Pi 4 Model B' : referenciaRaspberry ? 'Raspberry Pi CM4 IO' : 'Placa abierta en 3D'}</h1>
            <p className="dx-resumen__frase">{referenciaRaspberry ? 'Referencia en 2D y 3D. Sin corrida DRC asociada.' : 'Placa KiCad 6 a 10 convertida en este navegador.'}</p>
            {referenciaRaspberry === 'cm4io' && <>
              <p className="dx-resumen__frase">Para editarla se crea una copia como revisión nueva y se mide con el DRC de KiCad. El original no cambia. El motor decide el resultado; tú decides qué cambios entran.</p>
              <button type="button" className="dx-btn dx-btn--primary" disabled={copiaCm4.ocupado} aria-busy={copiaCm4.ocupado} onClick={editarCm4io}>
                <span className="dx-btn__label">{copiaCm4.ocupado ? 'Creando corrida y midiendo con KiCad…' : 'Editar CM4 IO en una copia'}</span><span className="dx-btn__icon"><IconoEditar /></span>
              </button>
              {copiaCm4.ocupado && <p className="dx-resumen__frase" role="status">Puede tardar decenas de segundos.</p>}
              {copiaCm4.error && <div className="pq-alert pq-alert--bad" role="alert"><p>{copiaCm4.error}</p></div>}
            </>}
            <button type="button" className="dx-btn dx-btn--ghost" onClick={() => { setHistorial(HISTORIAL_VACIO); setVistaLibre(null); }}><span className="dx-btn__label">Volver a la revisión</span></button>
          </section>}

          {fuente && !vistaRaspberry && !run && <section className="dx-card dx-resumen">
            <span className="eyebrow">Para empezar</span><h1>Sube una placa KiCad</h1>
            <p className="dx-resumen__frase">DRC la revisa con KiCad, marca cada hallazgo sobre la placa y te ayuda a preparar una propuesta. Tú decides qué entra al diseño.</p>
            <button type="button" className="dx-btn dx-btn--primary" onClick={() => abrir('subir')}><span className="dx-btn__label">Subir placa</span><span className="dx-btn__icon"><IconoFlecha /></span></button>
          </section>}

          {run && drc && <>
            <section className="dx-card dx-resumen" aria-labelledby="resumen-titulo">
              <span className="eyebrow">{run.projectId} · revisión {run.revisionId}{info?.metricas?.areaMm2 != null ? ` · ${info.metricas.areaMm2} mm²` : ''}</span>
              <h1 id="resumen-titulo">{run.revisionLabel || run.projectId}</h1>
              <span className={`status-mark status-mark--${drc.clase} dx-resumen__estado`}><i />{drc.estado}</span>
              <p className="dx-resumen__frase">{frase}</p>
              {info?.origen && <p className="dx-resumen__origen">Creada en una copia: {info.origen.descripcion}</p>}
              <dl className="dx-cifras">
                <div className={errors.length ? 'is-bad' : ''}><dt>Errores</dt><dd className="mono"><Cifra valor={errors.length} /></dd></div>
                <div className={warnings.length ? 'is-warn' : ''}><dt>Avisos</dt><dd className="mono"><Cifra valor={warnings.length} /></dd></div>
                <div><dt>En la placa</dt><dd className="mono"><Cifra valor={run.findings.filter((f) => f.location).length} /><small>/{run.findings.length}</small></dd></div>
              </dl>
              <div className="dx-progreso" aria-label={`Paso ${paso} de 4: ${PASOS[paso - 1]}`}>
                <div className="dx-progreso__barra" aria-hidden="true">{PASOS.map((p, i) => <i key={p} className={i < paso - 1 ? 'is-hecho' : i === paso - 1 ? 'is-ahora' : ''} />)}</div>
                <span>Paso {paso} de 4 · <b>{PASOS[paso - 1]}</b></span>
              </div>
              {run.findings.length > 0 && !run.isSampleData && <div className="dx-resumen__acciones">
                {(!planes || arreglables > 0) && <button type="button" className="dx-btn dx-btn--primary dx-btn--sm" onClick={() => lanzarAgente({ tipo: 'todos' })} disabled={!planes}
                  title="El agente prueba cambios en copias y el DRC decide qué sirve">
                  <span className="dx-btn__label">Resolver con el agente</span><span className="dx-btn__icon"><IconoAgente /></span>
                </button>}
                <small>{!planes ? 'Buscando arreglos…' : arreglables ? `${arreglables} de ${run.findings.length} con arreglo automático` : 'Sin arreglo automático: se corrigen en KiCad'}</small>
              </div>}
            </section>

            <section className="dx-card dx-hallazgos" aria-labelledby="hallazgos-titulo">
              <div className="dx-card__head"><h2 id="hallazgos-titulo">Hallazgos</h2><span className="dx-contador mono">{run.findings.length}</span></div>
              <ProblemasGenerales planes={planes} run={run} onAgente={lanzarAgente} compacto={!!selected} />
              {run.findings.length === 0 ? <p className="dx-hallazgos__vacio">El reporte no trae entradas. No confirma el comportamiento funcional de la placa.</p>
              : <div className="dx-lista" role="list" aria-label="Hallazgos del DRC">
                {run.findings.map((f, i) => {
                  const activo = findingId === f.findingId;
                  return <div key={f.findingId} role="listitem" className={`dx-hallazgo${activo ? ' is-selected' : ''}`} style={{ ['--i' as string]: i }}>
                    <div role="button" aria-expanded={activo} aria-controls={activo ? `dx-detalle-${i}` : undefined} tabIndex={0} draggable className="dx-hallazgo__fila" title="Arrastra al chat para adjuntarlo"
                      onClick={() => seleccionar(f.findingId)} onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seleccionar(f.findingId); return; }
                        const ops = [...(e.currentTarget.closest('[role="list"]')?.querySelectorAll<HTMLElement>('.dx-hallazgo__fila') ?? [])];
                        const k = ops.indexOf(e.currentTarget);
                        const destino = e.key === 'ArrowDown' ? ops[k + 1] : e.key === 'ArrowUp' ? ops[k - 1] : e.key === 'Home' ? ops[0] : e.key === 'End' ? ops[ops.length - 1] : undefined;
                        if (destino) { e.preventDefault(); destino.focus(); }
                      }}
                      onDragStart={(e) => { e.dataTransfer.setData(MIME_HALLAZGO, f.findingId); e.dataTransfer.effectAllowed = 'copy'; abrir('chat'); }}>
                      <span className="dx-hallazgo__top"><Severidad f={f} /><span className="mono dx-hallazgo__regla">{f.ruleCode}</span><span className="mono dx-hallazgo__pos">{f.location ? `${f.location.x.toFixed(1)}, ${f.location.y.toFixed(1)}` : 'sin posición'}</span></span>
                      <span className="dx-hallazgo__msg">{f.message}</span>
                    </div>
                    {activo && <div className="dx-detalle" id={`dx-detalle-${i}`}>
                      <AccionesHallazgo run={run} plan={planes?.porHallazgo.get(f.findingId)} onCreada={agregarSinElegir} onAbrir={abrirRevision} onAgente={lanzarAgente} />
                      <dl>
                        <div><dt>Regla</dt><dd className="mono">{f.ruleCode}</dd></div>
                        <div><dt>Coordenadas</dt><dd className="mono">{f.location ? `${f.location.x}, ${f.location.y} mm` : 'sin coordenadas'}</dd></div>
                        <div><dt>Sección</dt><dd className="mono">{f.section}</dd></div>
                        <div><dt>Evidencia</dt><dd className="mono">{f.evidence.jsonPointer}</dd></div>
                      </dl>
                      <details className="dx-detalle__fichas"><summary>Fichas que aplican</summary><FichasHallazgo ruleCode={f.ruleCode} message={f.message} /></details>
                      <details><summary>Evidencia original</summary><pre>{JSON.stringify(f.evidence.raw, null, 2)}</pre></details>
                      <div className="dx-detalle__acciones">
                        <button type="button" className="dx-btn dx-btn--primary dx-btn--sm" onClick={() => abrir('propuesta')}><span className="dx-btn__label">Preparar propuesta</span><span className="dx-btn__icon"><IconoFlecha /></span></button>
                        <button type="button" className="dx-icon-btn dx-icon-btn--sm" onClick={() => { adjuntar(f.findingId); abrir('chat'); }} aria-label={`Adjuntar ${f.ruleCode} al chat`} title="Adjuntar al chat"><IconoAdjuntar /></button>
                      </div>
                    </div>}
                  </div>;
                })}
              </div>}
            </section>
          </>}
          {explorador.clave && <div className="dx-explorador">
            {placa && <>
              <div className="dx-explorador__acciones">
                <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" aria-expanded={hoja === 'grafo'}
                  onClick={() => abrir(hoja === 'grafo' ? null : 'grafo')}>
                  <span className="dx-btn__icon">{HOJAS.grafo.icono}</span><span className="dx-btn__label">Abrir grafo</span>
                </button>
                {real && pieza && <button type="button" className="dx-btn dx-btn--glass dx-btn--sm" onClick={() => abrir('editar')}>
                  <span className="dx-btn__label">Editar {pieza.referencia ?? 'pieza'}</span>
                </button>}
              </div>
              <PanelCapas key={explorador.clave} inventario={placa}
                clasificacion={explorador.clasificacion} correcciones={explorador.correcciones} corregir={explorador.corregir}
                niveles={controles.niveles} onNivel={explorador.ponerNivel} capaSolo={controles.capaSolo} onSolo={explorador.ponerSolo}
                cara={controles.cara} onCara={explorador.ponerCara}
                seleccionado={controles.seleccionado} onSeleccion={seleccionarComponente} />
            </>}
            {explorador.cargando && <p className="dx-hoja__vacio" aria-busy="true">Leyendo las capas y componentes…</p>}
            {explorador.error && <p className="dx-hoja__vacio" role="status">Inventario no disponible. {explorador.error}</p>}
          </div>}
        </div>

        <section className={`dx-escenario${referenciaRaspberry === 'pi4' ? ' dx-escenario--pi4' : ''}`} aria-label="Placa" data-spotlight>
          {referenciaRaspberry ? <div className="dx-escenario__raspberry"><VistaRaspberry key={referenciaRaspberry} referencia={referenciaRaspberry} revision={referenciaRaspberry === 'pi4' ? pi4Rev : undefined} {...vista2D} {...vista3D} /></div>
          : vistaLibre === 'archivo' ? <div className="dx-escenario__raspberry"><VistaArchivo3D /></div>
          : run ? <>
            {modo3d ? (run.isSampleData ? <Visor3D fuente={{ ref: `fixture-${run.revisionId}` }} {...vista3D} /> : <Visor3DCorrida runId={run.runId} {...vista3D} />)
              : <VisorPlaca board={board} grafica={geometria?.runId === real ? geometria?.grafica : undefined}
                  findings={run.findings} selectedId={findingId} onSelect={seleccionar} {...vista2D} />}
            <div className="dx-segment dx-escenario__modo" role="group" aria-label="Modo de vista">{(['2d', '3d'] as const).map((m) => <button key={m} type="button" className={(m === '3d') === modo3d ? 'is-active' : undefined} aria-pressed={(m === '3d') === modo3d} disabled={m === '3d' && !board} title={m === '3d' && !board ? 'Esta corrida no expone la geometría de su placa' : m === '3d' ? 'Los hallazgos se marcan en la vista 2D' : undefined} onClick={() => setModoPlaca(m)}>{m.toUpperCase()}</button>)}</div>
            {board && !modo3d && <div className="board-legend"><span><i className="legend-diamond" /> Error</span><span><i className="legend-triangle" /> Aviso</span><span className="mono">mm</span></div>}
          </> : <div className="dx-escenario__vacio"><span className="workbench__no-board-mark" aria-hidden="true">PCB</span><span>La placa aparece aquí</span></div>}
        </section>
      </main>

      {/* Dock: lo que no es la tarea principal se abre a pedido */}
      <nav className="dx-dock" aria-label="Más herramientas">
        {DOCK.map((h) => {
          const bloqueado = h === 'propuesta' && !selected;
          return <button key={h} type="button" data-hoja={h} className={`dx-dock__item${hoja === h ? ' is-on' : ''}`} onClick={() => { if (!bloqueado || hoja === h) abrir(hoja === h ? null : h); }}
            aria-disabled={bloqueado && hoja !== h ? true : undefined} aria-describedby={bloqueado ? 'dx-dock-propuesta' : undefined} aria-expanded={hoja === h} aria-controls="dx-hoja"
            title={bloqueado ? 'Elige un hallazgo primero' : HOJAS[h].ayuda}>
            {HOJAS[h].icono}<span>{HOJAS[h].nombre}</span>
          </button>;
        })}
        <button type="button" data-hoja="crear" className={`dx-dock__item${hoja === 'crear' ? ' is-on' : ''}`} onClick={() => abrir(hoja === 'crear' ? null : 'crear')} aria-expanded={hoja === 'crear'} aria-controls="dx-hoja" title={HOJAS.crear.ayuda}>
          {HOJAS.crear.icono}<span>{HOJAS.crear.nombre}</span>
          {marcaCrear && <small className="dx-dock__estado mono">{marcaCrear}</small>}
        </button>
        <span className="dx-dock__sep" aria-hidden="true" />
        <button type="button" data-hoja="chat" className={`dx-dock__item${hoja === 'chat' ? ' is-on' : ''}`} onClick={() => abrir(hoja === 'chat' ? null : 'chat')} aria-expanded={hoja === 'chat'} aria-controls="dx-hoja" title={HOJAS.chat.ayuda}>
          <IconoChat /><span>Chat</span>{adjuntos.length > 0 && <b className="dx-badge mono">{adjuntos.length}<span className="sr-only"> adjuntos</span></b>}
        </button>
        <span id="dx-dock-propuesta" className="sr-only">Elige un hallazgo primero.</span>
      </nav>
      {/* Fuera del dock y de la hoja: con la hoja modal ambos pueden quedar inertes y no se anunciarían. */}
      <p className="sr-only" role="status" aria-live="polite">{avisoCrear.anuncio}</p>
      <p className="sr-only" role="status" aria-live="polite">{anuncioHistorial}</p>

      {/* Paneles: uno a la vez, montados siempre para no perder lo que estabas haciendo */}
      <div className={hoja === 'contexto' || hoja === 'grafo' ? 'dx-hoja dx-hoja--contexto' : 'dx-hoja'} ref={hojaRef} id="dx-hoja" tabIndex={-1} role="dialog" aria-modal={modal} aria-label={hoja ? HOJAS[hoja].nombre : undefined} inert={!hoja}>
        <div className={`dx-hoja__panel${hoja === 'chat' ? ' is-on' : ''}`}>
          <ChatContexto key={run?.projectId ?? (vistaLibre === 'pi4' ? 'raspberry-pi4' : 'sin-proyecto')} run={run}
            pi4={vistaLibre === 'pi4' ? { revision: pi4Rev ?? null, onRevision: verRevisionPi4 } : null}
            seleccionado={selected} adjuntos={adjuntos} onAdjuntar={adjuntar} onQuitar={quitar}
            onVerEnPlaca={(id) => { seleccionarHallazgo(id); abrir(null); }} onIrPropuesta={(id) => { seleccionarHallazgo(id); abrir('propuesta'); }}
            ficha={ficha} onIrContexto={() => abrir('contexto')} onAplicar={aplicarCambio} onCerrar={() => abrir(null)} />
        </div>
        {PANELES.map((h) => <div key={h} className={`dx-hoja__panel${hoja === h ? ' is-on' : ''}`}>
          <header className="dx-hoja__head">
            <div><h2>{HOJAS[h].nombre}</h2><p>{HOJAS[h].ayuda}</p></div>
            <button type="button" className="dx-icon-btn" onClick={() => abrir(null)} aria-label={`Cerrar ${HOJAS[h].nombre}`}><IconoCerrar /></button>
          </header>
          <div className="dx-hoja__cuerpo">
            {h === 'grafo' && (placa
              ? <GrafoInventario key={explorador.clave} inventario={placa} seleccionado={controles.seleccionado} onSeleccion={seleccionarComponente} />
              : <p className="dx-hoja__vacio">Elige una revisión o una placa de referencia con inventario.</p>)}
            {h === 'contexto' && hoja === 'contexto' && <Entrevista respuestas={respuestas} onRespuestas={setRespuestas} anterior={ficha} onGuardada={setFicha} />}
            {h === 'simplificar' && <Simplificar activo={hoja === 'simplificar'} run={run} onCreada={agregarSinElegir} onAbrir={abrirRevision} onSeleccionar={placa ? (id) => { seleccionarComponente(id); abrir(null); } : undefined} />}
            {h === 'agente' && <AgenteAutonomo run={run} pedido={pedidoAgente} onCreada={agregarSinElegir} onAbrir={abrirRevision} />}
            {h === 'propuesta' && (run && selected
              ? <FlujoAgente key={`${run.runId}/${selected.findingId}/${ficha?.id ?? ''}`} run={run} finding={selected} onGuardada={() => setVersionDecisiones((v) => v + 1)} onBorrador={avisarPropuesta} />
              : <p className="dx-hoja__vacio">Elige un hallazgo en la lista o en la placa para preparar su propuesta.</p>)}
            {h === 'editar' && <>{run && real && pieza && hoja === 'editar' &&
              <EditorHuella key={`${run.runId}/${pieza.id}`} run={run} componente={pieza}
                onCreada={(nueva, comparacion) => {
                  explorador.seleccionarEnRevision(nueva.runId, pieza.id);
                  agregarEditada(nueva, run.runId);
                  if (comparacion) setComparacionesServidor((actuales) => [comparacion, ...actuales]);
                  abrir('comparar');
                }} />}
              <EditarPlaca run={run} onCreada={agregarEditada} />
            </>}
            {h === 'comparar' && fuente && <Comparacion runs={fuente.runs} comparisons={fuente.origen === 'servidor' ? comparacionesServidor : fuente.comparisons} origen={fuente.origen} onAbrirRevision={abrirRevision} />}
            {h === 'decisiones' && <Decisiones version={versionDecisiones} />}
            {h === 'subir' && fuente && <FormSubida onCreada={agregar} servidorConectado={fuente.origen === 'servidor'} />}
            {h === 'detalles' && (run ? <div className="dx-detalles">
              <section><h3>Métricas de la placa</h3><FichaMetricas info={info} /></section>
              <section><h3>Reglas congeladas</h3><FichaReglas info={info} rulesHash={run.rulesHash} /></section>
              <section><h3>Qué no se comprobó</h3><ul className="dx-reglas">{run.coverage.notChecked.map((item) => <li key={item}>{item}</li>)}</ul>
                <p className="dx-nota">Severidades incluidas: <span className="mono">{run.coverage.includedSeverities.join(', ') || 'ninguna declarada'}</span> · Códigos reportados: <span className="mono">{run.coverage.ruleCodesReported.join(', ') || 'ninguno'}</span></p>
                {run.coverage.ignoredChecks.length > 0 && <ul className="dx-reglas">{run.coverage.ignoredChecks.map((x) => <li key={x.key}><span className="mono">{x.key}</span> · {x.description}</li>)}</ul>}</section>
              <section><h3>Registro de la corrida</h3><ol className="dx-timeline">
                <li className="is-done"><span className="dx-timeline__n mono">01</span><div><b>Corrida registrada</b><p><span className="mono">{run.runId}</span> · revisión {run.revisionId}</p><time className="mono">{new Date(run.startedAt).toLocaleString('es-CL')}</time></div><span className="mono dx-timeline__origen">SISTEMA</span></li>
                <li className={run.result === 'findings' || run.result === 'no_findings' ? 'is-done' : 'is-fallo'}><span className="dx-timeline__n mono">02</span><div>
                  <b>{run.result === 'tool_error' ? `Error del motor (${run.toolError?.kind ?? 'sin detalle'})` : run.result === 'not_executed' ? 'DRC no ejecutado' : `DRC ejecutado por ${run.engine.name} ${run.engine.version}`}</b>
                  <p>{run.result === 'tool_error' ? run.toolError?.message ?? 'Sin mensaje del motor.' : run.result === 'not_executed' ? run.notExecutedReason ?? 'Sin motivo registrado.' : `${run.engine.durationMs === null ? 'Duración no medida' : `${run.engine.durationMs} ms`} · salida ${run.engine.exitCode ?? 'no disponible'}`}</p>
                </div><span className="mono dx-timeline__origen">MOTOR</span></li>
                <li><span className="dx-timeline__n mono">03</span><div><b>Propuesta del agente</b><p>Requiere revisión humana. Ningún cambio se aplica solo.</p></div><span className="mono dx-timeline__origen">PENDIENTE</span></li>
              </ol></section>
              <section><h3>Archivo</h3><dl className="dx-ficha">
                <div><dt>SHA-256 de la placa</dt><dd className="mono">{run.inputs.board.sha256}</dd></div>
                <div><dt>Tamaño</dt><dd className="mono">{run.inputs.board.bytes.toLocaleString('es-CL')} B</dd></div>
                <div><dt>Contrato</dt><dd className="mono">{contrato}</dd></div>
              </dl></section>
              <section><h3>Controles del motor</h3><Controles /></section>
            </div> : <p className="dx-hoja__vacio">Sin revisión activa. Contrato <span className="mono">{contrato}</span>.</p>)}
          </div>
        </div>)}
        <CrearPcb activo={hoja === 'crear'} onCreada={agregarSinElegir} onAbrir={abrirRevision} onCerrar={() => abrir(null)} onAviso={avisarCrear} />
      </div>
    </div>
  );
}

'use client';

import { useCallback, type ReactNode } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import { AsistenteRevisionPCB } from './AsistenteRevisionPCB';
import { ConexionAgentesPCB } from './ConexionAgentesPCB';
import { SuiteEnsayosPCB } from './SuiteEnsayosPCB';
import type { ModoAgentes, SeleccionAgentes } from './agentes-seleccion';
import './agentes.css';

export type PestanaAgentes = ModoAgentes | 'chat';
const PESTANAS: { id: PestanaAgentes; nombre: string; detalle: string }[] = [
  { id: 'chat', nombre: 'Chat', detalle: 'Consulta la evidencia de la revisión con el agente.' },
  { id: 'testear', nombre: 'Testear', detalle: 'Motores reales, cobertura y pruebas pendientes.' },
  { id: 'modificar', nombre: 'Modificar', detalle: 'Cambios que tú pides, dentro de las operaciones disponibles.' },
  { id: 'arreglar', nombre: 'Arreglar', detalle: 'Correcciones de hallazgos, con propuesta y aprobación.' },
];

/** Siempre montados: cambiar de tarea conserva el texto y las propuestas pendientes. */
export function ContenedorAgentesPCB({ run, seleccion, boardHash, activa, cambiar, reparacion, onRunCreated, onBorrador }: {
  run: PcbQaRun | null; seleccion: SeleccionAgentes | null; boardHash: string | null;
  activa: PestanaAgentes; cambiar: (v: PestanaAgentes) => void; reparacion?: ReactNode;
  onRunCreated?: (run: PcbQaRun) => void | Promise<void>; onBorrador?: (clave: string, valor: boolean) => void;
}) {
  const chat = useCallback((v: boolean) => onBorrador?.('chat', v), [onBorrador]);
  const modificar = useCallback((v: boolean) => onBorrador?.('modificar', v), [onBorrador]);
  const arreglar = useCallback((v: boolean) => onBorrador?.('arreglar', v), [onBorrador]);
  const suite = useCallback((v: boolean) => onBorrador?.('suite', v), [onBorrador]);
  return <section className="dx-card agent-container" id="agentes-pcb" aria-labelledby="agentes-pcb-titulo">
    <header className="agent-container__head"><span className="eyebrow">Un espacio de trabajo</span><h2 id="agentes-pcb-titulo">Chat y agentes</h2><p>Trabajan sobre la PCB que tienes a la derecha.</p>{run && <p className="mono agent-evidence">{run.revisionLabel || run.revisionId} · SHA {run.boardHash.slice(0, 12)}{run.isSampleData ? ' · EJEMPLO' : ''}</p>}</header>
    <nav className="agent-tabs" role="tablist" aria-label="Chat y tareas de agentes">{PESTANAS.map(p => <button key={p.id} id={`agente-tab-${p.id}`} type="button" role="tab" aria-controls={`agente-panel-${p.id}`} aria-selected={activa === p.id} tabIndex={activa === p.id ? 0 : -1} title={p.detalle} onClick={() => cambiar(p.id)} onKeyDown={e => { const index = PESTANAS.findIndex(p => p.id === activa); const siguiente = e.key === 'ArrowRight' ? PESTANAS[(index + 1) % PESTANAS.length] : e.key === 'ArrowLeft' ? PESTANAS[(index + PESTANAS.length - 1) % PESTANAS.length] : e.key === 'Home' ? PESTANAS[0] : e.key === 'End' ? PESTANAS[PESTANAS.length - 1] : null; if (siguiente) { e.preventDefault(); cambiar(siguiente.id); document.getElementById(`agente-tab-${siguiente.id}`)?.focus(); } }}>{p.nombre}</button>)}</nav>
    <ConexionAgentesPCB />
    <div role="tabpanel" id="agente-panel-chat" aria-labelledby="agente-tab-chat" hidden={activa !== 'chat'}><AsistenteRevisionPCB run={run} modo="testear" intencion="chat" onRunCreated={onRunCreated} onBorrador={chat} />{!run && <p className="agent-empty">Primero ejecuta la suite de ensayos para preparar la evidencia de esta PCB. La ausencia de evidencia no significa que el agente esté desconectado.</p>}</div>
    <div role="tabpanel" id="agente-panel-testear" aria-labelledby="agente-tab-testear" hidden={activa !== 'testear'}>{seleccion ? <SuiteEnsayosPCB key={`${seleccion.runId ?? seleccion.productoId}:${boardHash}`} seleccion={seleccion} boardHash={boardHash} baseRun={run} onRunCreated={onRunCreated} onOcupado={suite} /> : <p className="agent-empty">Selecciona una revisión de la biblioteca o sube una PCB para testearla.</p>}</div>
    <div role="tabpanel" id="agente-panel-modificar" aria-labelledby="agente-tab-modificar" hidden={activa !== 'modificar'}><AsistenteRevisionPCB run={run} modo="modificar" onRunCreated={onRunCreated} onBorrador={modificar} />{!run && <p className="agent-empty">Testear prepara la evidencia de esta revisión antes de proponer un cambio. No se reemplaza por la última revisión de otro proyecto.</p>}</div>
    <div role="tabpanel" id="agente-panel-arreglar" aria-labelledby="agente-tab-arreglar" hidden={activa !== 'arreglar'}>{reparacion ?? <AsistenteRevisionPCB run={run} modo="modificar" intencion="arreglar" onRunCreated={onRunCreated} onBorrador={arreglar} />}</div>
  </section>;
}

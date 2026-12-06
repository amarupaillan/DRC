'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PcbQaRun } from '@/contracts/pcbqa';
import { Comparacion } from './Comparacion';
import { FormSubida, TablaCorridas } from './Corridas';
import { cargarFuente, type Fuente } from './datos';
import { Decisiones } from './Decisiones';
import { DetalleCorrida, DetalleHallazgo } from './DetalleCorrida';
import { FlujoAgente } from './FlujoAgente';
import './panel.css';

type Estado = { tipo: 'cargando' } | { tipo: 'error'; motivo: string } | { tipo: 'listo'; fuente: Fuente };

export function PanelCorridas() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const [runId, setRunId] = useState<string | null>(null);
  const [findingId, setFindingId] = useState<string | null>(null);
  const [versionDecisiones, setVersionDecisiones] = useState(0);

  const leer = useCallback(() => {
    cargarFuente()
      .then((fuente) => {
        setEstado({ tipo: 'listo', fuente });
        setRunId((actual) => actual && fuente.runs.some((r) => r.runId === actual) ? actual : fuente.runs[0]?.runId ?? null);
      })
      .catch((e: unknown) => setEstado({ tipo: 'error', motivo: e instanceof Error ? e.message : String(e) }));
  }, []);

  // El estado inicial ya es `cargando`; el reintento lo vuelve a poner desde el botón.
  useEffect(leer, [leer]);
  const cargar = () => {
    setEstado({ tipo: 'cargando' });
    leer();
  };

  const elegirCorrida = (id: string) => {
    setRunId(id);
    setFindingId(null);
  };

  const agregar = (run: PcbQaRun) => {
    setEstado((e) => (e.tipo === 'listo' ? { tipo: 'listo', fuente: { ...e.fuente, runs: [run, ...e.fuente.runs.filter((r) => r.runId !== run.runId)] } } : e));
    elegirCorrida(run.runId);
  };

  if (estado.tipo === 'cargando') {
    return <main className="pq-page"><p className="pq-empty" aria-busy="true">Cargando corridas…</p></main>;
  }
  if (estado.tipo === 'error') {
    return (
      <main className="pq-page">
        <div className="pq-alert pq-alert--bad" role="alert">
          <div>
            <p>No hay corridas que mostrar. {estado.motivo}</p>
            <p><button type="button" className="pq-btn" onClick={cargar}>Reintentar</button></p>
          </div>
        </div>
      </main>
    );
  }

  const { fuente } = estado;
  const run = fuente.runs.find((r) => r.runId === runId) ?? null;
  const finding = run?.findings.find((f) => f.findingId === findingId) ?? null;

  return (
    <main className="pq-page">
      {fuente.origen === 'ejemplo' && (
        <div className="pq-alert" role="status">
          <div>
            <p><b>El servidor de corridas no está conectado</b> ({fuente.motivo}).</p>
            <p>Se muestran corridas de ejemplo: datos escritos a mano, ningún motor los produjo. Cada una lleva la etiqueta EJEMPLO.</p>
          </div>
          <button type="button" className="pq-btn" onClick={cargar}>Volver a intentar</button>
        </div>
      )}
      <div className="pq-grid">
        <div className="pq-col">
          <TablaCorridas runs={fuente.runs} seleccion={runId} onSeleccion={elegirCorrida} origen={fuente.origen} />
          <FormSubida onCreada={agregar} servidorConectado={fuente.origen === 'servidor'} />
        </div>
        <div className="pq-col">
          {run ? (
            <>
              <DetalleCorrida run={run} hallazgo={findingId} onHallazgo={setFindingId} />
              {finding ? (
                <>
                  <DetalleHallazgo f={finding} />
                  <FlujoAgente key={`${run.runId}/${finding.findingId}`} run={run} finding={finding} onGuardada={() => setVersionDecisiones((v) => v + 1)} />
                </>
              ) : run.findings.length > 0 && (
                <p className="pq-hint">Elige un hallazgo de la tabla para ver su evidencia y pedir una propuesta al agente.</p>
              )}
            </>
          ) : (
            <section className="area"><p className="pq-empty">Elige una corrida.</p></section>
          )}
        </div>
      </div>
      <Comparacion runs={fuente.runs} comparisons={fuente.comparisons} origen={fuente.origen} />
      <Decisiones version={versionDecisiones} />
    </main>
  );
}

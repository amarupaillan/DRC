'use client';

import { useEffect, useState } from 'react';
import { EstadoDecision, EtiquetaEjemplo } from './etiquetas';

interface Fila {
  id: string;
  guardadoEn: string;
  decision: 'aprobada' | 'rechazada';
  motivo: string;
  runId: string;
  findingId: string;
  ruleCode: string;
  isSampleData: boolean;
  respuesta: { modelo: string };
}

type Estado = { tipo: 'cargando' } | { tipo: 'error'; motivo: string } | { tipo: 'listo'; filas: Fila[]; ilegibles: string[] };

/** Hueco 7 · lo que quedó guardado como ejemplo. `version` cambia para volver a leer. */
export function Decisiones({ version }: { version: number }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  useEffect(() => {
    let vivo = true;
    fetch('/api/agente/decisiones', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error(`GET /api/agente/decisiones respondió ${r.status}`);
        return r.json() as Promise<{ decisiones: Fila[]; ilegibles: string[] }>;
      })
      .then((d) => vivo && setEstado({ tipo: 'listo', filas: d.decisiones, ilegibles: d.ilegibles }))
      .catch((e: unknown) => vivo && setEstado({ tipo: 'error', motivo: e instanceof Error ? e.message : String(e) }));
    return () => { vivo = false; };
  }, [version]);

  return (
    <section className="area" aria-labelledby="t-decisiones">
      <div className="area__head">
        <h2 className="area__title" id="t-decisiones">Decisiones guardadas</h2>
        <span className="area__note">stateDir/pcbqa/aprendizaje · paquete + respuesta + decisión</span>
        <span className="area__count mono">{estado.tipo === 'listo' ? estado.filas.length : ''}</span>
      </div>
      {estado.tipo === 'cargando' && <p className="pq-empty" aria-busy="true">Leyendo decisiones…</p>}
      {estado.tipo === 'error' && <div className="pq-alert pq-alert--bad" role="alert"><p>{estado.motivo}</p></div>}
      {estado.tipo === 'listo' && (
        <>
          {estado.ilegibles.length > 0 && (
            <div className="pq-alert" role="status"><p>{estado.ilegibles.length} archivos de la carpeta no se pudieron leer: <span className="mono">{estado.ilegibles.join(', ')}</span></p></div>
          )}
          {estado.filas.length === 0 ? (
            <p className="pq-empty">Todavía no hay decisiones. Se guardan al aprobar o rechazar una propuesta que pasó la validación.</p>
          ) : (
            <div className="area__scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Guardada</th>
                    <th scope="col">Decisión</th>
                    <th scope="col">Corrida · hallazgo</th>
                    <th scope="col">Código</th>
                    <th scope="col">Modelo</th>
                    <th scope="col">Motivo</th>
                    <th scope="col"><span className="sr-only">Origen</span></th>
                  </tr>
                </thead>
                <tbody>
                  {estado.filas.map((d) => (
                    <tr key={d.id}>
                      <td className="mono">{d.guardadoEn.replace('T', ' ').slice(0, 19)}</td>
                      <td><EstadoDecision decision={d.decision} /></td>
                      <td className="mono">{d.runId} · {d.findingId}</td>
                      <td className="mono">{d.ruleCode}</td>
                      <td className="mono dim">{d.respuesta.modelo}</td>
                      <td className="pq-wrap pq-msg">{d.motivo}</td>
                      <td>{d.isSampleData && <EtiquetaEjemplo />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

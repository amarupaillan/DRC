'use client';

import { useEffect, useId, useState } from 'react';
import type { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import { areaVerificada, domina, evaluarAlternativa, type MedidaArea } from './evaluar-alternativas';

type Candidata = { nombre: 'B' | 'C'; corrida: PcbQaRun; comparacion: PcbQaComparison | null };
type Medidas = Record<string, MedidaArea | null>;

const formato = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });
const delta = new Intl.NumberFormat('es', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const medida = (area: number | null) => area === null ? 'No medido' : `${formato.format(area)} mm²`;

async function pedirArea(runId: string, signal: AbortSignal): Promise<MedidaArea | null> {
  try {
    const res = await fetch(`/api/pcbqa/metricas?runId=${encodeURIComponent(runId)}`, { signal, cache: 'no-store' });
    if (!res.ok) return null;
    const payload = await res.json() as { metricas?: MedidaArea | null };
    return payload.metricas ?? null;
  } catch {
    return null;
  }
}

export function AlternativasMedidas({ base, b, c, onAbrirRevision, onVerEvidencia }: {
  base: PcbQaRun;
  b: Candidata;
  c: Candidata | null;
  onAbrirRevision?: (run: PcbQaRun) => void;
  onVerEvidencia: (nombre: 'B' | 'C') => void;
}) {
  const [medidas, setMedidas] = useState<Medidas | null>(null);
  const titulo = useId();
  const idA = base.isSampleData ? null : base.runId;
  const idB = b.corrida.isSampleData ? null : b.corrida.runId;
  const idC = c && !c.corrida.isSampleData ? c.corrida.runId : null;

  useEffect(() => {
    const controller = new AbortController();
    const ids = [idA, idB, idC].filter((id): id is string => id !== null);
    void Promise.all(ids.map(async (id) => [id, await pedirArea(id, controller.signal)] as const)).then((pares) => {
      if (!controller.signal.aborted) setMedidas(Object.fromEntries(pares));
    });
    return () => controller.abort();
  }, [idA, idB, idC]);

  const areaBase = areaVerificada(base, medidas?.[base.runId] ?? null);
  const candidatas = (c ? [b, c] : [b]).map((candidata) => ({
    ...candidata,
    estado: evaluarAlternativa(base, candidata.corrida, candidata.comparacion, medidas?.[base.runId] ?? null,
      medidas?.[candidata.corrida.runId] ?? null),
  }));

  return (
    <section aria-labelledby={titulo} className="area">
      <div className="area__head">
        <h3 id={titulo} className="area__title">Alternativas medidas</h3>
        <span className="area__note">Área de A: {medida(areaBase)} · KiCad {base.engine.version}</span>
      </div>
      <p className="pq-empty">Se buscan menos mm² y más hallazgos resueltos. Una opción domina a otra si mejora una medida y mantiene o mejora la otra. Los hallazgos nuevos o las exclusiones incorporadas impiden recomendarla.</p>
      {medidas === null && <p className="pq-empty" aria-live="polite">Cargando medidas de las revisiones…</p>}
      <div className="area__scroll">
        <table>
          <thead><tr>
            <th scope="col">Variante</th><th scope="col">Área (mm²)</th><th scope="col">Hallazgos activos</th>
            <th scope="col">Cambios DRC</th><th scope="col">Decisión y evidencia</th>
          </tr></thead>
          <tbody>{candidatas.map(({ nombre, corrida, estado, comparacion }) => {
            const objetivos = estado.objetivos;
            const baseDomina = objetivos && areaBase !== null && domina({ areaMm2: areaBase, resueltos: 0 }, objetivos);
            const dominaOtra = objetivos && candidatas.find((otra) => otra.nombre !== nombre && otra.estado.objetivos && domina(otra.estado.objetivos, objetivos));
            const empateBase = objetivos && objetivos.areaMm2 === areaBase && objetivos.resueltos === 0;
            const conclusion = medidas === null ? 'Midiendo…' : objetivos
              ? baseDomina ? 'A conserva la ventaja' : dominaOtra ? `Dominada por ${dominaOtra.nombre}` : empateBase ? 'Empata con A' : 'En el frente de Pareto'
              : 'Sin recomendación';
            return (
              <tr key={corrida.runId}>
                <th scope="row">{nombre} · {corrida.revisionLabel || corrida.revisionId}
                  <div className="mono dim">{corrida.runId}</div>
                  {onAbrirRevision && <button type="button" className="pq-btn" onClick={() => onAbrirRevision(corrida)}>Abrir {nombre} en el visor</button>}
                </th>
                <td>{medida(estado.areaMm2)}
                  {estado.deltaAreaMm2 !== null && <div className="dim">{delta.format(estado.deltaAreaMm2)} mm² frente a A</div>}
                </td>
                <td>{estado.conteo ? `${estado.conteo.antes} → ${estado.conteo.despues}` : 'Sin medida comparable'}</td>
                <td>{estado.conteo ? <ul className="pq-list">
                  <li>{estado.conteo.resueltos} resueltos</li><li>{estado.conteo.nuevos} nuevos</li>
                  <li>{estado.conteo.movidos} movidos</li><li>{estado.conteo.excluidos} excluidos</li>
                </ul> : 'Sin medida comparable'}</td>
                <td className="pq-wrap"><strong>{conclusion}</strong>
                  <div className="dim" title={corrida.rulesHash ?? undefined}>
                    KiCad {corrida.engine.version} · {corrida.rulesHash ? `reglas ${corrida.rulesHash.slice(0, 12)}…` : 'sin reglas adjuntas'}
                  </div>
                  {medidas !== null && estado.bloqueos.length > 0 && <ul className="pq-list">
                    {Array.from(new Set(estado.bloqueos), (motivo) => <li key={motivo}>{motivo}</li>)}
                  </ul>}
                  {comparacion && <button type="button" className="pq-btn" onClick={() => onVerEvidencia(nombre)}>Ver reglas de A → {nombre}</button>}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </section>
  );
}

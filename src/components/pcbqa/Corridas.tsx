'use client';

import { useState, type FormEvent } from 'react';
import { PCBQA_UPLOAD_LIMITS, type PcbQaRun } from '@/contracts/pcbqa';
import { ResultadoCorrida } from '@/marco/marcas';
import { subirRevision, validarSubida, type CamposSubida, type Origen } from './datos';
import { EtiquetaEjemplo } from './etiquetas';

/** Hallazgos solo tienen sentido si el motor terminó; si no, «—», nunca 0 (RU-24). */
export const cuentaHallazgos = (r: PcbQaRun) => (r.result === 'findings' || r.result === 'no_findings' ? String(r.findings.length) : '—');

export function TablaCorridas({ runs, seleccion, onSeleccion, origen }: {
  runs: PcbQaRun[];
  seleccion: string | null;
  onSeleccion: (runId: string) => void;
  origen: Origen;
}) {
  return (
    <section className="area" aria-labelledby="t-corridas">
      <div className="area__head">
        <h2 className="area__title" id="t-corridas">Corridas</h2>
        <span className="area__count mono">{runs.length}</span>
      </div>
      {runs.length === 0 ? (
        <p className="pq-empty">
          {origen === 'servidor' ? <>El servidor de corridas no tiene ninguna todavía. <b>Sube una revisión</b> para crear la primera.</> : 'No hay corridas de ejemplo.'}
        </p>
      ) : (
        <div className="area__scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Corrida</th>
                <th scope="col">Rev.</th>
                <th scope="col">Resultado</th>
                <th scope="col" className="pq-r">Hall.</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr
                  key={r.runId}
                  className="pq-row"
                  tabIndex={0}
                  aria-selected={seleccion === r.runId}
                  onClick={() => onSeleccion(r.runId)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSeleccion(r.runId))}
                >
                  <th scope="row" className="name mono pq-wrap">
                    {r.runId}
                    <span className="cell-sub dim">{r.checkType} {r.isSampleData && <EtiquetaEjemplo />}</span>
                  </th>
                  <td className="mono">{r.revisionId}</td>
                  <td><ResultadoCorrida result={r.result} findings={r.findings} /></td>
                  <td className="mono pq-r">{cuentaHallazgos(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const MB = (b: number) => `${b / 1024 / 1024} MB`;

export function FormSubida({ onCreada, servidorConectado }: { onCreada: (run: PcbQaRun) => void; servidorConectado: boolean }) {
  const [c, setC] = useState<CamposSubida>({ board: null, project: null, rules: null, projectId: '', revisionId: '', revisionLabel: '' });
  const [errores, setErrores] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const set = (p: Partial<CamposSubida>) => {
    setC((v) => ({ ...v, ...p }));
    setAviso(null);
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validarSubida(c);
    setErrores(errs);
    if (errs.length) return;
    setEnviando(true);
    setAviso(null);
    const r = await subirRevision(c);
    setEnviando(false);
    if (r.ok) {
      setAviso({ ok: true, texto: `Corrida ${r.run.runId} registrada.` });
      onCreada(r.run);
    } else {
      setAviso({ ok: false, texto: r.motivo });
    }
  };

  const archivo = (campo: 'board' | 'project' | 'rules', ext: string, titulo: string) => (
    <label className="pq-field">
      <span>{titulo}</span>
      <span className={`pq-archivo${c[campo] ? ' is-lleno' : ''}`}>
        <input className="pq-archivo__input" type="file" accept={ext} onChange={(e) => set({ [campo]: e.target.files?.[0] ?? null })} />
        <span className="pq-archivo__boton" aria-hidden="true">Elegir archivo</span>
        <span className="pq-archivo__nombre mono">{c[campo]?.name ?? 'Ningún archivo'}</span>
      </span>
      <small className="mono">{ext} · hasta {MB(PCBQA_UPLOAD_LIMITS[campo])}</small>
    </label>
  );

  return (
    <section className="area" aria-labelledby="t-subir">
      <div className="area__head">
        <h2 className="area__title" id="t-subir">Subir revisión</h2>
        <span className="area__note">{servidorConectado ? 'POST /api/pcbqa/runs' : 'servidor de corridas no conectado'}</span>
      </div>
      <form className="pq-form" onSubmit={enviar} noValidate>
        {archivo('board', '.kicad_pcb', 'Placa (obligatoria)')}
        <div className="pq-row2">
          {archivo('project', '.kicad_pro', 'Proyecto')}
          {archivo('rules', '.kicad_dru', 'Reglas')}
        </div>
        <div className="pq-row2">
          <label className="pq-field">
            <span>Proyecto</span>
            <input className="pq-input mono" value={c.projectId} onChange={(e) => set({ projectId: e.target.value.trim() })} placeholder="placa-demo" spellCheck={false} />
          </label>
          <label className="pq-field">
            <span>Revisión</span>
            <input className="pq-input mono" value={c.revisionId} onChange={(e) => set({ revisionId: e.target.value.trim() })} placeholder="A" spellCheck={false} />
          </label>
        </div>
        <label className="pq-field">
          <span>Etiqueta de la revisión</span>
          <input className="pq-input" value={c.revisionLabel} onChange={(e) => set({ revisionLabel: e.target.value })} placeholder="Si queda vacía, se usa la revisión" />
        </label>
        <p className="pq-hint">Solo se comparan revisiones del mismo proyecto. El archivo se copia en el servidor con un nombre fijo; el original no se modifica.</p>
        {errores.length > 0 && (
          <ul className="pq-errors" role="alert">
            {errores.map((x) => <li key={x}>{x}</li>)}
          </ul>
        )}
        {aviso && (
          <div className={`pq-alert ${aviso.ok ? 'pq-alert--info' : 'pq-alert--bad'}`} role={aviso.ok ? 'status' : 'alert'}>
            <p>{aviso.texto}</p>
          </div>
        )}
        <div className="pq-actions">
          <button type="submit" className="pq-btn pq-btn--primary" disabled={enviando} aria-busy={enviando}>
            {enviando ? 'Subiendo…' : 'Subir y correr el DRC'}
          </button>
        </div>
      </form>
    </section>
  );
}

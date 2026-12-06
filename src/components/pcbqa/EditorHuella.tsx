'use client';

import { useId, useState, type FormEvent } from 'react';
import { PcbQaComparison, PcbQaRun } from '@/contracts/pcbqa';
import type { CambioHuella, VistaPreviaHuella } from '@/huecos/edicion/cambios';
import type { ComponenteInventario } from '../../../plataforma/src/kicad/inventario';

type Props = {
  run: PcbQaRun;
  componente: ComponenteInventario;
  onCreada: (run: PcbQaRun, comparacion?: PcbQaComparison) => void;
};
type Operacion = CambioHuella['operacion'];
type Preview = {
  cambio: CambioHuella;
  previewHash: string;
  vistaPrevia: VistaPreviaHuella;
  descripcion: string;
};

const numero = new Intl.NumberFormat('es', { maximumFractionDigits: 6 });
const mostrarEstado = (e: VistaPreviaHuella['despues']) => !e ? 'Quitada de la placa' : mostrarPosicion(e);
const mostrarPosicion = ({ x, y, giro, valor }: VistaPreviaHuella['antes']) =>
  `X ${numero.format(x)} mm · Y ${numero.format(y)} mm · ${numero.format(giro)}° · ${valor ?? 'sin valor'}`;

export function EditorHuella(props: Props) {
  return <FormularioHuella key={JSON.stringify([props.run.runId, props.run.boardHash, props.componente.id])} {...props} />;
}

function FormularioHuella({ run, componente, onCreada }: Props) {
  const id = useId();
  const [tipo, setTipo] = useState<Operacion['tipo']>('mover');
  const [dx, setDx] = useState('0');
  const [dy, setDy] = useState('0');
  const [giro, setGiro] = useState('90');
  const [valor, setValor] = useState(componente.valor ?? '');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pendiente, setPendiente] = useState<'previsualizar' | 'aplicar' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (run.isSampleData) return <p className="pq-hint">Sube esta placa como revisión para editar una huella.</p>;

  async function enviar(cambio: CambioHuella, previa?: Preview) {
    const modo = previa ? 'aplicar' : 'previsualizar';
    setPendiente(modo);
    setError(null);
    try {
      const res = await fetch('/api/pcbqa/edicion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseRunId: run.runId, boardHash: run.boardHash, cambio, modo, previewHash: previa?.previewHash }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? `El servidor respondió ${res.status}.`);
      if (previa) {
        setPreview(null);
        onCreada(PcbQaRun.parse(data.run), PcbQaComparison.parse(data.comparacion));
      } else {
        setPreview({
          cambio,
          previewHash: data.previewHash,
          vistaPrevia: data.vistaPrevia,
          descripcion: data.descripcion,
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPendiente(null);
    }
  }

  function previsualizar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPreview(null);
    const operacion: Operacion = tipo === 'quitar' || tipo === 'desbloquear' ? { tipo }
      : tipo === 'valor' ? { tipo, valor }
      : tipo === 'girar' ? { tipo, grados: Number(giro) }
      : { tipo, dxMm: Number(dx), dyMm: Number(dy) };
    void enviar({ tipo: 'editar_huella', componenteId: componente.id, operacion });
  }

  const referencia = componente.referencia ?? componente.huella;
  return (
    <section className="dx-editar" aria-labelledby={id}>
      <h3 id={id}>Editar huella {referencia}</h3>
      <form className="dx-editar__form" onSubmit={previsualizar} onChange={() => { setPreview(null); setError(null); }}>
        <fieldset className="pq-row2" disabled={pendiente !== null}>
          <legend className="sr-only">Operación de la huella</legend>
          <label className="pq-field">
            <span>Cambio</span>
            <select className="pq-input" value={tipo} onChange={(e) => setTipo(e.target.value as Operacion['tipo'])}>
              <option value="mover">Mover</option>
              <option value="girar">Girar</option>
              <option value="valor">Cambiar valor</option>
              <option value="quitar">Quitar pieza</option>
              <option value="desbloquear">Quitar el bloqueo</option>
            </select>
          </label>
          {tipo === 'mover' && <>
            <label className="pq-field"><span>Desplazamiento X (mm)</span><input className="pq-input mono" type="number" required min={-50} max={50} step="any" value={dx} onChange={(e) => setDx(e.target.value)} /></label>
            <label className="pq-field"><span>Desplazamiento Y (mm)</span><input className="pq-input mono" type="number" required min={-50} max={50} step="any" value={dy} onChange={(e) => setDy(e.target.value)} /></label>
          </>}
          {tipo === 'girar' && <label className="pq-field"><span>Giro relativo (°)</span><input className="pq-input mono" type="number" required min={-359} max={359} step="any" value={giro} onChange={(e) => setGiro(e.target.value)} /></label>}
          {tipo === 'quitar' && <p className="pq-hint">Quita la pieza y el cobre de sus redes que quede suelto. Las demás redes no cambian. El DRC dice si algo quedó sin unir. La función eléctrica no se mide aquí.</p>}
          {tipo === 'desbloquear' && <p className="pq-hint">Quita el candado de KiCad en una revisión nueva. La pieza no se mueve. Después puedes moverla o quitarla en otra revisión. El agente nunca quita bloqueos.</p>}
          {tipo === 'valor' && <label className="pq-field"><span>Nuevo valor</span><input className="pq-input mono" required maxLength={120} value={valor} onChange={(e) => setValor(e.target.value)} /></label>}
        </fieldset>
        <button type="submit" className="pq-btn" disabled={pendiente !== null}>{pendiente === 'previsualizar' ? 'Preparando vista previa…' : 'Previsualizar cambio'}</button>
      </form>
      {error && <p className="pq-alert pq-alert--bad" role="alert">{error}</p>}
      {preview && (
        <section className="dx-editar__resultado" aria-live="polite" aria-busy={pendiente === 'aplicar'}>
          <h4>Vista previa de {referencia}</h4>
          <p>{preview.descripcion}</p>
          <dl>
            <dt>Antes</dt><dd>{mostrarEstado(preview.vistaPrevia.antes)}</dd>
            <dt>Después</dt><dd>{mostrarEstado(preview.vistaPrevia.despues)}</dd>
            {preview.vistaPrevia.poda && <><dt>Cobre podado</dt><dd>{preview.vistaPrevia.poda.tramos} tramos · {preview.vistaPrevia.poda.vias} vías · {preview.vistaPrevia.poda.zonas} zonas{preview.vistaPrevia.poda.redesSinCobre.length ? ` · redes que quedan sin cobre: ${preview.vistaPrevia.poda.redesSinCobre.join(', ')}` : ''}</dd></>}
            <dt>Redes de la huella</dt><dd>{preview.vistaPrevia.redes.join(', ') || 'Sin redes declaradas'}</dd>
            <dt>Paridad con esquema</dt><dd>{preview.vistaPrevia.despues === null ? 'Pendiente: el esquema todavía tiene esta pieza' : preview.vistaPrevia.paridadPendiente ? 'Pendiente de contrastar el valor con el esquema' : 'El cambio conserva valor, pads y redes'}</dd>
          </dl>
          <div className="pq-row2">
            <button type="button" className="pq-btn" disabled={pendiente !== null} onClick={() => setPreview(null)}>Cancelar vista previa</button>
            <button type="button" className="dx-btn dx-btn--primary dx-btn--sm" disabled={pendiente !== null} onClick={() => void enviar(preview.cambio, preview)}>
              <span className="dx-btn__label">{pendiente === 'aplicar' ? 'Creando y midiendo…' : 'Confirmar, crear revisión y medir'}</span>
            </button>
          </div>
        </section>
      )}
    </section>
  );
}

'use client';

import { useId, useState, type FormEvent } from 'react';
import { ESTADOS_HUELLA, ORIGENES_HUELLA, ROLES_HUELLA, type CorreccionHuella, type FichaHuella, type RolHuella }
  from '../../../plataforma/src/diseno/clasificar-huellas';

export type GuardarCorreccion = (contenido: { rol: RolHuella | null; motivo: string } | null) => boolean;

export function ClasificacionHuella({ ficha, correccion, guardar }: {
  ficha: FichaHuella;
  correccion?: CorreccionHuella;
  guardar?: GuardarCorreccion;
}) {
  const [error, setError] = useState('');
  const id = useId();
  const obsoleta = correccion && correccion.revisionEvidencia !== ficha.revisionEvidencia;
  function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const datos = new FormData(event.currentTarget);
    const rol = String(datos.get('rol') ?? '');
    const motivo = String(datos.get('motivo') ?? '').trim();
    if (!motivo) { setError('Escribe el motivo de la revisión.'); return; }
    setError(guardar?.({ rol: Object.hasOwn(ROLES_HUELLA, rol) ? rol as RolHuella : null, motivo })
      ? '' : 'No se pudo guardar en este navegador.');
  }

  return <div className="capas-explorador__clasificacion">
    <p><strong>{ficha.primaria ? ROLES_HUELLA[ficha.primaria.rol] : 'Función desconocida'}</strong>
      {' · '}{ESTADOS_HUELLA[ficha.estado]}{ficha.requiereRevision ? ' · Por revisar' : ''}</p>
    {ficha.secundarias.length > 0 && <p>También {ficha.secundarias.map((f) => `${ROLES_HUELLA[f.rol]} (${ESTADOS_HUELLA[f.confianza].toLowerCase()})`).join(', ')}</p>}
    {ficha.bloque && <p>Bloque {ficha.bloque.nombre} · {ESTADOS_HUELLA[ficha.bloque.confianza]}</p>}
    {ficha.evidencia.length > 0 && <details>
      <summary>Evidencia de clasificación</summary>
      <ul>{ficha.evidencia.map((e) => <li key={`${e.regla}:${e.fuente}:${e.detalle}`}>
        <strong>{ORIGENES_HUELLA[e.origen]} · {e.fuente}</strong> · {e.detalle} <span className="mono">{e.regla}</span>
      </li>)}</ul>
    </details>}
    {obsoleta && <p>La evidencia cambió. Revisa la corrección anterior antes de confirmarla.</p>}
    {guardar && <details>
      <summary>Revisar función</summary>
      <form key={JSON.stringify(correccion)} onSubmit={enviar}>
        <div>
          <label htmlFor={id}>Función</label>
          <select id={id} name="rol" defaultValue={correccion ? correccion.rol ?? '' : ficha.primaria?.rol ?? ''}>
            <option value="">Desconocida</option>
            {Object.entries(ROLES_HUELLA).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
          </select>
        </div>
        <label>Motivo o fuente <input type="text" name="motivo" required maxLength={240} defaultValue={correccion?.motivo} /></label>
        <button type="submit">Guardar en este navegador</button>
        {correccion && <button type="button" onClick={() => setError(guardar(null) ? '' : 'No se pudo quitar la corrección.')}>
          Quitar corrección
        </button>}
        {error && <p role="alert">{error}</p>}
      </form>
    </details>}
  </div>;
}

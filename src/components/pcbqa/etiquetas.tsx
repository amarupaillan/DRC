/**
 * Etiquetas de estado del panel. Mismas formas y clases que `src/marco/marcas.tsx`
 * (forma + color + texto); se replican acá porque el marco no exporta `Etiqueta`. Pedido a Base.
 */
import type { PcbQaComparison, PcbQaFinding } from '@/contracts/pcbqa';
import { severidadMotor } from './severidad-motor';

type Tono = 'ok' | 'warn' | 'bad' | 'neutral' | 'accent';
type Forma = 'lleno' | 'medio' | 'hueco' | 'rombo' | 'triangulo' | 'raya';

function Marca({ forma }: { forma: Forma }) {
  return (
    <svg viewBox="0 0 8 8" aria-hidden="true">
      {forma === 'lleno' && <circle cx="4" cy="4" r="3.5" fill="currentColor" />}
      {forma === 'medio' && (
        <>
          <circle cx="4" cy="4" r="3" fill="none" stroke="currentColor" />
          <path d="M4 1a3 3 0 0 0 0 6z" fill="currentColor" />
        </>
      )}
      {forma === 'hueco' && <rect x="1" y="1" width="6" height="6" fill="none" stroke="currentColor" />}
      {forma === 'rombo' && <path d="M4 0.5 7.5 4 4 7.5 0.5 4z" fill="currentColor" />}
      {forma === 'triangulo' && <path d="M4 0.8 7.6 7.2H0.4z" fill="currentColor" />}
      {forma === 'raya' && <rect x="0.5" y="3" width="7" height="2" fill="currentColor" />}
    </svg>
  );
}

export function Etiqueta({ tono, forma, texto, title }: { tono: Tono; forma: Forma; texto: string; title?: string }) {
  return (
    <span className={`tag ${tono === 'accent' ? 'pq-tag--accent' : `tag--${tono}`}`} title={title}>
      <Marca forma={forma} />
      {texto}
    </span>
  );
}

export const EtiquetaEjemplo = () => <Etiqueta tono="warn" forma="medio" texto="EJEMPLO" title="Dato escrito a mano: ningún motor lo produjo (isSampleData)" />;

export function Severidad({ f }: { f: Pick<PcbQaFinding, 'engineSeverity' | 'excluded'> }) {
  const severity = severidadMotor(f);
  if (severity === 'exclusion') return <Etiqueta tono="neutral" forma="raya" texto="EXCLUIDO" title="El reporte lo trae como excluido. No cuenta como corregido." />;
  if (severity === 'unknown') return <Etiqueta tono="warn" forma="hueco" texto="SEVERIDAD NO RECONOCIDA" title={f.engineSeverity} />;
  return severity === 'error' ? <Etiqueta tono="bad" forma="rombo" texto="ERROR" /> : <Etiqueta tono="warn" forma="triangulo" texto="AVISO" />;
}

const COMPARACION: Record<PcbQaComparison['items'][number]['status'], [Tono, Forma, string]> = {
  resolved: ['ok', 'lleno', 'RESUELTO'],
  new: ['bad', 'rombo', 'NUEVO'],
  still_present: ['bad', 'medio', 'SIGUE'],
  moved: ['warn', 'triangulo', 'MOVIDO'],
  excluded: ['neutral', 'raya', 'EXCLUIDO'],
  not_comparable: ['neutral', 'hueco', 'NO COMPARABLE'],
};
export function EstadoComparacion({ status }: { status: keyof typeof COMPARACION }) {
  const [t, f, x] = COMPARACION[status];
  return <Etiqueta tono={t} forma={f} texto={x} />;
}

const VERIFICACION: Record<PcbQaFinding['verification']['status'], [Tono, Forma, string]> = {
  pending: ['neutral', 'hueco', 'PENDIENTE'],
  resolved: ['ok', 'lleno', 'RESUELTO'],
  still_present: ['bad', 'medio', 'SIGUE'],
  moved: ['warn', 'triangulo', 'MOVIDO'],
  excluded: ['neutral', 'raya', 'EXCLUIDO'],
  not_comparable: ['neutral', 'hueco', 'NO COMPARABLE'],
};
export function EstadoVerificacion({ status }: { status: keyof typeof VERIFICACION }) {
  const [t, f, x] = VERIFICACION[status];
  return <Etiqueta tono={t} forma={f} texto={x} />;
}

export function EstadoValidacion({ estado }: { estado: 'aceptada' | 'rechazada' }) {
  return estado === 'aceptada'
    ? <Etiqueta tono="ok" forma="lleno" texto="PASA LA VALIDACIÓN" />
    : <Etiqueta tono="bad" forma="rombo" texto="RECHAZADA" />;
}

export function EstadoDecision({ decision }: { decision: 'aprobada' | 'rechazada' }) {
  return decision === 'aprobada'
    ? <Etiqueta tono="accent" forma="lleno" texto="APROBADA" title="Aprobada por la persona. No se aplicó ningún cambio." />
    : <Etiqueta tono="neutral" forma="hueco" texto="RECHAZADA" />;
}

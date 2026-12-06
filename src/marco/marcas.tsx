import type { HuecoEstadoTipo } from '@/contracts/huecos';
import type { PcbQaFinding, PcbQaResult } from '@/contracts/pcbqa';

type Tono = 'ok' | 'warn' | 'bad' | 'neutral';
type Forma = 'lleno' | 'medio' | 'hueco' | 'rombo' | 'triangulo';

/** Una forma distinta por estado: el color nunca es la única señal. */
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
    </svg>
  );
}

function Etiqueta({ tono, forma, texto }: { tono: Tono; forma: Forma; texto: string }) {
  return (
    <span className={`tag tag--${tono}`}>
      <Marca forma={forma} />
      {texto}
    </span>
  );
}

const HUECO: Record<HuecoEstadoTipo, [Tono, Forma, string]> = {
  conectado: ['ok', 'lleno', 'CONECTADO'],
  ejemplo: ['warn', 'medio', 'EJEMPLO'],
  sin_conectar: ['neutral', 'hueco', 'SIN CONECTAR'],
  error: ['bad', 'rombo', 'ERROR'],
};

/** `no_findings` dice «sin hallazgos», nunca «aprobado» (RU-2). */
const RESULTADO: Record<PcbQaResult, [Tono, Forma, string]> = {
  no_findings: ['ok', 'lleno', 'SIN HALLAZGOS'],
  findings: ['warn', 'triangulo', 'HALLAZGOS · REVISAR SEVERIDAD'],
  tool_error: ['warn', 'triangulo', 'ERROR DE MOTOR'],
  not_executed: ['neutral', 'hueco', 'NO EJECUTADA'],
};

export function EstadoHueco({ tipo }: { tipo: HuecoEstadoTipo }) {
  const [tono, forma, texto] = HUECO[tipo];
  return <Etiqueta tono={tono} forma={forma} texto={texto} />;
}

export function ResultadoCorrida({ result, findings }: { result: PcbQaResult; findings?: readonly PcbQaFinding[] }) {
  if (result === 'findings' && findings) {
    const excluido = (f: PcbQaFinding) => f.excluded || f.engineSeverity.toLowerCase() === 'exclusion';
    const errores = findings.filter(f => !excluido(f) && f.engineSeverity.toLowerCase() === 'error').length;
    const avisos = findings.filter(f => !excluido(f) && f.engineSeverity.toLowerCase() === 'warning').length;
    const excluidos = findings.filter(excluido).length;
    const desconocidos = findings.length - errores - avisos - excluidos;
    return <Etiqueta tono={errores ? 'bad' : 'warn'} forma={errores ? 'rombo' : 'triangulo'} texto={`${errores} ERRORES · ${avisos} AVISOS · ${excluidos} EXCLUIDOS${desconocidos ? ` · ${desconocidos} SIN SEVERIDAD RECONOCIDA` : ''}`} />;
  }
  const [tono, forma, texto] = RESULTADO[result];
  return <Etiqueta tono={tono} forma={forma} texto={texto} />;
}

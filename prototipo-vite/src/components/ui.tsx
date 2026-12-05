import { Check, CircleHelp, Minus, TriangleAlert, Upload, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StepStatus } from '../lib/engine';

const STATUS: Record<StepStatus | 'espera', { label: string; icon: ReactNode }> = {
  pasa: { label: 'pasa', icon: <Check aria-hidden="true" /> },
  falla: { label: 'falla', icon: <X aria-hidden="true" /> },
  omitida: { label: 'omitida', icon: <Minus aria-hidden="true" /> },
  sin_interprete: { label: 'sin interpretar', icon: <CircleHelp aria-hidden="true" /> },
  espera: { label: 'en espera', icon: <span aria-hidden="true">·</span> },
};

export function Status({ value, iconOnly }: { value: StepStatus | 'espera'; iconOnly?: boolean }) {
  const s = STATUS[value];
  return (
    <span className={`st ${value}`}>
      {s.icon}
      <span className={iconOnly ? 'sr-only' : undefined}>{s.label}</span>
    </span>
  );
}

export function FileButton({ accept, multiple, onFiles, children, primary }: { accept: string; multiple?: boolean; onFiles: (files: File[]) => void; children: ReactNode; primary?: boolean }) {
  return (
    <label className={`btn${primary ? ' primary' : ''}`}>
      <Upload aria-hidden="true" />
      {children}
      <input
        type="file"
        className="sr-only"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

export function Alert({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return (
    <div className={`alert${warn ? ' warn' : ''}`} role={warn ? 'status' : 'alert'}>
      <TriangleAlert aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

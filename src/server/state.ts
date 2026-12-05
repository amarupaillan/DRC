import path from 'node:path';

/** Carpeta de estado del servidor. Las corridas van en `<stateDir>/pcbqa/runs/<runId>/` (RU-4). No entra a git. */
export function stateDir(): string {
  return process.env.PCBQA_STATE_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), '.pcbqa-state');
}

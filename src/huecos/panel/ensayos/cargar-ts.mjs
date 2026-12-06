// Node 24: resolución local para los ensayos CLI sin compilar ni instalar dependencias.
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const raiz = fileURLToPath(new URL('../../../../', import.meta.url));
registerHooks({ resolve(specifier, context, next) {
  let ruta = specifier.startsWith('@/') ? raiz + specifier.slice(2) : null;
  if (!ruta && /^\.\.?\//.test(specifier) && context.parentURL?.startsWith('file:')) ruta = fileURLToPath(new URL(specifier, context.parentURL));
  if (ruta) for (const ext of ['', '.ts', '.js', '.mjs', '/index.ts']) {
    const f = ruta + ext;
    if (existsSync(f) && statSync(f).isFile()) return next(pathToFileURL(f).href, context);
  }
  return next(specifier, context);
} });

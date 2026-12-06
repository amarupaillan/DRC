#!/usr/bin/env node
/**
 * Demo «PCB personalizada desde un solo prompt».
 *
 *   npm run demo                      verifica dependencias y levanta el panel en :3000
 *   npm run demo -- --puerto 3020     otro puerto
 *   npm run demo -- --verificar       solo verifica, no levanta nada
 *   npm run demo -- --instalar        descarga Freerouting 2.6.0 (hash verificado) y Java 25 si faltan
 *
 * El planificador usa Claude Code local (PCBQA_DISENO_PROVEEDOR=claude) salvo que el entorno
 * diga otra cosa. Nada de esto toca el estado de otras sesiones: cada carpeta usa su .pcbqa-state.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const valor = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const puerto = Number(valor('--puerto', '3000'));
const HOME = os.homedir();

const JAR = path.join(HOME, '.cache/drc-freerouting/freerouting-2.6.0.jar');
const JAR_URL = 'https://github.com/freerouting/freerouting/releases/download/v2.6.0/freerouting-2.6.0.jar';
const JAR_SHA = 'a2929fe37767a71d119f52ac99a1615a9aa2b0538742fa514ddafd72a7785729';
const JAVA_DIR = path.join(HOME, '.cache/drc-java25');
const JAVA_URL = `https://api.adoptium.net/v3/binary/latest/25/ga/mac/${process.arch === 'arm64' ? 'aarch64' : 'x64'}/jre/hotspot/normal/eclipse`;
const KICAD_CLI = process.env.PCBQA_KICAD_CLI || '/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli';
const KICAD_PY = process.env.PCBQA_KICAD_PYTHON || '/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3';
const PROVEEDOR = process.env.PCBQA_DISENO_PROVEEDOR || 'claude';
const CLAUDE = process.env.PCBQA_CLAUDE_BIN || [path.join(HOME, '.local/bin/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude'].find(existsSync) || '/opt/homebrew/bin/claude';

const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const correr = (bin, a) => spawnSync(bin, a, { encoding: 'utf8', timeout: 30000 });

function javaLocal() {
  if (process.env.PCBQA_JAVA) return process.env.PCBQA_JAVA;
  if (!existsSync(JAVA_DIR)) return null;
  const jdk = readdirSync(JAVA_DIR).find((d) => d.startsWith('jdk-25'));
  return jdk ? path.join(JAVA_DIR, jdk, 'Contents/Home/bin/java') : null;
}

async function descargar(url, destino) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw Error(`HTTP ${res.status} al descargar ${url}`);
  const tmp = `${destino}.part`;
  const { writeFile } = await import('node:fs/promises');
  await writeFile(tmp, Buffer.from(await res.arrayBuffer()));
  renameSync(tmp, destino);
}

async function instalar() {
  if (!existsSync(JAR) || sha(JAR) !== JAR_SHA) {
    mkdirSync(path.dirname(JAR), { recursive: true });
    console.log('Descargando Freerouting 2.6.0…');
    await descargar(JAR_URL, JAR);
    if (sha(JAR) !== JAR_SHA) { rmSync(JAR); throw Error('El SHA256 de Freerouting no coincide. Se borró la descarga.'); }
  }
  if (!javaLocal() && process.platform === 'darwin') {
    mkdirSync(JAVA_DIR, { recursive: true });
    console.log('Descargando Java 25 (Temurin JRE)…');
    const tgz = path.join(JAVA_DIR, 'jre.tgz');
    await descargar(JAVA_URL, tgz);
    const t = spawnSync('tar', ['xzf', tgz, '-C', JAVA_DIR], { stdio: 'inherit' });
    rmSync(tgz);
    if (t.status !== 0) throw Error('No se pudo descomprimir Java 25.');
  }
}

function verificar() {
  const java = javaLocal() || '/usr/bin/java';
  const checks = [
    ['KiCad 10 (kicad-cli)', () => { const r = correr(KICAD_CLI, ['version']); return r.status === 0 && /^10\./.test(r.stdout.trim()) ? r.stdout.trim() : null; }],
    ['Python de KiCad con pcbnew', () => { const r = correr(KICAD_PY, ['-c', 'import pcbnew;print(pcbnew.Version())']); return r.status === 0 ? r.stdout.trim().split('\n').pop() : null; }],
    ['Java 25', () => { const r = correr(java, ['-version']); const v = `${r.stderr}${r.stdout}`.match(/version "(25\.[^"]*)"/); return v ? `${v[1]} · ${java}` : null; }],
    ['Freerouting 2.6.0 (SHA256)', () => (existsSync(JAR) && sha(JAR) === JAR_SHA ? 'hash verificado' : null)],
    ...(PROVEEDOR === 'claude' ? [['Claude Code (planificador)', () => { const r = correr(CLAUDE, ['--version']); return r.status === 0 ? r.stdout.trim() : null; }]] : []),
  ];
  let ok = true;
  for (const [nombre, fn] of checks) {
    let r = null;
    try { r = fn(); } catch { r = null; }
    console.log(`${r ? '✓' : '✗'} ${nombre}${r ? ` — ${r}` : ' — falta'}`);
    if (!r) ok = false;
  }
  if (PROVEEDOR !== 'claude') console.log('Proveedor VibeProxy: verifica la respuesta del agente en la interfaz; este control comprueba solo las herramientas CAD.');
  return { ok, java };
}

if (flag('--instalar')) await instalar();
const { ok, java } = verificar();
if (!ok) {
  console.error('\nFaltan dependencias. Prueba: npm run demo -- --instalar  (KiCad 10 y Claude Code se instalan aparte).');
  process.exit(1);
}
if (flag('--verificar')) process.exit(0);

const env = { ...process.env, PCBQA_JAVA: java, PCBQA_CLAUDE_BIN: CLAUDE, PCBQA_DISENO_PROVEEDOR: PROVEEDOR };
console.log(`\nPanel: http://127.0.0.1:${puerto}/pcbqa/crear  ·  planificador: ${env.PCBQA_DISENO_PROVEEDOR}\n`);
const next = path.join(process.cwd(), 'node_modules/next/dist/bin/next');
const hijo = spawn(process.execPath, [next, 'dev', '-p', String(puerto), '-H', '127.0.0.1'], { env, stdio: 'inherit' });
hijo.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));

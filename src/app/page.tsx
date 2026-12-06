import Link from 'next/link';
import { PCBQA_CONTRACT_VERSION } from '@/contracts/pcbqa';
import { estadoDelMarco } from '@/marco/estado';
import { EstadoHueco, ResultadoCorrida } from '@/marco/marcas';
import { kicadCliStatus } from '@/server/kicad/locate';
import { loadExamples } from '@/server/examples';

export const dynamic = 'force-dynamic';

const SESION = { base: 'Base', motores: 'Motores', panel: 'Panel', equipo: 'Equipo' } as const;

export default async function Marco() {
  const [huecos, kicad, ejemplos] = await Promise.all([
    estadoDelMarco(),
    kicadCliStatus(),
    loadExamples().catch(() => null),
  ]);
  const cuenta = (t: string) => huecos.filter((h) => h.estado.tipo === t).length;

  return (
    <>
      <header className="bar">
        <span className="bar__name">PCB QA</span>
        <span className="bar__sep">/</span>
        <span>Marco</span>
        <div className="bar__meta mono">
          <span>contrato <b>{PCBQA_CONTRACT_VERSION}</b></span>
          <span>kicad-cli <b>{kicad.available ? kicad.version : 'no encontrado'}</b></span>
        </div>
      </header>

      <main className="page">
        <section className="area" aria-labelledby="t-trabajar">
          <div className="area__head">
            <h1 className="area__title" id="t-trabajar">Trabajar en una PCB</h1>
            <span className="area__note">Elige un diseño o empieza uno nuevo.</span>
          </div>
          <nav className="workspace-actions" aria-label="Trabajo con placas">
            <Link href="/pcbqa/biblioteca"><strong>Mis diseños</strong><span>Proyectos, revisiones y archivo recuperable.</span></Link>
            <Link href="/pcbqa/crear?nueva=1"><strong>Crear PCB</strong><span>Describe el producto y revisa un plan antes de generar.</span></Link>
            <Link href="/pcbqa#testear"><strong>Testear PCB</strong><span>Comprueba una revisión y consulta su evidencia.</span></Link>
            <Link href="/pcbqa#modificar"><strong>Modificar PCB</strong><span>Propón cambios y compruébalos en una copia.</span></Link>
          </nav>
        </section>
        <section className="area" aria-labelledby="t-huecos">
          <div className="area__head">
            <h2 className="area__title" id="t-huecos">Estado del sistema</h2>
            <span className="area__note">Cada pieza del sistema enchufa en uno. Un hueco vacío lo dice.</span>
            <span className="area__count mono">
              {cuenta('conectado')} conectados · {cuenta('ejemplo')} con ejemplo · {cuenta('sin_conectar')} sin conectar · {cuenta('error')} con error
            </span>
          </div>
          <div className="area__scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">N.º</th>
                  <th scope="col">Hueco</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Detalle</th>
                  <th scope="col">Entra</th>
                  <th scope="col">Sale</th>
                  <th scope="col">Sesión</th>
                </tr>
              </thead>
              <tbody>
                {huecos.map((h) => (
                  <tr key={h.id} className={h.estado.tipo === 'sin_conectar' ? 'vacio' : undefined}>
                    <td className="num">{String(h.n).padStart(2, '0')}</td>
                    <th scope="row" className="name">
                      {h.estado.ruta ? <Link href={h.estado.ruta}>{h.nombre}</Link> : h.nombre}
                    </th>
                    <td><EstadoHueco tipo={h.estado.tipo} /></td>
                    <td>{h.estado.detalle}</td>
                    <td className="dim">{h.entra}</td>
                    <td className="dim">{h.sale}</td>
                    <td className="dim mono">{SESION[h.sesion]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="area" aria-labelledby="t-ejemplos">
          <div className="area__head">
            <h2 className="area__title" id="t-ejemplos">Corridas de ejemplo</h2>
            <span className="area__note">Datos escritos a mano. Ningún motor los produjo.</span>
            <span className="area__count mono">{ejemplos ? `${ejemplos.runs.length} corridas` : 'no se pudieron leer'}</span>
          </div>
          {ejemplos && (
            <div className="area__scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Corrida</th>
                    <th scope="col">Revisión</th>
                    <th scope="col">Prueba</th>
                    <th scope="col">Resultado</th>
                    <th scope="col">Hallazgos</th>
                    <th scope="col">Motor</th>
                    <th scope="col">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {ejemplos.runs.map((r) => (
                    <tr key={r.runId}>
                      <th scope="row" className="name mono">{r.runId}</th>
                      <td className="mono">{r.revisionId}</td>
                      <td className="mono">{r.checkType}</td>
                      <td><ResultadoCorrida result={r.result} /></td>
                      <td className="mono">{r.result === 'findings' || r.result === 'no_findings' ? r.findings.length : '—'}</td>
                      <td className="mono dim">{r.engine.name} {r.engine.version}</td>
                      <td className="dim">{r.toolError?.message ?? r.notExecutedReason ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="limits">
            <li>«Sin hallazgos» significa que el motor terminó y el reporte no trae entradas. No significa que la placa funcione.</li>
            <li>Una corrida con error de motor o no ejecutada no cuenta como aprobada.</li>
          </ul>
        </section>
      </main>
    </>
  );
}

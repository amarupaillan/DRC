import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dirEstado } from "../rutas.ts";
import { hashJson, sha256 } from "../util/hash.ts";

// Estado agregado: piezas o segmentos de la revisión admisible. Una fusión
// verificada avanza un estado y un rechazo conserva la revisión de origen.
export class MemoriaMarkov {
  private db: DatabaseSync;

  constructor(carpeta = dirEstado()) {
    mkdirSync(carpeta, { recursive: true });
    this.db = new DatabaseSync(join(carpeta, "markov-v1.sqlite"));
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS transicion (
        id TEXT PRIMARY KEY, contexto TEXT NOT NULL, estado INTEGER NOT NULL,
        accion TEXT NOT NULL, destino INTEGER NOT NULL, evidencia TEXT NOT NULL,
        CHECK (destino IN (estado, estado - 1))
      );
      CREATE INDEX IF NOT EXISTS por_estado ON transicion(contexto, estado, accion);
      CREATE TABLE IF NOT EXISTS preferencia (
        contexto TEXT NOT NULL, estado INTEGER NOT NULL, accion TEXT NOT NULL,
        valor TEXT NOT NULL CHECK (valor IN ('priorizar','postergar','neutral')),
        PRIMARY KEY (contexto, estado, accion)
      );
    `);
  }

  [Symbol.dispose]() { this.db.close(); }

  ordenar<T extends { accion: string }>(contexto: string, estado: number, candidatas: T[]) {
    const filas = this.db.prepare(`
      SELECT accion, count(*) AS ensayos, sum(destino < estado) AS avances,
             coalesce(valor, 'neutral') AS preferencia
      FROM transicion LEFT JOIN preferencia USING (contexto, estado, accion)
      WHERE contexto = ? AND estado = ? GROUP BY accion
    `).all(contexto, estado);
    const patrones = new Map(filas.map(f => [String(f.accion), f]));
    const total = filas.reduce((suma, f) => suma + Number(f.ensayos), 0);
    return candidatas.map(candidata => {
      const fila = patrones.get(candidata.accion);
      const ensayos = Number(fila?.ensayos ?? 0);
      const avances = Number(fila?.avances ?? 0);
      const preferencia = String(fila?.preferencia ?? "neutral");
      const probabilidadAvance = (avances + 1) / (ensayos + 2);
      const exploracion = 0.5 * Math.sqrt(Math.log1p(total) / (ensayos + 1));
      const ajuste = preferencia === "priorizar" ? 0.5 : preferencia === "postergar" ? -0.5 : 0;
      const prioridad = probabilidadAvance + exploracion + ajuste;
      const decision = { contexto, estado, accion: candidata.accion, ensayos, avances,
        probabilidadAvance, exploracion, preferencia, prioridad };
      return { candidata, decision };
    }).sort((a, b) => b.decision.prioridad - a.decision.prioridad);
  }

  observar(decision: { contexto: string; estado: number; accion: string }, aceptable: boolean,
           evidencia: string) {
    const { contexto, estado, accion } = decision;
    const archivo = resolve(evidencia);
    const destino = aceptable ? estado - 1 : estado;
    const id = hashJson([contexto, estado, accion, destino, archivo, sha256(readFileSync(archivo))]);
    this.db.prepare(`
      INSERT INTO transicion VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
    `).run(id, contexto, estado, accion, destino, archivo);
    return id;
  }

  preferir(id: string, valor: string) {
    if (!["priorizar", "postergar", "neutral"].includes(valor))
      throw Error("Usa priorizar, postergar o neutral.");
    const fila = this.db.prepare("SELECT contexto, estado, accion, evidencia FROM transicion WHERE id = ?").get(id);
    if (!fila) throw Error("Observación desconocida en este directorio de estado.");
    this.db.prepare(`
      INSERT INTO preferencia VALUES (?, ?, ?, ?)
      ON CONFLICT(contexto, estado, accion) DO UPDATE SET valor = excluded.valor
    `).run(fila.contexto, fila.estado, fila.accion, valor);
    return { ...fila, observacion: id, preferencia: valor };
  }
}

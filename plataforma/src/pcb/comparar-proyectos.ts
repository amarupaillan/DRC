import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { hashJson } from "../util/hash.ts";
import { guardar, verificar } from "./verificar.ts";

type Inventario = {
  componentes: Record<
    string,
    { valor: string; huella: string; dnp: boolean; excluir_bom: boolean }
  >;
  pines: Record<string, string>;
};
function diferencias<T>(a: Record<string, T>, b: Record<string, T>) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .sort()
    .flatMap((clave) => {
      if (
        Object.hasOwn(a, clave) &&
        Object.hasOwn(b, clave) &&
        hashJson(a[clave]) === hashJson(b[clave])
      )
        return [];
      return [{ clave, antes: a[clave] ?? null, despues: b[clave] ?? null }];
    });
}
// Los dos proyectos son revisiones que el llamante declara relacionadas.
// Las diferencias de inventario siguen siendo descriptivas con reglas cambiadas.
export async function compararProyectos(
  origen: string,
  variante: string,
  salida: string,
) {
  const archivos = [realpathSync(origen), realpathSync(variante)];
  const destino = join(
    realpathSync(dirname(resolve(salida))),
    basename(resolve(salida)),
  );
  for (const p of archivos)
    if (destino === dirname(p) || destino.startsWith(dirname(p) + sep))
      throw Error("La comparación debe guardarse fuera de ambos proyectos.");
  mkdirSync(destino);
  const dirs = ["origen", "variante"].map((d) => join(destino, d));
  const mediciones = [];
  for (let i = 0; i < 2; i++)
    mediciones.push(await verificar(archivos[i], dirs[i]));
  const [a, b] = mediciones;
  const motivos: string[] = [];
  const raizProyecto = (p: string) => basename(p, extname(p));
  if (raizProyecto(origen) !== raizProyecto(variante))
    motivos.push("nombre_de_proyecto_distinto");
  if (!a.version || a.version !== b.version)
    motivos.push("version_distinta_o_ausente");
  if (!a.rulesHash || a.rulesHash !== b.rulesHash)
    motivos.push("reglas_distintas_o_ausentes");
  const config = (m: typeof a) =>
    Object.fromEntries(
      Object.entries(m.entradas).filter(([p]) =>
        /(?:\.kicad_(?:pro|dru|sym|mod)$|(?:^|\/)(?:sym|fp)-lib-table$)/.test(
          p,
        ),
      ),
    );
  if (hashJson(config(a)) !== hashJson(config(b)))
    motivos.push("configuracion_o_bibliotecas_distintas");
  for (const modo of ["drc", "erc"]) {
    if (
      ![a, b].every((m) =>
        ["no_findings", "findings"].includes(m.resultados[modo].estado),
      )
    )
      motivos.push(modo + "_incompleto");
    else if (
      hashJson(a.resultados[modo].omitidos) !==
        hashJson(b.resultados[modo].omitidos) ||
      hashJson(a.resultados[modo].severidades) !==
        hashJson(b.resultados[modo].severidades)
    )
      motivos.push(modo + "_cobertura_distinta");
  }
  if (!a.paridadSolicitada || !b.paridadSolicitada)
    motivos.push("paridad_incompleta");
  let inventario = null;
  if (mediciones.every((m) => m.resultados.netlist.estado === "exportado")) {
    const [ia, ib] = dirs.map(
      (d) =>
        JSON.parse(
          readFileSync(join(d, "conexiones.json"), "utf8"),
        ) as Inventario,
    );
    const cantidad = (i: Inventario) =>
      Object.values(i.componentes).filter((c) => !c.dnp && !c.excluir_bom)
        .length;
    inventario = {
      piezasMontadasSegunEsquema: [cantidad(ia), cantidad(ib)],
      componentes: diferencias(ia.componentes, ib.componentes),
      pines: diferencias(ia.pines, ib.pines),
    };
  } else motivos.push("netlist_incompleta");
  const resultado = {
    comparable: !motivos.length,
    motivos,
    inventario,
    origen: {
      boardHash: a.boardHash,
      evidencia: "origen/verificacion.json",
      resultados: a.resultados,
    },
    variante: {
      boardHash: b.boardHash,
      evidencia: "variante/verificacion.json",
      resultados: b.resultados,
    },
    pendiente:
      "Contrastar el cambio con los requisitos funcionales y los ensayos de C3.",
  };
  guardar(join(destino, "comparacion.json"), resultado);
  return resultado;
}

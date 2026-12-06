export type CotaFormulario = { min: string; max: string; fuente: string };
export type AlturaFormulario = CotaFormulario & { referencias: string; lado: 'superior' | 'inferior' };
export type EspacioFormulario = CotaFormulario & { id: string; tipo: 'conector' | 'cable'; lado: 'superior' | 'inferior' };

export const COTA_VACIA: CotaFormulario = { min: '', max: '', fuente: '' };

/** Vacío conserva el dato desconocido; un cero requiere escritura y fuente explícitas. */
export function leerCota(cota: CotaFormulario, nombre: string) {
  if (![cota.min, cota.max, cota.fuente].some(v => v.trim())) return undefined;
  if (![cota.min, cota.max, cota.fuente].every(v => v.trim())) throw Error(`${nombre}: indica mínimo, máximo y fuente, o deja los tres vacíos.`);
  const numero = (texto: string) => {
    if (!/^\d+(?:[.,]\d+)?$/.test(texto.trim())) throw Error(`${nombre}: usa una medida decimal en mm, sin signos ni unidades.`);
    return Number(texto.trim().replace(',', '.'));
  };
  if (cota.fuente.trim().length < 3 || cota.fuente.trim().length > 500) throw Error(`${nombre}: la fuente debe tener entre 3 y 500 caracteres.`);
  const min = numero(cota.min), max = numero(cota.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max > 10000 || min > max) throw Error(`${nombre}: el intervalo debe tener mínimo ≤ máximo y valores finitos de hasta 10000 mm.`);
  return { min, max, unidad: 'mm' as const, fuente: cota.fuente.trim() };
}

export function leerAlturas(filas: AlturaFormulario[], referenciasCad: string[], lados?: Record<string, 'superior' | 'inferior'>) {
  const vistas = new Set<string>();
  return filas.flatMap(f => {
    const altura = leerCota(f, 'Altura de componente');
    if (!altura && !f.referencias.trim()) return [];
    if (!altura) throw Error('La altura de cada grupo de componentes requiere intervalo y fuente.');
    const referencias = f.referencias.split(/[\s,;]+/).filter(Boolean);
    if (!referencias.length) throw Error('Indica las referencias CAD a las que corresponde la altura.');
    return referencias.map(referencia => {
      if (!referenciasCad.includes(referencia)) throw Error(`La referencia ${referencia} no está en esta revisión CAD.`);
      if (lados && lados[referencia] !== f.lado) throw Error(`El lado de ${referencia} no coincide con el CAD de esta revisión.`);
      const clave = referencia;
      if (vistas.has(clave)) throw Error(`La altura de ${referencia} en el lado ${f.lado} aparece más de una vez.`);
      vistas.add(clave);
      return { referencia, lado: f.lado, altura };
    });
  });
}

export function leerEspacios(filas: EspacioFormulario[]) {
  const vistos = new Set<string>();
  return filas.flatMap(f => {
    const altura = leerCota(f, 'Espacio de conector o cable');
    if (!altura && !f.id.trim()) return [];
    if (!altura || !f.id.trim()) throw Error('Cada espacio de conector o cable necesita nombre, intervalo y fuente.');
    const id = f.id.trim();
    if (vistos.has(id)) throw Error(`El espacio ${id} aparece más de una vez.`);
    vistos.add(id);
    return [{ id, tipo: f.tipo, lado: f.lado, altura }];
  });
}

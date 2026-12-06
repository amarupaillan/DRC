import { z } from 'zod';

/**
 * Cuatro agujeros de montaje en las esquinas, a `margenMm` de cada borde (centro del agujero).
 * Ejemplo Raspberry Pi con tornillos M2.5: {diametroMm:2.7, margenMm:3.5}. Sin el campo, la placa va sin agujeros.
 */
export const AgujerosMontaje = z.object({ diametroMm:z.number().min(1).max(8), margenMm:z.number().min(1).max(20) }).strict()
  .refine(a=>a.margenMm>=a.diametroMm/2+0.5,{message:'El agujero debe quedar dentro de la placa: margenMm ≥ diametroMm/2 + 0,5.'});
export type AgujerosMontaje = z.infer<typeof AgujerosMontaje>;

/** Contrato interno del constructor. Ningún campo contiene código o rutas elegidas por el modelo. */
export const ConstruccionDiseno = z.discriminatedUnion('tipo', [
  z.object({ tipo:z.literal('producto'), receta:z.enum(['gps-usb','temperatura-usb']),
    anchoMm:z.number().min(70).max(200), altoMm:z.number().min(50).max(150),
    controlExterno:z.boolean(), descripcion:z.string().max(1200) }).strict(),
  z.object({ tipo:z.literal('referencia'), fuente:z.enum(['cm4io','cm5io']),
    bloques:z.array(z.string().regex(/^[a-z0-9-]+$/)).min(1).max(30),
    anchoMm:z.number().min(140).max(400), altoMm:z.number().min(90).max(300),
    agujerosMontaje:AgujerosMontaje.optional() }).strict(),
]);
export type ConstruccionDiseno = z.infer<typeof ConstruccionDiseno>;

export const FASES_PRODUCTO = ['construccion','ruteo','drc','erc','paridad','electrica','esfuerzo'] as const;
export type FaseProductoId = typeof FASES_PRODUCTO[number];
const Resultado = z.object({estado:z.enum(['not_executed','completed','findings','tool_error']),detalle:z.string(),
  evidencia:z.string().nullable(), notChecked:z.array(z.string()), fecha:z.string().nullable()});
export const RevisionProducto = z.object({id:z.string().uuid(),sesionId:z.string().uuid(),planHash:z.string(),requisitosHash:z.string(),
  creada:z.string(),boardHash:z.string().nullable(),rulesHash:z.string().nullable(),isSampleData:z.boolean(),
  construccion:ConstruccionDiseno,archivos:z.array(z.object({nombre:z.string(),sha256:z.string(),bytes:z.number()})),
  fases:z.record(z.enum(FASES_PRODUCTO),Resultado),
  actividad:z.array(z.object({fecha:z.string(),origen:z.string(),texto:z.string(),estado:z.string()})),error:z.string().nullable()});
export type RevisionProducto = z.infer<typeof RevisionProducto>;

export const LIMITES_PRODUCTO = [
  'Prototipo de ingeniería: no constituye un diseño aprobado para fabricación.',
  'No se comprobó funcionamiento, autonomía, temperatura, EMC ni recepción de radio en una placa física.',
  'La carcasa, el montaje y la protección mecánica y ambiental (agua, polvo, vibraciones) requieren diseño mecánico y ensayo.',
  'El firmware, la aplicación y las funciones de uso (registro de datos, conexión con el computador o el teléfono) no están escritos ni verificados.',
];

export type TrazoProducto={a:{x:number;y:number};b:{x:number;y:number};ref:string;capa:string};
export type GraficaProducto={trazos:TrazoProducto[];referencias:{ref:string;valor:string;x:number;y:number}[];zonasSinRellenar:number};
export type ObservacionProducto={id:string;titulo:string;estado:'coincide'|'revisar'|'pendiente';detalle:string;fuente:string;puntero:string;ubicacion?:{x:number;y:number}};
export type InspeccionProducto={version:'pcbqa.inspeccion-cad.v2';creada:string;boardHash:string;esquemaHash:string;netlistHash:string;engineVersion:string;
  medidas:{anchoMm:number;altoMm:number;componentes:number;segmentos:number;vias:number;viasGnd:number;rellenosGnd:number};
  observaciones:ObservacionProducto[];notChecked:string[]};
import { z } from 'zod';

const hash=z.string().regex(/^[a-f0-9]{64}$/);
export const InspeccionProductoSchema=z.object({version:z.literal('pcbqa.inspeccion-cad.v2'),creada:z.string(),boardHash:hash,esquemaHash:hash,netlistHash:hash,engineVersion:z.string(),
  medidas:z.object({anchoMm:z.number().finite().positive(),altoMm:z.number().finite().positive(),componentes:z.number().int().nonnegative(),segmentos:z.number().int().nonnegative(),vias:z.number().int().nonnegative(),viasGnd:z.number().int().nonnegative(),rellenosGnd:z.number().int().nonnegative()}),
  observaciones:z.array(z.object({id:z.string(),titulo:z.string(),estado:z.enum(['coincide','revisar','pendiente']),detalle:z.string().max(2400),fuente:z.string(),puntero:z.string(),ubicacion:z.object({x:z.number().finite(),y:z.number().finite()}).optional()})).max(24),notChecked:z.array(z.string()).max(24)});

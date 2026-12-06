import { describe,it,expect } from 'vitest';
import { parseBoard } from '../../../prototipo-vite/src/lib/kicad';
import { graficaProducto } from '@/huecos/panel/geometria-producto';
import type { InspeccionProducto } from './inspeccion-producto';
import { prepararPaqueteReparacion,medirSeparacionC1,objetivoReparacionMedido,puedeIncorporarReparacion,OperacionReparacion,EstadoReparacion } from './reparaciones-producto';
import { aplicarReparacionProducto } from '@/huecos/agente/diseno/producto/servicio';

// Geometría sintética de prueba. No constituye una placa funcional ni evidencia del producto.
function datos(y=89.5){
  const text=`(kicad_pcb (layers (0 "F.Cu" signal) (31 "B.Cu" signal)) (gr_rect (start 100 75) (end 185 130) (layer "Edge.Cuts"))
    (footprint "SAMPLE" (at 159 ${y}) (property "Reference" "C1" (at 0 -2)) (property "Value" "SAMPLE") (fp_rect (start -1 -.625) (end 1 .625) (layer "F.Fab")) (pad "1" smd rect (at -.95 0) (size 1 1) (layers "F.Cu") (net "/3V3")) (pad "2" smd rect (at .95 0) (size 1 1) (layers "F.Cu") (net "/GND")))
    (footprint "SAMPLE" (at 159 102.5) (property "Reference" "U2" (at 0 -9)) (property "Value" "SAMPLE") (fp_rect (start -7.75 -7.75) (end 7.75 7.75) (layer "F.Fab"))))`;
  const board=parseBoard(text,'SAMPLE'),grafica=graficaProducto(text,board);
  const inspeccion={version:'pcbqa.inspeccion-cad.v2',creada:'SAMPLE',boardHash:'0'.repeat(64),esquemaHash:'0'.repeat(64),netlistHash:'0'.repeat(64),engineVersion:'SAMPLE',medidas:{anchoMm:85,altoMm:55,componentes:2,segmentos:0,vias:0,viasGnd:0,rellenosGnd:0},observaciones:[{id:'gnss-clearance',titulo:'SAMPLE',estado:'revisar',detalle:'SAMPLE',fuente:'SAMPLE',puntero:'/observaciones/0'}],notChecked:['Datos sintéticos.']} satisfies InspeccionProducto;
  return {board,grafica,inspeccion};
}
describe('Paquete y límites de reparación',()=>{
  it('propone mover C1 de 89,5 a 83,5 sin cambiar X, con evidencia y riesgos',()=>{
    const d=datos(),p=prepararPaqueteReparacion(d.board,d.grafica,d.inspeccion,0)!;
    expect(p.operacion).toEqual({tipo:'mover_c1_gnss',referencia:'C1',desde:{x:159,y:89.5},hasta:{x:159,y:83.5}});
    expect(p.objetivo.antes).toBeCloseTo(4.625);expect(p.objetivo.esperado).toBeCloseTo(10.625);expect(p.requiresHumanApproval).toBe(true);expect(p.riesgos.length).toBeGreaterThan(0);
  });
  it('prioriza completar conexiones medidas por DRC',()=>{
    const d=datos(),p=prepararPaqueteReparacion(d.board,d.grafica,d.inspeccion,18)!;
    expect(p.operacion.tipo).toBe('completar_ruteo');expect(p.objetivo.antes).toBe(18);
  });
  it('no mueve C1 si ya cumple aunque otra observación GNSS esté en revisión',()=>{
    const d=datos(83.5);expect(medirSeparacionC1(d.grafica)).toBeCloseTo(10.625);expect(prepararPaqueteReparacion(d.board,d.grafica,d.inspeccion,0)).toBeNull();
  });
  it('rechaza una posición que salga del contorno',()=>{
    const d=datos();d.board.bbox[1]=84;expect(()=>prepararPaqueteReparacion(d.board,d.grafica,d.inspeccion,0)).toThrow('contorno');
  });
  it('no admite operadores de código libre ni relajar reglas',()=>{
    expect(OperacionReparacion.safeParse({tipo:'shell',codigo:'SAMPLE'}).success).toBe(false);expect(OperacionReparacion.safeParse({tipo:'relajar_reglas'}).success).toBe(false);
  });
  it('no incorpora mediciones ausentes, reglas distintas ni regresiones',()=>{
    const objetivo={tipo:'separacion_gnss' as const,antes:4.625,esperado:10.625,limite:10,unidad:'mm' as const};
    expect(objetivoReparacionMedido(objetivo,null)).toBe(false);expect(objetivoReparacionMedido(objetivo,8)).toBe(false);expect(objetivoReparacionMedido(objetivo,10.625)).toBe(true);
    expect(puedeIncorporarReparacion(true,false,[])).toBe(false);expect(puedeIncorporarReparacion(true,true,['Nuevo hallazgo DRC'])).toBe(false);expect(puedeIncorporarReparacion(true,true,[])).toBe(true);
  });
  it('rechaza la aplicación sin aprobación antes de leer o modificar archivos',async()=>{
    await expect(aplicarReparacionProducto('SAMPLE','SAMPLE','SAMPLE',false)).rejects.toThrow('aprobación humana');
  });
  it('rechaza estados sin origen trazable y cifras inventadas no finitas',()=>{
    expect(EstadoReparacion.safeParse({estado:'objetivo_medido'}).success).toBe(false);
    const d=datos(),p=prepararPaqueteReparacion(d.board,d.grafica,d.inspeccion,0)!;
    expect(objetivoReparacionMedido(p.objetivo,NaN)).toBe(false);expect(objetivoReparacionMedido(p.objetivo,Infinity)).toBe(false);
  });
});

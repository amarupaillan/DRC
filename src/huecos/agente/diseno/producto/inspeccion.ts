import { createHash } from 'node:crypto';
import { parseBoard } from '../../../../../prototipo-vite/src/lib/kicad';
import { parseSexpr,children,child,str,head,type SNode } from '../../../../../prototipo-vite/src/lib/sexpr';
import { graficaProducto } from '@/huecos/panel/geometria-producto';
import type { InspeccionProducto,ObservacionProducto } from '@/huecos/contexto/inspeccion-producto';

/** Revisión de archivos contra pinout documentado, independiente de bom.json y topologia.json. */
export function inspeccionarCad(pcb:string,sch:string,netlist:string,engineVersion:string):InspeccionProducto{
  const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
  const board=parseBoard(pcb,'board.kicad_pcb'),grafica=graficaProducto(pcb,board);
  const root=parseSexpr(netlist).find(n=>head(n)==='export') as SNode[]|undefined;
  if(!root)throw Error('La netlist exportada por KiCad no contiene export.');
  const nets=child(root,'nets');if(!nets)throw Error('La netlist no contiene redes.');
  const mapa=new Map<string,string>();
  for(const net of children(nets,'net'))for(const node of children(net,'node'))mapa.set(`${str(child(node,'ref'),1)}.${str(child(node,'pin'),1)}`,str(child(net,'name'),1));
  const net=(s:string)=>s.replace(/^\//,'');
  const obs:ObservacionProducto[]=[];
  const add=(o:Omit<ObservacionProducto,'puntero'>)=>obs.push({...o,puntero:`/observaciones/${obs.length}`});
  const comprobar=(id:string,titulo:string,expected:Record<string,string>,fuente:string)=>{
    const detalle=Object.entries(expected).map(([key,esperado])=>{const [ref,pin]=key.split('.'),pads=board.pads.filter(p=>p.ref===ref&&p.num===pin);return {key,esperado,pcb:pads.length===1?net(pads[0].net):null,esquema:mapa.has(key)?net(mapa.get(key)!):null};});
    const coincide=detalle.every(p=>p.pcb===p.esperado&&p.esquema===p.esperado);
    add({id,titulo,estado:coincide?'coincide':'revisar',detalle:detalle.map(p=>`${p.key}: PCB=${p.pcb??'ausente'}, esquema=${p.esquema??'ausente'}, esperado=${p.esperado}`).join('; '),fuente});
  };
  const u2=children(child(root,'components')??[],'comp').find(c=>str(child(c,'ref'),1)==='U2');
  const gps=str(u2&&child(u2,'value'),1)==='SAM-M8Q-0-10';
  comprobar('host-power','Alimentación y masa del XIAO',{'U1.12':'3V3','U1.13':'GND'},'xiao-esp32c3 · Power Pins; netlist KiCad y pads de la PCB');
  comprobar('decoupling','Conexiones de los condensadores',{'C1.1':'3V3','C1.2':'GND','C2.1':'3V3','C2.2':'GND'},'constructor-producto · propuesta de desacoplo; no evalúa su eficacia');
  if(gps){
    comprobar('uart','UART cruzada entre receptor y procesador',{'U1.7':'HOST_TX','U2.14':'HOST_TX','U2.13':'GNSS_TX','U1.8':'GNSS_TX'},'SAM-M8Q UBX-16018358 R07 §2.1; Seeed XIAO Pin Map');
    comprobar('gnss-power','Tres alimentaciones del SAM-M8Q',{'U2.2':'3V3','U2.3':'3V3','U2.17':'3V3'},'SAM-M8Q UBX-16018358 R07 §1.3 y §2.1');
    comprobar('gnss-ground','Todos los pines de masa del SAM-M8Q',Object.fromEntries([1,4,5,6,10,11,15,16,20].map(p=>[`U2.${p}`,'GND'])),'SAM-M8Q UBX-16018358 R07 tabla 1');
    const u2Pads=board.pads.filter(p=>p.ref==='U2'),xs=u2Pads.map(p=>p.at.x),ys=u2Pads.map(p=>p.at.y),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
    // Distancia geométrica entre los cuerpos F.Fab, no una estimación visual del visor.
    const body=grafica.trazos.filter(t=>t.ref==='U2'&&t.capa==='F.Fab').flatMap(t=>[t.a,t.b]);
    const box=(p:{x:number;y:number}[])=>[Math.min(...p.map(v=>v.x)),Math.min(...p.map(v=>v.y)),Math.max(...p.map(v=>v.x)),Math.max(...p.map(v=>v.y))];
    const b=box(body);let closest:{ref:string;mm:number;x:number;y:number}|null=null;
    for(const ref of ['U1','C1','C2']){const pts=grafica.trazos.filter(t=>t.ref===ref&&t.capa==='F.Fab').flatMap(t=>[t.a,t.b]);if(!pts.length)continue;const c=box(pts),dx=Math.max(b[0]-c[2],c[0]-b[2],0),dy=Math.max(b[1]-c[3],c[1]-b[3],0),mm=Math.hypot(dx,dy);if(!closest||mm<closest.mm)closest={ref,mm,x:(c[0]+c[2])/2,y:(c[1]+c[3])/2};}
    if(closest)add({id:'gnss-clearance',titulo:'Separación recomendada alrededor del GNSS',estado:closest.mm>=10?'coincide':'revisar',detalle:`${closest.ref} está a ${closest.mm.toFixed(2)} mm del cuerpo del SAM-M8Q. El manual recomienda no colocar elementos a menos de 10 mm de sus bordes. Revisar junto con el desacoplo y el montaje; no es una validación RF.`,fuente:'SAM-M8Q UBX-16018358 R07 §2.6',ubicacion:{x:closest.x,y:closest.y}});
    add({id:'gnss-rf',titulo:'Recepción GNSS y retorno de RF',estado:'pendiente',detalle:`Centro del módulo: ${cx.toFixed(2)}, ${cy.toFixed(2)} mm. El manual pide masa sólida, separación de ruido y revisión de las transiciones de capa. La ausencia de errores DRC no demuestra esas prestaciones.`,fuente:'SAM-M8Q UBX-16018358 R07 §2.6',ubicacion:{x:cx,y:cy}});
  }else if(str(u2&&child(u2,'value'),1)==='TMP36GT9Z')comprobar('sensor','Alimentación, salida y masa del TMP36',{'U2.1':'3V3','U2.2':'TEMP_ADC','U2.3':'GND','U1.1':'TEMP_ADC'},'TMP36GT9Z Rev H figura 4; XIAO Pin Map');
  else add({id:'family',titulo:'Pinout del sensor o receptor',estado:'pendiente',detalle:'La parte U2 no coincide con las partes documentadas para esta inspección.',fuente:'Valor U2 de la netlist de KiCad'});
  // Los pendientes de energía y firmware dependen de la parte U2: no se nombra el GNSS en una placa sin él.
  add({id:'power-budget',titulo:'Presupuesto eléctrico y arranque',estado:'pendiente',detalle:`3V3 es el nombre de la red, no una tensión medida. Faltan consumo conjunto del XIAO${gps?' y el GNSS':' y el sensor'}, transitorios, tolerancia del regulador, caída de tensión y temperatura.`,fuente:gps?'SAM-M8Q §1.3; XIAO Power Pins; revisión de ingeniería pendiente':'XIAO Power Pins; revisión de ingeniería pendiente'});
  add({id:'mechanical',titulo:'USB, carcasa y montaje',estado:'pendiente',detalle:'Hay que comprobar acceso al USB del módulo montado, fijación, altura, aislamiento de sus contactos inferiores y protección exterior. La portadora no incluye un USB independiente ni una batería.',fuente:'Plano F.Fab de la PCB; requisitos de producto incompletos'});
  if(gps)add({id:'firmware',titulo:'Posición en el teléfono',estado:'pendiente',detalle:'Faltan firmware que lea la UART GNSS y aplicación/protocolo para el teléfono. La antena de 2.4 GHz del XIAO es distinta de la antena GNSS del SAM-M8Q.',fuente:'gps-sam-m8q; xiao-esp32c3; alcance del plan'});
  else add({id:'firmware',titulo:'Lectura en el computador',estado:'pendiente',detalle:'Faltan el firmware que lea la salida analógica del sensor en el ADC del XIAO, su calibración y la aplicación o protocolo para ver la temperatura en el computador.',fuente:'xiao-esp32c3; alcance del plan'});
  return {version:'pcbqa.inspeccion-cad.v2',creada:new Date().toISOString(),boardHash:sha(pcb),esquemaHash:sha(sch),netlistHash:sha(netlist),engineVersion,
    medidas:{anchoMm:board.bbox[2]-board.bbox[0],altoMm:board.bbox[3]-board.bbox[1],componentes:board.footprints,segmentos:board.tracks.length,vias:board.vias.length,viasGnd:board.vias.filter(v=>net(v.net)==='GND').length,rellenosGnd:board.zones.filter(z=>net(z.net)==='GND').length},
    observaciones:obs,notChecked:['La inspección compara redes declaradas; DRC comprueba la continuidad geométrica y las separaciones.','No se midió tensión ni corriente; no se simuló el funcionamiento.','No se validó antena, alcance, carcasa, firmware ni fabricación.','No se comprobó que las huellas coincidan con la pieza física; conserva los avisos de bibliotecas.']};
}

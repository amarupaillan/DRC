import { describe,it,expect } from 'vitest';
import { inspeccionarCad } from './inspeccion';
import { graficaProducto } from '@/huecos/panel/geometria-producto';
import { parseBoard } from '../../../../../prototipo-vite/src/lib/kicad';

// Datos sintéticos de prueba; no representan un diseño fabricable ni una medición real.
const conexiones:Record<string,string>={'U1.12':'3V3','U1.13':'GND','U1.7':'HOST_TX','U1.8':'GNSS_TX','U2.2':'3V3','U2.3':'3V3','U2.17':'3V3','U2.13':'GNSS_TX','U2.14':'HOST_TX','C1.1':'3V3','C1.2':'GND','C2.1':'3V3','C2.2':'GND',...Object.fromEntries([1,4,5,6,10,11,15,16,20].map(p=>[`U2.${p}`,'GND']))};
function fixture(pcbMap=conexiones,netMap=conexiones){
  const foot=(ref:string,x:number,y:number,w:number,h:number)=>`(footprint "SAMPLE" (at ${x} ${y}) (property "Reference" "${ref}" (at 0 -2)) (property "Value" "SAMPLE") (fp_rect (start ${-w/2} ${-h/2}) (end ${w/2} ${h/2}) (layer "F.Fab")) ${Object.entries(pcbMap).filter(([key])=>key.startsWith(ref+'.')).map(([key,net],i)=>`(pad "${key.split('.')[1]}" smd rect (at ${i/10} 0) (size 1 1) (layers "F.Cu") (net "/${net}"))`).join(' ')})`;
  const pcb=`(kicad_pcb (version 20260206) (layers (0 "F.Cu" signal) (31 "B.Cu" signal)) (gr_rect (start 0 0) (end 85 55) (layer "Edge.Cuts")) ${foot('U1',13,27.5,18,21)} ${foot('U2',59,27.5,15.5,15.5)} ${foot('C1',59,14.5,2,1.25)} ${foot('C2',29,16.5,2,1.25)})`;
  const nets=[...new Set(Object.values(netMap))];
  const netlist=`(export (components (comp (ref "U2") (value "SAM-M8Q-0-10"))) (nets ${nets.map(net=>`(net (name "/${net}") ${Object.entries(netMap).filter(([,value])=>value===net).map(([key])=>`(node (ref "${key.split('.')[0]}") (pin "${key.split('.')[1]}"))`).join(' ')})`).join(' ')}))`;
  return {pcb,netlist};
}
describe('Inspección independiente del CAD GPS',()=>{
  it('contrasta PCB y netlist, conserva pendientes y detecta la separación recomendada',()=>{
    const f=fixture(),r=inspeccionarCad(f.pcb,'SAMPLE SCHEMATIC',f.netlist,'SAMPLE');
    expect(r.observaciones.filter(o=>o.estado==='coincide')).toHaveLength(5);
    expect(r.observaciones.find(o=>o.id==='gnss-clearance')?.estado).toBe('revisar');
    expect(r.observaciones.find(o=>o.id==='power-budget')?.estado).toBe('pendiente');
    expect(r.boardHash).toHaveLength(64);
  });
  it('no acepta dos pines ausentes como una UART correcta',()=>{
    const missing={...conexiones};delete missing['U1.7'];delete missing['U2.14'];
    const f=fixture(missing,missing),r=inspeccionarCad(f.pcb,'SAMPLE',f.netlist,'SAMPLE');
    expect(r.observaciones.find(o=>o.id==='uart')?.estado).toBe('revisar');
  });
  it('detecta una netlist equivocada aun cuando los pads del PCB son correctos',()=>{
    const f=fixture(conexiones,{...conexiones,'U2.13':'HOST_TX'});
    expect(inspeccionarCad(f.pcb,'SAMPLE',f.netlist,'SAMPLE').observaciones.find(o=>o.id==='uart')?.estado).toBe('revisar');
  });
  it('rechaza una exportación sin sección de redes',()=>{
    expect(()=>inspeccionarCad(fixture().pcb,'SAMPLE','(export (components))','SAMPLE')).toThrow('redes');
  });
  it('dibuja rellenos reales, conserva el nombre de red moderno y omite contornos y keepouts',()=>{
    const f=fixture(),pcb=f.pcb.slice(0,-1)+`(zone (net "/GND") (layer "F.Cu") (polygon (pts (xy 0 0) (xy 80 0) (xy 80 50)))) (zone (net "/GND") (layer "B.Cu") (filled_polygon (layer "B.Cu") (pts (xy 0 0) (xy 80 0) (xy 80 50)))))`;
    const b=parseBoard(pcb,'SAMPLE'),g=graficaProducto(pcb,b);
    expect(b.zones).toHaveLength(1);expect(b.zones[0].net).toBe('/GND');expect(g.zonasSinRellenar).toBe(1);expect(g.trazos.length).toBeGreaterThan(0);
  });
  it('nunca representa un keepout como plano conductor',()=>{
    const pcb=fixture().pcb.slice(0,-1)+'(zone (layers "F.Cu" "B.Cu") (keepout (tracks not_allowed)) (polygon (pts (xy 0 0) (xy 20 0) (xy 20 20)))))';
    const b=parseBoard(pcb,'SAMPLE'),g=graficaProducto(pcb,b);
    expect(b.zones).toHaveLength(0);expect(g.zonasSinRellenar).toBe(0);
  });
});

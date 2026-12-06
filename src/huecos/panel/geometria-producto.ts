import { parseSexpr,child,children,str,num,head,isList,type SNode } from '../../../prototipo-vite/src/lib/sexpr';
import { arcPts,rot,type Pt } from '../../../prototipo-vite/src/lib/geom';
import type { Board } from '../../../prototipo-vite/src/lib/kicad';
import type { GraficaProducto } from '@/huecos/contexto/inspeccion-producto';

/** Solo primitivas reales del CAD. El contorno de una zona no se presenta como cobre rellenado. */
export function graficaProducto(text:string,board:Board):GraficaProducto{
  const root=parseSexpr(text).find(n=>head(n)==='kicad_pcb') as SNode[];
  const grafica:GraficaProducto={trazos:[],referencias:[],zonasSinRellenar:0};
  const xy=(node:SNode[]|undefined):Pt=>({x:num(node,1),y:num(node,2)});
  board.zones=[];
  for(const z of children(root,'zone')){
    if(child(z,'keepout'))continue;
    const filled=children(z,'filled_polygon');
    if(!filled.length)grafica.zonasSinRellenar++;
    const netNode=child(z,'net'),legacy=str(netNode,2),value=str(netNode,1);
    const net=str(child(z,'net_name'),1)||legacy||(/^\d+$/.test(value)?str(children(root,'net').find(n=>str(n,1)===value),2):value);
    for(const f of filled){const pts=child(f,'pts');if(pts)board.zones.push({layer:str(child(f,'layer'),1),net,pts:children(pts,'xy').map(xy)});}
  }
  for(const fp of children(root,'footprint')){
    const at=child(fp,'at'),origin=xy(at),angle=num(at,3),props=children(fp,'property');
    const ref=str(props.find(p=>str(p,1)==='Reference'),2),valor=str(props.find(p=>str(p,1)==='Value'),2);
    const place=(p:Pt)=>{const r=rot(p,angle);return {x:origin.x+r.x,y:origin.y+r.y};};
    const label=props.find(p=>str(p,1)==='Reference'),pos=place(xy(label&&child(label,'at')));
    grafica.referencias.push({ref,valor,x:pos.x,y:pos.y});
    for(const g of fp){
      if(!isList(g)||typeof g[0]!=='string'||!g[0].startsWith('fp_'))continue;
      const capa=str(child(g,'layer'),1);if(!['F.Fab','B.Fab','F.SilkS','B.SilkS'].includes(capa))continue;
      const a=xy(child(g,'start')),b=xy(child(g,'end'));let pts:Pt[]=[];
      if(g[0]==='fp_line')pts=[a,b];
      else if(g[0]==='fp_rect')pts=[a,{x:b.x,y:a.y},b,{x:a.x,y:b.y},a];
      else if(g[0]==='fp_arc'&&child(g,'mid'))pts=arcPts(a,xy(child(g,'mid')),b);
      else if(g[0]==='fp_poly'){const p=child(g,'pts');if(p){pts=children(p,'xy').map(xy);if(pts.length)pts.push(pts[0]);}}
      else if(g[0]==='fp_circle'){const c=xy(child(g,'center')),r=Math.hypot(b.x-c.x,b.y-c.y);pts=Array.from({length:49},(_,i)=>({x:c.x+r*Math.cos(i*Math.PI/24),y:c.y+r*Math.sin(i*Math.PI/24)}));}
      for(let i=0;i+1<pts.length;i++)grafica.trazos.push({a:place(pts[i]),b:place(pts[i+1]),ref,capa});
    }
  }
  return grafica;
}

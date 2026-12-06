import { createHash } from 'node:crypto';
import type { Aprendizaje } from './tipos';

export interface Observacion {id:string;grupo:string;boardHash:string;perfil:string;features:number[];objetivo:number;isSampleData:boolean;}
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const media=(xs:number[])=>xs.reduce((a,b)=>a+b,0)/xs.length;
const mae=(a:number[],b:number[])=>media(a.map((x,i)=>Math.abs(x-b[i])));
const dot=(a:number[],b:number[])=>a.reduce((s,x,i)=>s+x*b[i],0);
function resolver(a:number[][],b:number[]){
  const m=a.map((r,i)=>[...r,b[i]]),n=b.length;
  for(let i=0;i<n;i++){let p=i;for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[p][i]))p=j;
    if(Math.abs(m[p][i])<1e-12)throw Error('Matriz singular');[m[i],m[p]]=[m[p],m[i]];
    const v=m[i][i];for(let k=i;k<=n;k++)m[i][k]/=v;
    for(let j=0;j<n;j++)if(j!==i){const q=m[j][i];for(let k=i;k<=n;k++)m[j][k]-=q*m[i][k];}}
  return m.map(r=>r[n]);
}
function ajustar(x:number[][],y:number[],lambda:number){const n=x[0].length;
  return resolver(Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>x.reduce((s,r)=>s+r[i]*r[j],0)+(i===j&&i>0?lambda:0))),Array.from({length:n},(_,i)=>x.reduce((s,r,k)=>s+r[i]*y[k],0)));}
const LIMITES=['Predice cantidad de entradas DRC no excluidas; no predice encaje, funcionalidad ni aptitud de fabricación.','Mínimos de seis grupos y doce observaciones son un umbral experimental, no validación estadística ni física.','Hijas y repeticiones de una placa nunca se reparten entre entrenamiento y validación.'];
export function evaluarRegresion(entrada:Observacion[],perfil:string){
  entrada=entrada.slice().sort((a,b)=>JSON.stringify([a.perfil,a.boardHash,a.grupo,a.id]).localeCompare(JSON.stringify([b.perfil,b.boardHash,b.grupo,b.id])));
  const unicas=new Map<string,Observacion>();for(const o of entrada){if(o.perfil===perfil&&!o.isSampleData&&o.features.length===6&&o.features.every(x=>Number.isFinite(x)&&x>=0)&&Number.isFinite(o.objetivo)&&o.objetivo>=0)unicas.set(o.boardHash,o);}
  const obs=[...unicas.values()].sort((a,b)=>a.boardHash.localeCompare(b.boardHash));
  // Un mismo CAD en varios proyectos une esos grupos: ni cambiar ID evita la separación.
  const padres=new Map<string,string>();const raiz=(s:string):string=>{const p=padres.get(s);return p?raiz(p):s;};
  const gruposHash=new Map<string,string>();for(const o of entrada.filter(x=>x.perfil===perfil&&!x.isSampleData)){const g=gruposHash.get(o.boardHash);if(g&&raiz(g)!==raiz(o.grupo)){const par=[raiz(g),raiz(o.grupo)].sort();padres.set(par[1],par[0]);}gruposHash.set(o.boardHash,o.grupo);}
  const grupos=[...new Set(obs.map(o=>raiz(o.grupo)))].sort((a,b)=>sha(a).localeCompare(sha(b)));
  const base:Aprendizaje={estado:'insuficiente_datos',objetivo:'hallazgos_drc_no_excluidos',unidad:'entradas',observaciones:obs.length,grupos:grupos.length,entrenamientoGrupos:[],validacionGrupos:[],maeModelo:null,maeHeuristica:null,coeficientes:null,motivo:'Faltan al menos doce CAD reales distintos y seis grupos comparables con DRC terminado y evidencia íntegra.',notChecked:LIMITES,reproducibilidad:{datasetHash:sha(JSON.stringify(obs.slice().sort((a,b)=>a.boardHash.localeCompare(b.boardHash)))),observacionIds:obs.map(o=>o.id),lambda:1,medias:null,escalas:null,minimas:null,maximas:null,maeMedia:null,maeComplejidad:null}};
  if(obs.length<12||grupos.length<6)return {resumen:base,predecir:(...args:[number[]])=>{void args;return null;}};
  const hold=new Set(grupos.slice(-Math.max(2,Math.ceil(grupos.length/3))));
  const train=obs.filter(o=>!hold.has(raiz(o.grupo))),test=obs.filter(o=>hold.has(raiz(o.grupo)));
  if(train.length<8||test.length<4)return {resumen:{...base,motivo:'La partición por grupos no deja ocho CAD de entrenamiento y cuatro de validación.'},predecir:(...args:[number[]])=>{void args;return null;}};
  const means=Array.from({length:6},(_,i)=>media(train.map(o=>o.features[i]))),scales=means.map((m,i)=>Math.sqrt(media(train.map(o=>(o.features[i]-m)**2)))||1);
  const vector=(f:number[])=>[1,...f.map((x,i)=>(x-means[i])/scales[i])];
  const coef=ajustar(train.map(o=>vector(o.features)),train.map(o=>o.objetivo),1);
  const pred=(f:number[])=>Math.max(0,dot(coef,vector(f)));
  // Heurística predefinida: OLS univariada por complejidad (segmentos + vías), sólo train.
  const complejidad=(o:Observacion)=>o.features[4]+o.features[5],xbar=media(train.map(complejidad)),ybar=media(train.map(o=>o.objetivo));
  const den=train.reduce((s,o)=>s+(complejidad(o)-xbar)**2,0),pend=den?train.reduce((s,o)=>s+(complejidad(o)-xbar)*(o.objetivo-ybar),0)/den:0;
  const ys=test.map(o=>o.objetivo),err=mae(ys,test.map(o=>pred(o.features))),maeMedia=mae(ys,test.map(()=>ybar)),maeComplejidad=mae(ys,test.map(o=>Math.max(0,ybar+pend*(complejidad(o)-xbar)))),heur=Math.min(maeMedia,maeComplejidad);
  const habilitado=heur>0&&err<heur*.9;
  const resumen:Aprendizaje={...base,estado:habilitado?'habilitado':'sin_mejora',entrenamientoGrupos:grupos.filter(g=>!hold.has(g)),validacionGrupos:[...hold],maeModelo:err,maeHeuristica:heur,coeficientes:coef,motivo:habilitado?'Ridge mejora más del 10% el MAE de ambas referencias en grupos separados. Orden sugerido experimental, requiere verificar cada candidata.':'Ridge no supera ambas referencias en más del 10%; se conserva orden heurístico.'};
  const minima=Array.from({length:6},(_,i)=>Math.min(...train.map(o=>o.features[i]))),maxima=minima.map((_,i)=>Math.max(...train.map(o=>o.features[i])));
  resumen.reproducibilidad={...base.reproducibilidad,medias:means,escalas:scales,minimas:minima,maximas:maxima,maeMedia,maeComplejidad};
  return {resumen,predecir:(f:number[])=>habilitado&&f.length===6&&f.every((x,i)=>Number.isFinite(x)&&x>=minima[i]&&x<=maxima[i])?pred(f):null};
}

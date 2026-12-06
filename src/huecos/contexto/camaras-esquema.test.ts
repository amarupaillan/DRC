import{mkdtempSync,readFileSync,rmSync,readdirSync}from'node:fs';import{join}from'node:path';import{tmpdir}from'node:os';
import{describe,it,expect}from'vitest';
import{componerEsquema}from'../../../plataforma/src/diseno/esquema';
import{leer,hijos,texto,escribir,type Lista}from'../../../plataforma/src/diseno/sexpr';
import{seleccionCamara}from'./camaras';
describe('composición nativa de esquema de cámara',()=>{
 for(const cm of ['CM4','CM5'])it(`${cm}: preserva bibliotecas y todas las unidades de componentes seleccionados`,()=>{
  const temp=mkdtempSync(join(tmpdir(),'pcbqa-schema-cam-'));try{
   const fuente=`pcbqa/references/raspberry-pi/${cm}IO`,seleccion=seleccionCamara(`${cm} Camera Module 3 Standard CAM0 Standard-Mini ${cm==='CM4'?'12 V':'USB-C 5 V'}`),bloques=JSON.parse(readFileSync(`knowledge/diseno/referencias/${cm.toLowerCase()}io/bloques.json`,'utf8'))as{id:string;refs:string[]}[];
   const refs=bloques.filter(b=>seleccion.bloques.includes(b.id)).flatMap(b=>b.refs);
   const r=componerEsquema(fuente,`${cm==='CM4'?'CM4IOv5':'CM5IO'}.kicad_sch`,temp,refs);expect(new Set(r.simbolosConservados)).toEqual(new Set(refs));expect(r.simbolosRetirados.length).toBeGreaterThan(0);
   for(const archivo of readdirSync(fuente).filter(n=>n.endsWith('.kicad_sch'))){
    const a=leer(readFileSync(join(fuente,archivo),'utf8'))[0]as Lista,b=leer(readFileSync(join(temp,archivo===`${cm==='CM4'?'CM4IOv5':'CM5IO'}.kicad_sch`?'board.kicad_sch':archivo),'utf8'))[0]as Lista;
    expect(hijos(b,'lib_symbols').map(n=>escribir(n))).toEqual(hijos(a,'lib_symbols').map(n=>escribir(n)));
    const firma=(n:Lista)=>JSON.stringify([texto(hijos(n,'lib_id')[0],1),texto(hijos(n,'unit')[0],1),texto(hijos(n,'uuid')[0],1),hijos(n,'property').map(p=>[texto(p,1),texto(p,2)])]);
    const referencia=(n:Lista)=>texto(hijos(n,'property').find(p=>texto(p,1)==='Reference'),2);
    expect(hijos(b,'symbol').map(firma)).toEqual(hijos(a,'symbol').filter(n=>referencia(n).startsWith('#')||refs.includes(referencia(n))).map(firma));
   }
  }finally{rmSync(temp,{recursive:true,force:true});}
 });
});

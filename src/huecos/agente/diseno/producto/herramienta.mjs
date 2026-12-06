import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generarProducto } from './generar.mjs';
import { disenarCmd } from '../../../../../plataforma/src/diseno/comandos.ts';
let raw='';for await(const chunk of process.stdin){raw+=chunk;if(Buffer.byteLength(raw)>32768)throw Error('Entrada excesiva.');}
const f=JSON.parse(raw);let result;
if(f.tipo==='producto')result=generarProducto(f,resolve('cad'));
else if(f.tipo==='referencia'){
  writeFileSync('ficha-composicion.json',JSON.stringify({nombre:'board',fuente:f.fuente,contorno:{ancho:f.anchoMm,alto:f.altoMm,radio:3,agujeros:[]},bloques:f.bloques.map(id=>({id}))}));
  result=disenarCmd(resolve('ficha-composicion.json'),resolve('cad'));
  // Código 1 del compositor significa redes pendientes; no es un error de construcción.
  process.exitCode=0;
}else throw Error('Constructor no permitido.');
writeFileSync('construccion.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({generado:true,runtime:process.version}));

import { writeFileSync, readFileSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { generarProducto } from './generar.mjs';
import { componerEsquema } from '../../../../../plataforma/src/diseno/esquema.ts';
import { leerPlaca } from '../../../../../plataforma/src/diseno/evaluar.ts';
import { comprobarCamara } from '../../../../../plataforma/src/diseno/camaras.ts';
import { RAIZ_REPO } from '../../../../../plataforma/src/rutas.ts';
import { disenarCmd, REFERENCIAS } from '../../../../../plataforma/src/diseno/comandos.ts';
let raw='';for await(const chunk of process.stdin){raw+=chunk;if(Buffer.byteLength(raw)>32768)throw Error('Entrada excesiva.');}
const f=JSON.parse(raw);let result;
if(f.tipo==='producto')result=generarProducto(f,resolve('cad'));
else if(f.tipo==='referencia'){
  writeFileSync('ficha-composicion.json',JSON.stringify({nombre:'board',fuente:f.fuente,contorno:{ancho:f.anchoMm,alto:f.altoMm,radio:3,agujeros:[]},bloques:f.bloques.map(id=>({id,...(f.camara&&['modulo','mipi','mipi-2','cabezal-3','pasivos-cm5-gpio-2'].includes(id)?{conservarPosicion:true}:{})}))}));
  result=disenarCmd(resolve('ficha-composicion.json'),resolve('cad'));
  if(f.camara){const evidencia=comprobarCamara(f.fuente,readFileSync(resolve(RAIZ_REPO,REFERENCIAS[f.fuente]),'utf8'),readFileSync('cad/board.kicad_pcb','utf8'));writeFileSync('cad/camara.json',JSON.stringify(evidencia,null,2));const referencia=resolve(RAIZ_REPO,REFERENCIAS[f.fuente]);componerEsquema(dirname(referencia),basename(referencia).replace('.kicad_pcb','.kicad_sch'),resolve('cad'),[...leerPlaca(readFileSync('cad/board.kicad_pcb','utf8')).huellas.keys()]);if(!evidencia.mapaCorrecto||!evidencia.cobreConservado)throw Error('La composición de cámara cambió el mapa de pines o el cobre CSI. No es admisible.');}
  // Código 1 del compositor significa redes pendientes; no es un error de construcción.
  process.exitCode=0;
}else throw Error('Constructor no permitido.');
writeFileSync('construccion.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({generado:true,runtime:process.version}));

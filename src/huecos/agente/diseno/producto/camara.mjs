/** Verifica la copia normalizada; sólo rutas constantes y catálogo del servidor. */
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {comprobarCamara} from '../../../../../plataforma/src/diseno/camaras.ts';
import {REFERENCIAS} from '../../../../../plataforma/src/diseno/comandos.ts';
import {RAIZ_REPO} from '../../../../../plataforma/src/rutas.ts';
const ficha=JSON.parse(readFileSync('ficha.json','utf8'));
if(!ficha.camara||!['cm4io','cm5io'].includes(ficha.fuente))throw Error('No hay una construcción de cámara catalogada.');
const evidencia=comprobarCamara(ficha.fuente,readFileSync(resolve(RAIZ_REPO,REFERENCIAS[ficha.fuente]),'utf8'),readFileSync('cad/board.kicad_pcb','utf8'));
writeFileSync('cad/camara.json',JSON.stringify(evidencia,null,2));
if(!evidencia.mapaCorrecto||!evidencia.cobreConservado)throw Error('El CAD normalizado cambió el mapa de pines o el cobre CSI.');
console.log(JSON.stringify({mapaCorrecto:evidencia.mapaCorrecto,cobreConservado:evidencia.cobreConservado,boardHash:evidencia.boardHash,contornoMedidoMm:evidencia.contornoMedidoMm}));

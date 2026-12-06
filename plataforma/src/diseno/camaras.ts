/** Evidencia determinista sobre CAD: continuidad de cobre no equivale a integridad de señal. */
import {createHash} from 'node:crypto';
import {leerPlaca} from './evaluar.ts';
export function comprobarCamara(fuente:'cm4io'|'cm5io',original:string,generado:string){
  const a=leerPlaca(original),b=leerPlaca(generado),ref=fuente==='cm4io'?'J4':'J5';
  const pref=fuente==='cm4io'?'/CM4_HighSpeed/CAM0_':'/CM5_HighSpeed/DPHY0_';
  const esperados:Record<string,string>={1:'GND',2:pref+'D0_N',3:pref+'D0_P',4:'GND',5:pref+'D1_N',6:pref+'D1_P',7:'GND',8:pref+'C_N',9:pref+'C_P',10:'GND',13:'GND',16:'GND',19:'GND',20:`/${fuente==='cm4io'?'CM4':'CM5'}_HighSpeed/SCL${fuente==='cm4io'?'1':'0'}`,21:`/${fuente==='cm4io'?'CM4':'CM5'}_HighSpeed/SDA${fuente==='cm4io'?'1':'0'}`,22:'/+3.3v'};
  esperados[17]=fuente==='cm4io'?'/CM4_HighSpeed/CAM_GPIO':'/CM5_GPIO ( Ethernet, GPIO, SDCARD)/CAM_GPIO0';
  for(const [pin,sufijo] of [[11,'D2_N'],[12,'D2_P'],[14,'D3_N'],[15,'D3_P']] as const)esperados[pin]=fuente==='cm4io'?`unconnected-(J4-Pad${pin})`:pref+sufijo;
  esperados[18]=fuente==='cm4io'?'unconnected-(J4-Pad18)':'/CM5_GPIO ( Ethernet, GPIO, SDCARD)/CAM_GPIO1';
  const pines=Object.entries(esperados).map(([pin,esperada])=>{const pads=b.pads.filter(p=>p.ref===ref&&p.num===pin);return {pin,esperada,actual:pads.map(p=>p.red),coincide:pads.length===1&&pads[0].red===esperada};});
  const redes=[2,3,5,6,8,9].map(p=>esperados[p]);
  const sha=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const firma=(l:ReturnType<typeof leerPlaca>,r:string)=>({tramos:l.tramos.filter(t=>t.red===r).map(t=>JSON.stringify(t)).sort(),vias:l.vias.filter(v=>v.red===r).map(v=>JSON.stringify(v)).sort(),pads:l.pads.filter(p=>p.red===r).map(p=>JSON.stringify(p)).sort()});
  const cobre=redes.map(red=>{const antes=firma(a,red),despues=firma(b,red);return {red,tramosFuente:antes.tramos.length,tramosGenerados:despues.tramos.length,viasFuente:antes.vias.length,viasGeneradas:despues.vias.length,sha256Fuente:sha(antes),sha256Generado:sha(despues),conservado:antes.tramos.length>0&&sha(antes)===sha(despues)};});
  const mapaCorrecto=pines.every(p=>p.coincide),cobreConservado=cobre.every(c=>c.conservado);
  return {version:'pcbqa.camara-cad.v1',boardHash:createHash('sha256').update(generado).digest('hex'),sourceBoardHash:createHash('sha256').update(original).digest('hex'),fuente,conector:ref,camara:'camera-module-3-standard',puerto:'cam0',cable:'standard-mini',mapaCorrecto,cobreConservado,pines,cobre,
    adaptacionCable:{origen:'Correspondencia de nombres de señal de tablas oficiales de conectores; continuidad del cable comprado no medida.',mapa22a15:[[1,1],[2,2],[3,3],[4,4],[5,5],[6,6],[7,7],[8,8],[9,9],[10,10],[17,11],[18,12],[20,13],[21,14],[22,15]],sinLaneEnCamara:[11,12,14,15],masaAdicionalPortadora:[13,16,19],nota:'Camera Module 3 completa usa dos carriles y oscilador propio; CAM_IO1 no es un reloj externo requerido. La continuidad y orientación del flexible requieren revisión física.'},
    contornoMedidoMm:{ancho:b.caja[2]-b.caja[0],alto:b.caja[3]-b.caja[1]},
    alimentacion:{nominalV:3.3,pin:'22',red:'/+3.3v',estado:mapaCorrecto?'mapa_coincide':'mapa_difiere',corrienteDisponibleA:null,fuente:'https://www.raspberrypi.com/documentation/accessories/camera.html#camera-connector-pinout-22-pin'},
    notChecked:['No se verificó continuidad del cable comprado ni montaje físico.',...(fuente==='cm4io'?['J6 necesita dos jumpers verticales; el cabezal sin jumpers no une I2C.']:[]),'El pinout nominal y el cobre conservado no prueban alimentación bajo carga, impedancia, skew, SI ni captura.','El esquema se compone de instancias nativas; ERC y paridad requieren ejecutar sus motores y conservar sus hallazgos.']};
}

import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {extraerReferencia} from '../../../plataforma/src/diseno/referencia';
import {componer} from '../../../plataforma/src/diseno/componer';
import {comprobarCamara} from '../../../plataforma/src/diseno/camaras';
import {seleccionCamara} from './camaras';
describe('bloques CSI medidos contra referencia real',()=>{
  for(const cm of ['CM4','CM5'])it(`${cm}: conserva todos los segmentos, vías y pads de seis señales D-PHY`,()=>{
    const fuente=cm==='CM4'?'cm4io':'cm5io',base=`pcbqa/references/raspberry-pi/${cm}IO/${cm==='CM4'?'CM4IOv5':'CM5IO'}`;
    const original=readFileSync(base+'.kicad_pcb','utf8'),pro=JSON.parse(readFileSync(base+'.kicad_pro','utf8'));
    const s=seleccionCamara(`${cm} Camera Module 3 Standard CAM0 Standard-Mini ${cm==='CM4'?'12 V':'USB-C 5 V'}`);
    const ref=extraerReferencia(fuente,original,pro,base+'.kicad_pcb');
    const r=componer({nombre:'camera',fuente,contorno:{ancho:160,alto:100,radio:3,agujeros:[]},bloques:s.bloques.map(id=>({id,...(['modulo','mipi','mipi-2','cabezal-3','pasivos-cm5-gpio-2'].includes(id)?{conservarPosicion:true}:{})}))},ref,pro);
    const e=comprobarCamara(fuente,original,r.pcb);expect(e.mapaCorrecto).toBe(true);expect(e.cobreConservado).toBe(true);expect(e.contornoMedidoMm).toEqual({ancho:160,alto:100});
    const corrupto=r.pcb.replaceAll(fuente==='cm4io'?'/CM4_HighSpeed/CAM0_D0_N':'/CM5_HighSpeed/DPHY0_D0_N','red_cambiada');expect(comprobarCamara(fuente,original,corrupto).mapaCorrecto).toBe(false);
  },15000);
});

import {describe,it,expect} from 'vitest';
import {seleccionCamara} from './camaras';
import {detectarFamilia} from './diseno';
const idea=(cm:string)=>`Portadora Raspberry Pi ${cm}, una Camera Module 3 Standard (IMX708), CSI CAM0, cable de cámara Standard-Mini, ${cm==='CM4'?'12 V DC':'USB-C 5 V'}, 160 × 100 mm`;
describe('catálogo de cámara cerrado',()=>{
  it('selecciona fuente exacta, control I2C y alimentación sin inferir CM',()=>{for(const cm of ['CM4','CM5']){const r=seleccionCamara(idea(cm));expect(r.bloqueos).toEqual([]);expect(r.fuente).toBe(cm==='CM4'?'cm4io':'cm5io');expect(r.camara?.puerto).toBe('cam0');expect(r.bloques).toContain('mipi-2');}expect(detectarFamilia('Camera Module 3 Standard con CSI')).toBe('raspberry');});
  it('bloquea referencias, cables, puertos, alimentación y cantidad incompatibles',()=>{for(const t of [idea('CM4').replace('CM4','CM4 y CM5'),idea('CM4').replace('Standard (','Wide ('),idea('CM4').replace('CAM0','CAM1'),idea('CM4').replace('Standard-Mini','Standard-Standard'),idea('CM4').replace('12 V','100 V'),idea('CM5').replace('USB-C','USB-A'),idea('CM4').replace('una Camera','dos cámaras Camera')])expect(seleccionCamara(t).bloqueos.length,t).toBeGreaterThan(0);});
  it('no interpreta cualquier PCB como cámara',()=>{expect(seleccionCamara('Portadora CM4 con Ethernet').solicitada).toBe(false);expect(seleccionCamara('una cámara con CSI').camara).toBeNull();});
});

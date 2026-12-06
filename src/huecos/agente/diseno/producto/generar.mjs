// Constructor determinista de portadoras. Recibe una ficha validada; nunca ejecuta código de la IA.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parseSexpr, str } from '../../../../../prototipo-vite/src/lib/sexpr.ts';

const q=JSON.stringify, n=v=>Number(v.toFixed(6));
const uid=s=>{const h=createHash('sha256').update(`pcbqa-producto:${s}`).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const root=uid('hoja');
const fx='(effects (font (size 1.27 1.27)))';
function biblioteca(){
  const p=[process.env.KICAD10_FOOTPRINT_DIR,'/Applications/KiCad/KiCad.app/Contents/SharedSupport/footprints','/usr/share/kicad/footprints'].find(p=>p&&existsSync(p));
  if(!p)throw Error('Falta la biblioteca de huellas KiCad 10.');return p;
}
// Conserva el texto KiCad original: no reserializa los átomos de las bibliotecas.
function transformarBloques(texto,tag,fn){
  let out='',i=0;
  while(true){const start=texto.indexOf(`(${tag} `,i);if(start<0)return out+texto.slice(i);
    let depth=0,quoted=false,escape=false,end=start;
    for(;end<texto.length;end++){const c=texto[end];if(quoted){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='(')depth++;else if(c===')'&&--depth===0){end++;break;}}
    out+=texto.slice(i,start)+fn(texto.slice(start,end));i=end;
  }
}
function simbolo(nombre,pins){
  const half=Math.ceil(pins.length/2), h=(half+1)*2.54;
  return `(symbol "DRC:${nombre}" (pin_names (offset 1.016)) (in_bom yes) (on_board yes)
  (property "Reference" "U" (at 0 ${h/2+3} 0) ${fx}) (property "Value" ${q(nombre)} (at 0 ${-h/2-3} 0) ${fx})
  (symbol "${nombre}_0_1" (rectangle (start -12.7 ${h/2}) (end 12.7 ${-h/2}) (stroke (width 0.254) (type default)) (fill (type background))))
  (symbol "${nombre}_1_1" ${pins.map((p,i)=>{const right=i>=half,y=n(h/2-2.54-(i%half)*2.54);return `(pin ${p.tipo??'passive'} line (at ${right?17.78:-17.78} ${y} ${right?180:0}) (length 5.08) (name ${q(p.nombre)} ${fx}) (number ${q(p.pin)} ${fx}))`;}).join('\n')}))`;
}
const pin=(pin,nombre,red=null,tipo='passive')=>({pin:String(pin),nombre,red,tipo});
export function generarProducto(f,dir){
  if(!['gps-usb','temperatura-usb'].includes(f.receta)||!Number.isFinite(f.anchoMm)||f.anchoMm<70||f.anchoMm>200||!Number.isFinite(f.altoMm)||f.altoMm<50||f.altoMm>150)throw Error('Ficha de producto no compatible.');
  const gps=f.receta==='gps-usb';if(gps&&f.anchoMm<85)throw Error('El prototipo GNSS necesita al menos 85 mm de ancho en esta receta.');
  mkdirSync(dir,{recursive:true});mkdirSync(join(dir,'DRC.pretty'));
  const piezas=[], x0=100,y0=75,w=f.anchoMm,h=f.altoMm;
  const xp=[pin(1,'D0_ADC',gps?null:'TEMP_ADC','input'),pin(2,'D1'),pin(3,'D2',f.controlExterno?'CTRL_3V3':null,'output'),pin(4,'D3'),pin(5,'D4_SDA'),pin(6,'D5_SCL'),pin(7,'D6_TX',gps?'HOST_TX':null,'output'),pin(8,'D7_RX',gps?'GNSS_TX':null,'input'),pin(9,'D8'),pin(10,'D9'),pin(11,'D10'),pin(12,'3V3','3V3','power_out'),pin(13,'GND','GND','power_out'),pin(14,'5V_USB')];
  piezas.push({ref:'U1',nombre:'XIAO_ESP32C3_14',valor:'Seeed XIAO ESP32C3',mpn:'113991054',fuente:'xiao-esp32c3',fp:'RF_Module:MCU_Seeed_ESP32C3',x:x0+13,y:y0+h/2,pins:xp,solo14:true,sx:45.72,sy:55.88});
  if(gps){
    const redes={1:'GND',2:'3V3',3:'3V3',4:'GND',5:'GND',6:'GND',10:'GND',11:'GND',13:'GNSS_TX',14:'HOST_TX',15:'GND',16:'GND',17:'3V3',20:'GND'};
    const nombres={2:'VCC_IO',3:'V_BCKP',7:'TIMEPULSE',8:'SAFEBOOT_N',9:'SDA',12:'SCL',13:'TXD',14:'RXD',17:'VCC',18:'RESET_N',19:'EXTINT'};
    piezas.push({ref:'U2',nombre:'SAM_M8Q',valor:'SAM-M8Q-0-10',mpn:'SAM-M8Q-0-10',fuente:'gps-sam-m8q',fp:'RF_GPS:ublox_SAM-M8Q_HandSolder',x:x0+w-26,y:y0+h/2,pins:Array.from({length:20},(_,i)=>pin(i+1,nombres[i+1]??'GND',redes[i+1]??null,[2,3,17].includes(i+1)?'power_in':i+1===13?'output':i+1===14?'input':'passive')),sx:116.84,sy:55.88});
  }else{
    piezas.push({ref:'U2',nombre:'TMP36GT9Z',valor:'TMP36GT9Z',mpn:'TMP36GT9Z',fuente:'tmp36',fp:'Package_TO_SOT_THT:TO-92_Inline',x:x0+w-10,y:y0+h/2,pins:[pin(1,'VS','3V3','power_in'),pin(2,'VOUT','TEMP_ADC','output'),pin(3,'GND','GND','power_in')],sx:116.84,sy:55.88});
  }
  // Desacoplo fuera de la zona de antena. Valores propuestos, no resultados de simulación.
  piezas.push({ref:'C1',nombre:'C_100n',valor:'100n',mpn:null,fuente:'constructor-producto',fp:'Capacitor_SMD:C_0805_2012Metric',x:gps?x0+w-26:x0+w-14,y:gps?y0+h/2-19:y0+h/2-6,pins:[pin(1,'1','3V3'),pin(2,'2','GND')],sx:53.34,sy:116.84});
  piezas.push({ref:'C2',nombre:'C_10u',valor:'10u',mpn:null,fuente:'constructor-producto',fp:'Capacitor_SMD:C_0805_2012Metric',x:x0+29,y:y0+h/2-11,pins:[pin(1,'1','3V3'),pin(2,'2','GND')],sx:116.84,sy:116.84});
  if(f.controlExterno)piezas.push({ref:'J1',nombre:'Control_logico',valor:'CONTROL LOGICO 3V3 / NO CARGA',mpn:null,fuente:'constructor-producto',fp:'Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical',x:x0+8,y:y0+h-9,pins:[pin(1,'GND','GND'),pin(2,'CONTROL','CTRL_3V3'),pin(3,'3V3','3V3')],sx:180.34,sy:116.84});
  const nombrePad=(p,pin)=>pin.red?'/'+pin.red:`unconnected-(${p.ref}-${pin.nombre}-Pad${pin.pin})`;
  const redes=[...new Set(piezas.flatMap(p=>p.pins.map(pin=>nombrePad(p,pin))))];
  const footprints=[],schematic=[],bibliotecas=[],bom=[];
  for(const p of piezas){
    const [lib,name]=p.fp.split(':');let fp=readFileSync(join(biblioteca(),`${lib}.pretty`,`${name}.kicad_mod`),'utf8');
    const sourceHash=createHash('sha256').update(fp).digest('hex');
    const version=fp.match(/^\s*\(version (\d+)\)/m)?.[1];if(!version)throw Error(`La huella ${p.ref} no declara versión de formato.`);
    fp=fp.replace(/^\s*\((version|generator|generator_version) [^\n]*\)\s*$/gm,'').replace(/\(uuid "([^"]+)"\)/g,(_,u)=>`(uuid "${uid(p.ref+u)}")`);
    fp=fp.replace(`(footprint "${name}"`,`(footprint "DRC:${p.nombre}"`).replace('(layer "F.Cu")',`(layer "F.Cu") (at ${p.x} ${p.y}) (uuid "${uid(p.ref)}") (path "/${root}/${uid('sch'+p.ref)}") (sheetname "/") (sheetfile "board.kicad_sch")`);
    fp=fp.replace('(property "Reference" "REF**"',`(property "Reference" "${p.ref}"`).replace(`(property "Value" "${name}"`,`(property "Value" ${q(p.valor)}`);
    const vistos=new Set();
    fp=transformarBloques(fp,'pad',raw=>{const pad=parseSexpr(raw)[0];const numero=str(pad,1);if(!numero)return raw;if(p.solo14&&Number(numero)>14)return '';
      const item=p.pins.find(i=>i.pin===numero);if(!item)throw Error(`Pad inesperado ${p.ref}.${numero}`);vistos.add(numero);
      const red=nombrePad(p,item);
      return raw.slice(0,-1)+` (net ${redes.indexOf(red)+1} ${q(red)}) (pinfunction ${q(item.nombre)}) (pintype ${q(item.tipo)}))`;
    });
    if(p.pins.some(i=>!vistos.has(i.pin)))throw Error(`La huella no incluye todos los pines de ${p.ref}.`);
    // La copia de biblioteca no contiene posiciones, redes o rutas del proyecto.
    const libFp=fp.replace('(footprint "DRC:','(footprint "').replace(/^(\(footprint "[^"]+")/,`$1\n (version ${version})\n (generator "pcbqa")`).replace(`(at ${p.x} ${p.y})`,'').replace(/\(uuid "[^"]+"\)\s*\(path "[^"]+"\)\s*\(sheetname "\/"\)\s*\(sheetfile "board.kicad_sch"\)/,'').replace(/\(net \d+ "[^"]+"\)/g,'');
    writeFileSync(join(dir,'DRC.pretty',`${p.nombre}.kicad_mod`),libFp);
    footprints.push(fp);bibliotecas.push(simbolo(p.nombre,p.pins));
    const half=Math.ceil(p.pins.length/2),height=(half+1)*2.54;
    schematic.push(`(symbol (lib_id "DRC:${p.nombre}") (at ${p.sx} ${p.sy} 0) (unit 1) (in_bom yes) (on_board yes) (uuid "${uid('sch'+p.ref)}")
      (property "Reference" ${q(p.ref)} (at ${p.sx} ${n(p.sy-height/2-3.81)} 0) ${fx}) (property "Value" ${q(p.valor)} (at ${p.sx} ${n(p.sy+height/2+3.81)} 0) ${fx})
      (property "Footprint" "DRC:${p.nombre}" (at ${p.sx} ${p.sy} 0) (effects (font (size 1.27 1.27)) (hide yes)))
      (instances (project "board" (path "/${root}" (reference "${p.ref}") (unit 1)))))`);
    // Etiqueta local en cada pin. Las redes del esquema y los pads salen de la MISMA topología.
    p.pins.forEach((pin,i)=>{const right=i>=half,x=n(p.sx+(right?17.78:-17.78)),y=n(p.sy-height/2+2.54+(i%half)*2.54);
      schematic.push(pin.red?`(label ${q(pin.red)} (at ${x} ${y} ${right?0:180}) ${fx} (uuid "${uid(p.ref+'label'+pin.pin)}"))`:`(no_connect (at ${x} ${y}) (uuid "${uid(p.ref+'nc'+pin.pin)}"))`);
    });
    bom.push({referencia:p.ref,valor:p.valor,mpn:p.mpn,huella:`DRC:${p.nombre}`,fuente:p.fuente,huellaFuente:p.fp,huellaSha256:sourceHash,pines:p.pins});
  }
  const put=(file,value)=>writeFileSync(join(dir,file),typeof value==='string'?value:JSON.stringify(value,null,2),{flag:'wx'});
  put('board.kicad_sch',`(kicad_sch (version 20260101) (generator "pcbqa") (uuid "${root}") (paper "A4") (lib_symbols ${bibliotecas.join('\n')}) ${schematic.join('\n')} (sheet_instances (path "/" (page "1"))))`);
  const zona=layer=>`(zone (net ${redes.indexOf('/GND')+1}) (net_name "/GND") (layer "${layer}") (uuid "${uid('zone'+layer)}") (hatch edge 0.5) (connect_pads (clearance 0.2)) (min_thickness 0.25) (fill yes (thermal_gap 0.3) (thermal_bridge_width 0.3)) (polygon (pts (xy ${x0+.5} ${y0+.5}) (xy ${x0+w-.5} ${y0+.5}) (xy ${x0+w-.5} ${y0+h-.5}) (xy ${x0+.5} ${y0+h-.5}))))`;
  const gx=x0+w-26,gy=y0+h/2;
  const keepout=gps?`(zone (net 0) (net_name "") (layers "F.Cu" "B.Cu") (uuid "${uid('rf-keepout')}") (hatch edge 0.5) (keepout (tracks not_allowed) (vias not_allowed) (pads allowed) (copperpour allowed) (footprints allowed)) (polygon (pts (xy ${gx-6.4} ${gy-6.4}) (xy ${gx+6.4} ${gy-6.4}) (xy ${gx+6.4} ${gy+6.4}) (xy ${gx-6.4} ${gy+6.4}))))`:'';
  put('board.kicad_pcb',`(kicad_pcb (version 20260206) (generator "pcbqa") (general (thickness 1.6))
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (34 "B.Paste" user) (35 "F.Paste" user) (36 "B.SilkS" user) (37 "F.SilkS" user) (38 "B.Mask" user) (39 "F.Mask" user) (44 "Edge.Cuts" user) (46 "B.CrtYd" user) (47 "F.CrtYd" user) (48 "B.Fab" user) (49 "F.Fab" user))
    (setup (pad_to_mask_clearance 0)) (net 0 "") ${redes.map((s,i)=>`(net ${i+1} ${q(s)})`).join('\n')}
    (gr_rect (start ${x0} ${y0}) (end ${x0+w} ${y0+h}) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts") (uuid "${uid('edge')}"))
    ${footprints.join('\n')} ${zona('F.Cu')} ${zona('B.Cu')} ${keepout})`);
  put('board.kicad_pro',{meta:{filename:'board.kicad_pro',version:1},board:{design_settings:{rules:{min_clearance:.2,min_track_width:.25,min_via_diameter:.6,min_through_hole_diameter:.3}}},net_settings:{classes:[{name:'Default',clearance:.2,track_width:.3,via_diameter:.6,via_drill:.3}]}});
  put('sym-lib-table','(sym_lib_table (version 7) (lib (name "DRC") (type "KiCad") (uri "${KIPRJMOD}/DRC.kicad_sym") (options "") (descr "Símbolos del constructor con pines documentados")))');
  put('fp-lib-table','(fp_lib_table (version 7) (lib (name "DRC") (type "KiCad") (uri "${KIPRJMOD}/DRC.pretty") (options "") (descr "Huellas derivadas de KiCad 10; CC-BY-SA-4.0 con excepción de uso en diseños")))');
  put('DRC.kicad_sym',`(kicad_symbol_lib (version 20241209) (generator "pcbqa") ${bibliotecas.map(b=>b.replace('"DRC:','"')).join('\n')})`);
  put('bom.json',bom);put('topologia.json',{redes,componentes:bom,origen:'Receta documentada; no valores del divisor',ficha:f});
  put('ATRIBUCION.txt','Huellas derivadas de las bibliotecas KiCad 10. https://gitlab.com/kicad/libraries/kicad-footprints — CC-BY-SA-4.0 con excepción para diseños electrónicos. El manifiesto identifica la huella original y su SHA256. Los símbolos descriptivos del proyecto y la composición son del constructor PCB QA. Los módulos comerciales no se reproducen internamente.');
  return {componentes:bom,redes,notChecked:['Sin firmware compilado ni mediciones de banco.','La suficiencia del desacoplo y la integridad de alimentación requieren medición.','El ruteo y el plano de masa requieren DRC y revisión RF.','Valores pasivos sin MPN de compra; selección y disponibilidad pendientes.']};
}

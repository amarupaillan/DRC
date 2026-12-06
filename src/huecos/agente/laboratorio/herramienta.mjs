// Puente de herramientas locales. Solo recibe comandos fijos del servidor; no recibe código del modelo.
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { generar, validarFicha, calcular } from '../../../../plataforma/src/pcb/divisor.ts';
import { verificar } from '../../../../plataforma/src/pcb/verificar.ts';
import { medir } from '../../../../plataforma/src/pcb/optimizar.ts';
import { compararProyectos } from '../../../../plataforma/src/pcb/comparar-proyectos.ts';
import { MemoriaMarkov } from '../../../../plataforma/src/pcb/markov.ts';
import { parseSexpr, children, child, str } from '../../../../prototipo-vite/src/lib/sexpr.ts';

const leer = (p) => JSON.parse(readFileSync(p, 'utf8'));
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
let raw = '';
for await (const chunk of process.stdin) {
  raw += chunk;
  if (Buffer.byteLength(raw) > 65536) throw Error('Entrada demasiado grande.');
}
const req = JSON.parse(raw);
const ficha = leer('ficha.json');
validarFicha(ficha);
let resultado;
if (req.accion === 'crear') {
  mkdirSync('cad'); generar(ficha, resolve('cad'));
  const expected = new Map([['TP1','VIN'],['TP2','VOUT'],['TP3','GND'],['R9',String(ficha.inferior_ohm)],...ficha.superiores_ohm.map((r,i)=>[`R${i+1}`,String(r)])]);
  const componentes = [];
  for(const [file,tag] of [['board.kicad_pcb','footprint'],['board.kicad_sch','symbol']]){
    const root=parseSexpr(readFileSync(join('cad',file),'utf8'))[0];
    if(!Array.isArray(root))throw Error('CAD sin raíz.');
    const vistos=new Set();
    for(const pieza of children(root,tag)){
      const props=Object.fromEntries(children(pieza,'property').map(p=>[str(p,1),str(p,2)]));
      if(expected.get(props.Reference)!==props.Value || vistos.has(props.Reference))throw Error('El CAD no corresponde a los componentes del plan.');
      vistos.add(props.Reference);
      if(tag==='footprint'){
        const huella=str(pieza,1),resistor=props.Reference.startsWith('R');
        if(huella!==(resistor?'Resistor_SMD:R_0805_2012Metric':'TestPoint:TestPoint_Pad_D1.5mm'))throw Error('Huella fuera de la familia respaldada.');
        const nets=['VIN',...ficha.superiores_ohm.slice(1).map((_,i)=>`N${i+1}`),'VOUT','GND'];
        const index=props.Reference==='R9'?ficha.superiores_ohm.length:resistor?Number(props.Reference.slice(1))-1:0;
        const netTP=props.Reference==='TP1'?'VIN':props.Reference==='TP2'?'VOUT':'GND';
        for(const pad of children(pieza,'pad')){
          const net=str(child(pad,'net'),2).replace(/^\//,'');
          const expectedNet=resistor?nets[index+Number(str(pad,1))-1]:netTP;
          if(net!==expectedNet)throw Error('Un pin de la PCB no coincide con la topología del plan.');
        }
        componentes.push({referencia:props.Reference,valor:props.Value,huella});
      }
    }
    if(vistos.size!==expected.size)throw Error('Faltan componentes del plan en el CAD.');
  }
  const consistencia={estado:'completed',familia:'divisor-dc',componentes,alcance:'Referencias, valores, huellas y redes de pads de la familia fija. La netlist y paridad se verifican en la fase técnica.'};
  writeFileSync('consistencia.json',JSON.stringify(consistencia,null,2));
  const manifest={archivos:readdirSync('cad').map(nombre=>({nombre:`cad/${nombre}`,sha256:hash(join('cad',nombre)),bytes:readFileSync(join('cad',nombre)).length})),consistenciaSha256:hash('consistencia.json')};
  writeFileSync('manifiesto.json',JSON.stringify(manifest,null,2));
  resultado = { boardHash: hash('cad/board.kicad_pcb'),consistencia,manifiesto:manifest };
} else if (req.accion === 'tecnica') {
  resultado = await verificar(resolve('cad/board.kicad_pcb'), resolve('tecnica'));
} else if (req.accion === 'electrica' || req.accion === 'esfuerzo') {
  const f = req.accion === 'esfuerzo' ? { ...ficha, carga_ohm: req.carga } : ficha;
  resultado = await medir(f, resolve(req.accion));
  if (resultado.boardHash !== hash('cad/board.kicad_pcb')) throw Error('La geometría medida no coincide con la revisión.');
  resultado.verificacion = leer(join(req.accion, 'evidencia/verificacion.json'));
  resultado.spiceDetalle = leer(join(req.accion, 'evidencia/spice.json'));
  resultado.cotas = calcular(f);
} else if (req.accion === 'comparacion') {
  resultado = await compararProyectos(resolve(req.base, 'cad/board.kicad_pro'), resolve('cad/board.kicad_pro'), resolve('comparacion'));
} else if (req.accion === 'aprender' || req.accion === 'consultar-memoria') {
  // Estado de este contexto nuevo: un requisito de carga pendiente (1) o resuelto (0).
  // Memoria separada de las fusiones y de los tests; la observación cita evidencia guardada.
  using memoria = new MemoriaMarkov(resolve('../memoria-ejemplo'));
  const [{ decision }] = memoria.ordenar(req.contexto, 1, [{ accion: 'reducir-impedancia-10' }]);
  resultado = { decision };
  if (req.accion === 'aprender') {
    const observacion = memoria.observar(decision, req.resuelto, resolve('comparacion/retroalimentacion.json'));
    resultado = { decision, observacion, destino: req.resuelto ? 0 : 1 };
  }
} else throw Error('Herramienta no permitida.');
console.log(JSON.stringify({ ...resultado, runtime: process.version, adaptadorSha256: hash(new URL(import.meta.url)) }));

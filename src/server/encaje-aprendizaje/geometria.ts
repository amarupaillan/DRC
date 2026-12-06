import type { CadMedido, Cota, EntradaEncaje, ComprobacionEncaje, EstadoEncaje } from './tipos';

export const mm = (c:Cota) => ({min:c.min*(c.unidad==='cm'?10:1),max:c.max*(c.unidad==='cm'?10:1),fuente:c.fuente});
/** Comparación de caja rectangular, ejes alineados. No comprueba colisiones ni montaje. */
export function comprobarEncaje(cad:CadMedido,e:EntradaEncaje) {
  const faltantes:string[]=[]; const comprobaciones:ComprobacionEncaje[]=[];
  const add=(id:string,valor:number|null,limite:number|null,fuentes:string[],detalle:string)=>{
    const estado:EstadoEncaje=valor===null||limite===null?'no_medido':valor<=limite+1e-9?'dentro_limites_declarados':'fuera_limites';
    comprobaciones.push({id,estado,medidoMm:valor,limiteMm:limite,margenMm:valor===null||limite===null?null:limite-valor,detalle,fuentes});
  };
  const env=e.envolvente,tol=env.toleranciaFabricacion&&mm(env.toleranciaFabricacion),holgura=env.holgura&&mm(env.holgura);
  if(!tol)faltantes.push('Tolerancia de fabricación del contorno, con fuente (± por dimensión).');
  if(!holgura)faltantes.push('Holgura por pared, con fuente.');
  for(const [id,nominal,cota] of [['ancho',e.rotacion===90?cad.altoMm:cad.anchoMm,env.ancho],['alto',e.rotacion===90?cad.anchoMm:cad.altoMm,env.alto]] as const){
    if(!cota)faltantes.push(`Dimensión interior ${id} y tolerancias con fuente.`);
    add(id,tol&&holgura?nominal+tol.max+2*holgura.max:null,cota?mm(cota).min:null,[cad.fuente,...[cota,tol,holgura].filter(Boolean).map(c=>c!.fuente)],'Máximo CAD + tolerancia positiva de dimensión + dos holguras de pared, frente al mínimo interior. Caja alineada; no verifica posiciones de fijación.');
  }
  const alturas=new Map<string,typeof e.alturas[number]>();
  for(const h of e.alturas){if(!cad.referencias.includes(h.referencia))throw Error(`Referencia ausente del CAD: ${h.referencia}`);if(alturas.has(h.referencia))throw Error(`Altura repetida: ${h.referencia}`);if(cad.lados[h.referencia]!==h.lado)throw Error(`Cara distinta del CAD: ${h.referencia}`);alturas.set(h.referencia,h);}
  const sinAltura=cad.referencias.filter(ref=>!alturas.has(ref));
  if(sinAltura.length)faltantes.push(`Altura máxima desde superficie PCB no medida: ${sinAltura.join(', ')}.`);
  if(!env.espesorPlaca)faltantes.push('Intervalo de espesor fabricado con fuente; el nominal CAD no declara tolerancia.');
  if(cad.espesorMm===null)faltantes.push('Espesor nominal no declarado en CAD; el valor por defecto de KiCad no se usa como medición.');
  else if(env.espesorPlaca){const t=mm(env.espesorPlaca);if(cad.espesorMm<t.min-1e-9||cad.espesorMm>t.max+1e-9)throw Error('El intervalo de espesor fabricado no contiene el nominal CAD.');}
  if(!env.alturaInterior)faltantes.push('Altura interior con tolerancias y fuente.');
  if(!e.declaracionEspacios)faltantes.push('Declaración completa de salientes de conectores, flexibles y cables con fuente.');
  if(new Set(e.espacios.map(x=>x.id)).size!==e.espacios.length)throw Error('Espacio de conector/cable repetido.');
  const maxLado=(lado:'superior'|'inferior')=>Math.max(0,...e.alturas.filter(x=>x.lado===lado).map(x=>mm(x.altura).max),...e.espacios.filter(x=>x.lado===lado).map(x=>mm(x.altura).max));
  // Alturas/espacios son cotas de saliente total desde su superficie de PCB, no radios inferidos.
  const z=sinAltura.length||!env.espesorPlaca||!holgura||!e.declaracionEspacios?null:mm(env.espesorPlaca).max+maxLado('superior')+maxLado('inferior')+2*holgura.max;
  add('altura',z,env.alturaInterior?mm(env.alturaInterior).min:null,[cad.fuente,...[env.alturaInterior,env.espesorPlaca,holgura,...e.alturas.map(x=>x.altura),...e.espacios.map(x=>x.altura),e.declaracionEspacios].filter(Boolean).map(x=>x!.fuente)],'Espesor máximo + saliente superior máximo + saliente inferior máximo + dos holguras. Espacios declarados desde superficie PCB; no modela trayectorias del cable.');
  const estado:EstadoEncaje=comprobaciones.some(c=>c.estado==='fuera_limites')?'fuera_limites':faltantes.length||comprobaciones.some(c=>c.estado==='no_medido')?'no_medido':'dentro_limites_declarados';
  return {estado,comprobaciones,faltantes,notChecked:['Solo contorno Edge.Cuts y altura declarada en caja rectangular alineada, orientación 0° o 90°; no comprueba fijación, posición XY/Z ni recortes interiores.','No mide salientes XY de huellas, conectores, módulos o cámara, ni colisiones de cuerpos; el contorno puede caber aunque un componente sobresalga.','No mide cuerpos STEP, radios/trayectorias de flexibles, tolerancia de montaje, resistencia mecánica, estanqueidad ni funcionamiento.','Las fuentes dimensionales son declaraciones trazables aportadas por la persona; no han sido autenticadas ni medidas en banco.']};
}

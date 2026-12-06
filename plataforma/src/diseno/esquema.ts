/** Subconjunto de una jerarquía nativa: nunca sintetiza pines, tipos eléctricos ni redes. */
import {cpSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {leer,esLista,hijos,nombre,texto,escribir,atomo,type Lista} from './sexpr.ts';
export function componerEsquema(directorioFuente:string,raizFuente:string,salida:string,refs:readonly string[]){
  const conservar=new Set(refs),presentes=new Set<string>(),retiradas=new Set<string>();
  const esquemas=readdirSync(directorioFuente).filter(n=>n.endsWith('.kicad_sch'));
  if(!esquemas.includes(raizFuente))throw Error('Falta el esquema raíz original.');
  for(const archivo of esquemas){
    const root=leer(readFileSync(join(directorioFuente,archivo),'utf8'))[0] as Lista;
    const resultado=root.filter(n=>{
      if(!esLista(n)||nombre(n)!=='symbol')return true;
      const ref=texto(hijos(n,'property').find(p=>texto(p,1)==='Reference'),2);
      if(!ref)throw Error('Una instancia de símbolo no tiene referencia.');
      if(ref.startsWith('#'))return true;
      if(conservar.has(ref)){presentes.add(ref);return true;}
      retiradas.add(ref);return false;
    });
    // KiCad 6 guarda anotaciones en symbol_instances de la raíz; KiCad 9 en instances.
    function actualizar(n:Lista){for(const c of n){if(!esLista(c))continue;if(nombre(c)==='project')c[1]=atomo('board',true);if(nombre(c)==='symbol_instances'){c.splice(1,c.length-1,...c.slice(1).filter(p=>!esLista(p)||hijos(p,'reference').every(r=>texto(r,1).startsWith('#')||conservar.has(texto(r,1)))));}actualizar(c);}}
    actualizar(resultado);
    writeFileSync(join(salida,archivo===raizFuente?'board.kicad_sch':archivo),escribir(resultado)+'\n');
  }
  for(const n of readdirSync(directorioFuente)){if(n.endsWith('.kicad_sym')||n.endsWith('.pretty')||['fp-lib-table','sym-lib-table'].includes(n))cpSync(join(directorioFuente,n),join(salida,n),{recursive:true,errorOnExist:true});}
  const faltantes=refs.filter(r=>!presentes.has(r));
  if(faltantes.length)throw Error('No se encontraron símbolos nativos para: '+faltantes.join(', '));
  const informe={version:'pcbqa.esquema-subconjunto.v1',raiz:basename(raizFuente),simbolosConservados:[...presentes].sort(),simbolosRetirados:[...retiradas].sort(),hojas:esquemas,metodo:'Instancias y unidades originales con su cableado, etiquetas y bibliotecas; se retiran únicamente componentes fuera de los bloques seleccionados.',notChecked:['Cableado abierto tras retirar componentes requiere ERC.','La correspondencia pin-red exige exportar netlist y repetir paridad de KiCad; no se supone por haber copiado símbolos.']};
  writeFileSync(join(salida,'esquema-composicion.json'),JSON.stringify(informe,null,2));return informe;
}

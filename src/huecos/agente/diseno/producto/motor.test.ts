import { describe,it,expect } from 'vitest';
import { normalizarErc } from './motor';
import { restaurarVersionHuella } from './bibliotecas';

// Ejemplos sintéticos para comprobar el adaptador; no son resultados de una PCB.
const reporte=(violations:unknown[]=[])=>({kicad_version:'SAMPLE',ignored_checks:[{key:'sample_ignored',description:'SAMPLE: no comprobado'}],included_severities:['error','warning','exclusion'],sheets:[{violations}]});
describe('Bibliotecas y evidencia ERC',()=>{
  it('restaura exclusivamente la cabecera, conservando el cuerpo de la huella',()=>{
    const raw='(footprint "SAMPLE"\n (fp_arc (start 0 0) (mid 1 1) (end 2 0)))',fixed=restaurarVersionHuella(raw,'20260206');
    expect(fixed.replace('\n (version 20260206)\n (generator "pcbqa")','')).toBe(raw);
    expect(restaurarVersionHuella(fixed,'20260206')).toBe(fixed);
    expect(()=>restaurarVersionHuella(raw,'INVENTADA')).toThrow();
    expect(()=>restaurarVersionHuella('(kicad_pcb SAMPLE)','20260206')).toThrow();
  });
  it('conserva mensaje exacto, exclusión, código y puntero real por hoja',()=>{
    const entrada={type:'footprint_link_issues',severity:'warning',description:'SAMPLE: biblioteca ausente',items:[{description:'SAMPLE U2',uuid:'SAMPLE',pos:{x:10,y:20}}]};
    const r=normalizarErc(reporte([entrada]),5),f=r.findings[0];
    expect(f.message).toBe(entrada.description);expect(f.section).toBe('erc');expect(f.evidence.jsonPointer).toBe('/sheets/0/violations/0');expect(f.evidence.raw).toEqual(entrada);
    expect(r.coverage.ignoredChecks[0].key).toBe('sample_ignored');expect(r.coverage.notChecked.length).toBeGreaterThan(0);
    expect(normalizarErc(reporte([{...entrada,severity:'exclusion'}]),5).findings[0].excluded).toBe(true);
  });
  it('no convierte un reporte incompleto o un código contradictorio en cero hallazgos',()=>{
    expect(()=>normalizarErc({sheets:[]},0)).toThrow();expect(()=>normalizarErc(reporte(),5)).toThrow();
    expect(()=>normalizarErc(reporte([{}]),0)).toThrow();expect(normalizarErc(reporte(),0).findings).toEqual([]);
  });
});

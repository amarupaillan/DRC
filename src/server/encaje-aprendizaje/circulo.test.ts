import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { kicadEnv } from '@/server/kicad/locate';
import { bloquesPlaca } from '@/server/runs/sexpr-texto';
import { comprobarEncaje } from './geometria';
import { EntradaEncaje, type CadMedido } from './tipos';

describe('medición nativa de un círculo: el polígono no reduce la cota',()=>{
  it('mide 60 mm exactos, rechaza 59.999 mm y redondea un radio diagonal hacia fuera en la grilla CAD',async ctx=>{
    const python=process.env.PCBQA_KICAD_PYTHON||'/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3';
    try{await access(python);}catch{ctx.skip();return;}
    const tmp=await mkdtemp(path.join(os.tmpdir(),'pcbqa-circulo-real-'));
    try{
      let pcb=await readFile('pcbqa/examples/kicad-10.0.8-sonda/A/placa.kicad_pcb','utf8');
      const bloques=bloquesPlaca(pcb);
      for(const b of bloques.hijos.filter(b=>b.cabeza.startsWith('gr_')&&/\(layer\s+"?Edge\.Cuts"?\)/.test(b.texto)).reverse())pcb=pcb.slice(0,b.inicio)+pcb.slice(b.fin);
      const medir=async(endY:string,extra='')=>{
        const fin=bloquesPlaca(pcb).raiz.fin;
        await writeFile(path.join(tmp,'board.kicad_pcb'),pcb.slice(0,fin)+extra+`(gr_circle (center 30 30) (end 60 ${endY}) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts") (uuid "634f640b-c53e-4e43-b466-7b9943a5d1cf"))`+pcb.slice(fin));
        const p=await promisify(execFile)(python,[path.resolve('src/server/encaje-aprendizaje/medir_cad.py')],{cwd:tmp,env:kicadEnv(),timeout:20000,maxBuffer:1024*1024});
        return JSON.parse(p.stdout) as Omit<CadMedido,'boardHash'|'isSampleData'|'fuente'|'medicionCadId'>;
      };
      const m=await medir('30');
      expect(m.anchoMm).toBe(60);expect(m.altoMm).toBe(60);
      expect(m.metodoMedicion).toBe('circulo-analitico-cota-superior-1nm');
      expect(m.medicionAnalitica?.centroMm).toEqual([30,30]);expect(m.medicionAnalitica?.radioMm).toBe(30);
      const cad:CadMedido={...m,boardHash:'a'.repeat(64),isSampleData:true,fuente:'KiCad real sobre fixture propia; no una pieza física',medicionCadId:'SAMPLE'};
      const cota=(min:number)=>({min,max:min,unidad:'mm' as const,fuente:'SAMPLE: condición numérica declarada del control'});
      const entrada=EntradaEncaje.parse({accion:'medir',runId:'run-20261206124414-b56367',boardHash:cad.boardHash,envolvente:{ancho:cota(59.999),alto:cota(60),toleranciaFabricacion:cota(0),holgura:cota(0)}});
      const r=comprobarEncaje(cad,entrada);
      expect(r.estado).toBe('fuera_limites');expect(r.comprobaciones[0].margenMm).toBeCloseTo(-0.001);
      const limiteExacto=comprobarEncaje(cad,{...entrada,envolvente:{...entrada.envolvente,ancho:cota(60)}});
      expect(limiteExacto.comprobaciones[0].margenMm).toBe(0);
      const diagonal=await medir('30.000001');
      expect(diagonal.anchoMm).toBe(60.000001);expect(diagonal.altoMm).toBe(60.000001);
      const conCorte=await medir('30','(footprint "SAMPLE:cutout" (layer "F.Cu") (at 30 30) (property "Reference" "CUTOUT" (at 0 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.1)))) (fp_circle (center 0 0) (end 1 0) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts")))');
      expect(conCorte.metodoMedicion).toBe('contorno-poligonizado-kicad');
      expect(conCorte.medicionAnalitica).toBeNull();
    }finally{await rm(tmp,{recursive:true,force:true});}
  },45000);
});

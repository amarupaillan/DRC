import { describe,it,expect } from 'vitest';
import { ALCANCE_CICLO,VERSION_CICLO,AutorizacionCiclo,DecisionCiclo,prepararPaqueteCiclo,validarAlcanceCiclo,validarDecisionCiclo } from './ciclo-producto';
import { PeticionDiseno } from './diseno';
import type { PropuestaReparacion } from './reparaciones-producto';
import type { evidenciaProducto } from './evidencia-producto';
// Datos sintéticos: verifican permisos y transporte; no constituyen resultados CAD.
const id='10000000-0000-4000-a000-000000000001',hash='a'.repeat(64);
const a=AutorizacionCiclo.parse({id,version:VERSION_CICLO,fecha:'SAMPLE',tipo:'ensayo_de_desarrollo',revisionOrigen:id,boardHash:hash,planHash:hash,requisitosHash:hash});
const p:PropuestaReparacion={version:'pcbqa.reparacion-producto.v1',id,hash,creada:'SAMPLE',revisionOrigen:id,boardHash:hash,rulesHash:hash,planHash:hash,requisitosHash:hash,operadorHash:hash,titulo:'SAMPLE',operacion:{tipo:'mover_c1_gnss',referencia:'C1',desde:{x:159,y:89.5},hasta:{x:159,y:83.5}},objetivo:{tipo:'separacion_gnss',antes:4.625,esperado:10.625,limite:10,unidad:'mm'},evidencias:[{archivo:'SAMPLE',puntero:'/SAMPLE',fuente:'SAMPLE'}],riesgos:['SAMPLE'],pruebas:['SAMPLE'],requiresHumanApproval:true,isSampleData:true};
const e={revisionId:id,boardHash:hash,rulesHash:hash,requisitosHash:hash,isSampleData:true,fases:[],hallazgos:[],erc:null,notChecked:['SAMPLE: no medido'],cierre:{sinHallazgosCad:false,bloqueos:['SAMPLE'],pendientes:['RF sin medir'],alcance:'SAMPLE'},inspeccion:null} as unknown as Awaited<ReturnType<typeof evidenciaProducto>>;
describe('Autorización y paquete del ciclo automático',()=>{
  it('exige autorización explícita, versión y hash de la PCB en la API',()=>{
    const r={accion:'reparar_automaticamente',id,revision:1,boardHash:hash,version:VERSION_CICLO,aprobada:true};
    expect(PeticionDiseno.safeParse(r).success).toBe(true);
    for(const cambio of [{aprobada:false},{aprobada:undefined},{version:'SAMPLE'},{boardHash:undefined},{comando:'SAMPLE'}])expect(PeticionDiseno.safeParse({...r,...cambio}).success).toBe(false);
  });
  it('limita intentos y conserva familia de requisitos y tipo de aprobación',()=>{
    expect(()=>validarAlcanceCiclo(p,a,1)).not.toThrow();
    expect(ALCANCE_CICLO.maxIntentos).toBe(3);
    for(const intento of [0,4,1.5])expect(()=>validarAlcanceCiclo(p,a,intento)).toThrow();
    for(const cambio of [{planHash:'SAMPLE'},{requisitosHash:'SAMPLE'},{isSampleData:false}])expect(()=>validarAlcanceCiclo({...p,...cambio},a,1)).toThrow();
  });
  it('no permite movimientos laterales, descendentes ni superiores a 20 mm',()=>{
    for(const hasta of [{x:160,y:83.5},{x:159,y:90},{x:159,y:69}])expect(()=>validarAlcanceCiclo({...p,operacion:{tipo:'mover_c1_gnss',referencia:'C1',desde:{x:159,y:89.5},hasta}},a,1)).toThrow();
  });
  it('acepta solo la propuesta exacta y fuentes conocidas del paquete',()=>{
    const decision=DecisionCiclo.parse({accion:'aplicar',propuestaId:id,propuestaHash:hash,motivo:'SAMPLE',fuentes:['operador','motores']});
    expect(()=>validarDecisionCiclo(decision,p)).not.toThrow();
    expect(()=>validarDecisionCiclo({...decision,propuestaHash:'b'.repeat(64)},p)).toThrow();
    expect(DecisionCiclo.safeParse({...decision,fuentes:['CAD directo']}).success).toBe(false);
    expect(DecisionCiclo.safeParse({...decision,codigo:'SAMPLE'}).success).toBe(false);
    expect(()=>validarDecisionCiclo({...decision,accion:'detener'},p)).toThrow();
    expect(()=>validarDecisionCiclo({...decision,accion:'detener',propuestaId:null,propuestaHash:null},p)).not.toThrow();
  });
  it('mantiene limitaciones y rechaza evidencia ajena, ausente, CAD crudo o exceso de tamaño',()=>{
    const paquete=prepararPaqueteCiclo(e,p,a,1);
    expect(JSON.stringify(paquete)).toContain('RF sin medir');expect(JSON.stringify(paquete)).toContain('SAMPLE: no medido');
    expect(()=>prepararPaqueteCiclo(null,p,a,1)).toThrow();
    expect(()=>prepararPaqueteCiclo(e,p,a,1,[])).toThrow();
    expect(()=>prepararPaqueteCiclo(e,p,a,1,[id,id])).toThrow();
    expect(()=>validarAlcanceCiclo({...p,operacion:{tipo:'relajar_reglas'} as unknown as PropuestaReparacion['operacion']},a,1)).toThrow();
    expect(()=>prepararPaqueteCiclo({...e!,boardHash:'b'.repeat(64)},p,a,1)).toThrow();
    expect(()=>prepararPaqueteCiclo(e,{...p,titulo:'(kicad_pcb SAMPLE)'},a,1)).toThrow();
    expect(()=>prepararPaqueteCiclo(e,{...p,titulo:'SAMPLE'.repeat(6000)},a,1)).toThrow();
  });
});

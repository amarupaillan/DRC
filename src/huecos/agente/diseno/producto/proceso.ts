import { spawn } from 'node:child_process';

interface Opciones {
  cwd:string;timeoutMs:number;maxOutputBytes:number;env:Record<string,string>;stdin?:string;
}
/** Ejecutor del adaptador de producto: entorno explícito, sin shell y corte del grupo de procesos.
 * No importa utilidades de plataforma que dependen de otro entorno de tipos de Node/Next. */
export async function ejecutarFijo(bin:string,args:readonly string[],opts:Opciones){
  const inicio=Date.now();
  return new Promise<{exitCode:number|null;timedOut:boolean;spawnFailed:boolean;spawnError:string|null;stdout:string;stderr:string;outputTruncated:boolean;durationMs:number}>(resolve=>{
    let stdout='',stderr='',used=0,timedOut=false,outputTruncated=false,settled=false;
    const control:{timer?:ReturnType<typeof setTimeout>}={};
    const finish=(exitCode:number|null,spawnError:string|null=null)=>{
      if(settled)return;settled=true;if(control.timer)clearTimeout(control.timer);
      resolve({exitCode,timedOut,spawnFailed:spawnError!==null,spawnError,stdout,stderr,outputTruncated,durationMs:Date.now()-inicio});
    };
    let child:ReturnType<typeof spawn>;
    try{child=spawn(bin,[...args],{cwd:opts.cwd,env:opts.env as NodeJS.ProcessEnv,shell:false,detached:process.platform!=='win32',windowsHide:true,stdio:['pipe','pipe','pipe']});}
    catch(e){finish(null,(e as Error).message);return;}
    const matar=()=>{try{if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{/* Ya terminó. */}};
    control.timer=setTimeout(()=>{timedOut=true;matar();},opts.timeoutMs);
    const take=(chunk:Buffer,error:boolean)=>{
      const room=Math.max(0,opts.maxOutputBytes-used);used+=chunk.length;
      const text=chunk.subarray(0,room).toString('utf8');if(error)stderr+=text;else stdout+=text;
      if(used>opts.maxOutputBytes){outputTruncated=true;matar();}
    };
    child.stdout?.on('data',(c:Buffer)=>take(c,false));child.stderr?.on('data',(c:Buffer)=>take(c,true));
    child.on('error',e=>finish(null,e.message));child.on('close',code=>finish(timedOut?null:code));
    child.stdin?.on('error',()=>{});child.stdin?.end(opts.stdin??'');
  });
}

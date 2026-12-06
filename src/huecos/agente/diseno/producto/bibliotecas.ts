/** Reparación de serialización del constructor anterior: solo añade la cabecera ausente.
 * El cuerpo de la huella, los pads y la geometría se conservan byte a byte. */
export function restaurarVersionHuella(raw:string,version:string){
  if(!/^\(footprint "[^"\r\n]+"/.test(raw))throw Error('La biblioteca no tiene una huella válida.');
  if(/\(version \d+\)/.test(raw))return raw;
  if(version!=='20260206')throw Error('La recuperación de formato solo admite las huellas KiCad 10 del constructor.');
  return raw.replace(/^(\(footprint "[^"\r\n]+")/,`$1\n (version ${version})\n (generator "pcbqa")`);
}

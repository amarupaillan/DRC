/** Catálogo deliberadamente cerrado: cámara completa comercial, no sensor desnudo. */
export const CAMARA_DEMO = {
  id: 'camera-module-3-standard' as const,
  nombre: 'Raspberry Pi Camera Module 3 Standard · IMX708 · filtro IR',
  puerto: 'cam0' as const, cable: 'standard-mini' as const,
  consultado: '2026-12-06',
  fuentes: [
    'https://www.raspberrypi.com/products/camera-module-3/',
    'https://www.raspberrypi.com/documentation/accessories/camera.html',
    'https://www.raspberrypi.com/documentation/computers/compute-module.html',
  ],
};
export function seleccionCamara(texto: string) {
  const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const solicitada = /camar|camera|\bcsi\b|imx708/.test(t);
  const bloqueos: string[] = [];
  if (!solicitada) return { solicitada, bloqueos, fuente: null, camara: null, bloques: [] as string[], limitaciones: [] as string[] };
  const cm4 = /\bcm4\b|compute module\s*4\b/.test(t), cm5 = /\bcm5\b|compute module\s*5\b/.test(t);
  const fuente = cm4 === cm5 ? null : cm5 ? 'cm5io' as const : 'cm4io' as const;
  if (!fuente) bloqueos.push('Elige una única referencia CM4 o CM5 para la cámara. No se mezcla ni se infiere el Compute Module.');
  if (!/(?:camera module\s*3|modulo de camara\s*3)\s*(?:standard|estandar)/.test(t) || /\bwide\b|\bnoir\b|sensor\s+(?:desnudo|suelto)|camera module\s*[124]\b|\bimx(?:219|477|500)\b/.test(t)) bloqueos.push('Solo está catalogada la Raspberry Pi Camera Module 3 Standard con filtro IR (IMX708). Elige esa referencia exacta; otras variantes requieren otro caso de integración.');
  if (!/\bcam\s*0\b/.test(t) || /\bcam\s*1\b/.test(t)) bloqueos.push('Este caso conserva exclusivamente CSI CAM0 (CAM/DISP0 en CM5). Selecciona el puerto exacto antes de construir.');
  if (!/standard\s*[-–—]\s*mini/.test(t) || /cable\s+(?:de\s+)?(?:pantalla|display)|standard\s*[-–—]\s*standard|mini\s*[-–—]\s*mini/.test(t)) bloqueos.push('Hace falta el cable de cámara Raspberry Pi Standard-Mini (15 a 22 pines). Un cable de pantalla o un flexible directo de 15 pines no lo sustituye.');
  if (/\b(?:2|dos|3|tres|4|cuatro)\s+camaras?\b|\busb\s+camar|camar\w*\s+usb|\bhdmi\s+(?:capture|captur)/.test(t)) bloqueos.push('Este caso admite una sola Camera Module 3 por CSI CAM0; no implementa multicámara ni captura USB/HDMI.');
  const tensiones = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*v(?:oltios)?\b/g)].map(m => Number(m[1].replace(',', '.')));
  if (fuente === 'cm4io' && (!tensiones.includes(12) || tensiones.some(v => v !== 12))) bloqueos.push('El caso CM4 conserva la entrada DC de 12 V y su convertidor de la CM4 IO. Declara esa alimentación; no se sustituye otra tensión.');
  if (fuente === 'cm5io' && (!/usb\s*-?\s*c/.test(t) || !tensiones.includes(5) || tensiones.some(v => v !== 5))) bloqueos.push('El caso CM5 conserva la entrada USB-C de 5 V de la CM5 IO. Declara esa alimentación; otros perfiles requieren comprobar su etapa de potencia.');
  return { solicitada, bloqueos, fuente, camara: bloqueos.length ? null : { id: CAMARA_DEMO.id, puerto: CAMARA_DEMO.puerto, cable: CAMARA_DEMO.cable },
    bloques: fuente === 'cm4io' ? ['modulo','mipi-2','mipi','cabezal-3','entrada-dc','fuente','entrada-12v'] : fuente === 'cm5io' ? ['modulo','mipi-2','usb-c','pasivos-cm5-gpio','pasivos-cm5-gpio-2'] : [],
    limitaciones: ['Cámara completa externa: no se ha diseñado el sensor IMX708 desnudo ni un ISP.', 'CAM0 y el módulo conservan posiciones y cobre de la referencia; no se autorutean los pares D-PHY.',
      fuente === 'cm4io' ? 'CM4 CAM0 requiere dos jumpers verticales en J6. La placa conserva ese cabezal; el montaje y la continuidad del flexible siguen pendientes.' : 'CM5 CAM/DISP0 no requiere los jumpers de CAM/DISP1.',
      'El conector entrega 3,3 V nominales. Corriente disponible, rizado, potencia, SI, EMC, enfoque, firmware y captura de imagen no están medidos.',
      'Se genera un subconjunto del esquema nativo con cableado y bibliotecas originales. Retirar componentes deja cables abiertos: ERC y paridad deben ejecutarse y sus hallazgos permanecen visibles. El caso no entrega una cámara funcional verificada.'] };
}

// Genera public/samples/demo.kicad_pcb: placa SINTÉTICA de 4 capas con violaciones puestas a propósito.
// No sale de KiCad; sirve para probar el lector y el motor. Uso: node scripts/gen-demo.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const nets = ['', 'GND', '+3V3', '+1V8', 'VCC_CORE', 'CLK', 'D0', 'D1', 'D2', 'D3', 'RST', 'USB_P', 'USB_N'];
const id = (n) => nets.indexOf(n);
const out = [];
const seg = (x1, y1, x2, y2, w, layer, net) => out.push(`  (segment (start ${x1} ${y1}) (end ${x2} ${y2}) (width ${w}) (layer "${layer}") (net ${id(net)}))`);
const via = (x, y, size, drill, net) => out.push(`  (via (at ${x} ${y}) (size ${size}) (drill ${drill}) (layers "F.Cu" "B.Cu") (net ${id(net)}))`);

// U1: encapsulado BGA 8x8, paso 0.8 mm
const pads = [];
const sig = ['D0', 'D1', 'D2', 'D3', 'CLK', 'RST', 'USB_P', 'USB_N'];
for (let r = 0; r < 8; r++) {
  for (let c = 0; c < 8; c++) {
    const inner = r > 1 && r < 6 && c > 1 && c < 6;
    const net = inner ? ((r + c) % 2 ? 'GND' : 'VCC_CORE') : r === 0 ? sig[c] : (r + c) % 3 ? 'GND' : '+1V8';
    const name = 'ABCDEFGH'[r] + (c + 1);
    pads.push(`    (pad "${name}" smd circle (at ${(c - 3.5) * 0.8} ${(r - 3.5) * 0.8}) (size 0.4 0.4) (layers "F.Cu" "F.Paste" "F.Mask") (net ${id(net)} "${net}"))`);
  }
}
out.push(`  (footprint "Package_BGA:BGA-64_8x8_P0.8mm" (layer "F.Cu") (at 30 20)\n    (property "Reference" "U1" (at 0 -4.5) (layer "F.SilkS"))\n${pads.join('\n')}\n  )`);

// Condensadores de desacoplo 0402, uno girado 90°
const cap = (ref, x, y, a, n1, n2) =>
  out.push(
    `  (footprint "Capacitor_SMD:C_0402_1005Metric" (layer "F.Cu") (at ${x} ${y}${a ? ' ' + a : ''})\n    (property "Reference" "${ref}" (at 0 -1.2${a ? ' ' + a : ''}) (layer "F.SilkS"))\n` +
      `    (pad "1" smd roundrect (at -0.48 0${a ? ' ' + a : ''}) (size 0.56 0.62) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25) (net ${id(n1)} "${n1}"))\n` +
      `    (pad "2" smd roundrect (at 0.48 0${a ? ' ' + a : ''}) (size 0.56 0.62) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25) (net ${id(n2)} "${n2}"))\n  )`,
  );
cap('C1', 24, 15, 0, '+1V8', 'GND');
cap('C2', 36, 15, 0, 'VCC_CORE', 'GND');
cap('C3', 24, 25, 90, '+3V3', 'GND');
cap('C4', 36, 25, 0, '+1V8', 'GND');

// J1: conector pasante 1x6, paso 2.54. El pad 6 tiene anillo de 0.10 mm (violación).
const j = [];
['+3V3', 'GND', 'USB_P', 'USB_N', 'RST', 'CLK'].forEach((n, i) => {
  const size = i === 5 ? 1.2 : 1.7;
  j.push(`    (pad "${i + 1}" thru_hole ${i === 0 ? 'rect' : 'oval'} (at 0 ${i * 2.54}) (size ${size} ${size}) (drill 1.0) (layers "*.Cu" "*.Mask") (net ${id(n)} "${n}"))`);
});
out.push(`  (footprint "Connector_PinHeader_2.54mm:PinHeader_1x06" (layer "F.Cu") (at 6 12)\n    (property "Reference" "J1" (at 0 -2.3) (layer "F.SilkS"))\n${j.join('\n')}\n  )`);

// Ruteo correcto
seg(6, 12, 16, 26.5, 0.5, 'B.Cu', '+3V3'); // por la cara inferior: no cruza el par USB
seg(16, 26.5, 22, 26.5, 0.5, 'B.Cu', '+3V3');
via(22, 26.5, 0.8, 0.4, '+3V3');
seg(22, 26.5, 24, 25.48, 0.5, 'F.Cu', '+3V3');
seg(6, 17.08, 14, 17.08, 0.2, 'F.Cu', 'USB_P');
seg(6, 19.62, 14, 19.62, 0.2, 'F.Cu', 'USB_N');
seg(14, 17.08, 22, 18, 0.2, 'F.Cu', 'USB_P');
seg(14, 19.62, 22, 18.6, 0.2, 'F.Cu', 'USB_N');
for (let c = 0; c < 4; c++) seg(27.2 + c * 0.8, 17.2, 27.2 + c * 0.8, 8 - c, 0.15, 'F.Cu', sig[c]);
seg(23.52, 15, 20, 15, 0.3, 'F.Cu', '+1V8');
seg(36.48, 15, 42, 15, 0.4, 'B.Cu', 'GND');
seg(42, 15, 42, 30, 0.4, 'B.Cu', 'GND');
seg(10, 34, 50, 34, 0.25, 'In1.Cu', 'GND');
via(20, 15, 0.6, 0.3, '+1V8');
via(42, 15, 0.6, 0.3, 'GND');
via(42, 30, 0.6, 0.3, 'GND');
via(48, 20, 0.6, 0.3, 'VCC_CORE');

// ── Violaciones a propósito ──
seg(35.52, 15, 34.5, 16.2, 0.09, 'F.Cu', 'VCC_CORE'); // pista de 0.09 mm
seg(44, 8, 54, 8, 0.2, 'F.Cu', 'D0'); // dos pistas a 0.08 mm de borde a borde
seg(44, 8.28, 54, 8.28, 0.2, 'F.Cu', 'D1');
via(50, 26, 0.45, 0.15, 'RST'); // taladro de 0.15 mm
via(52, 30, 0.4, 0.3, 'CLK'); // anillo de 0.05 mm
seg(20, 39.85, 40, 39.85, 0.2, 'B.Cu', 'RST'); // a 0.05 mm del borde inferior
via(12, 28, 0.6, 0.3, 'D2'); // dos taladros con 0.10 mm de material entre ellos
via(12.4, 28, 0.6, 0.3, 'D2');
seg(48, 20, 54, 20, 0.12, 'F.Cu', 'VCC_CORE'); // alimentación con pista fina

const file = `(kicad_pcb (version 20240108) (generator "drc-gen-demo") (generator_version "8.0")
  (general (thickness 1.6))
  (paper "A4")
  (layers
    (0 "F.Cu" signal)
    (1 "In1.Cu" power)
    (2 "In2.Cu" power)
    (31 "B.Cu" signal)
    (36 "B.SilkS" user "B.Silkscreen")
    (37 "F.SilkS" user "F.Silkscreen")
    (44 "Edge.Cuts" user)
  )
${nets.map((n, i) => `  (net ${i} "${n}")`).join('\n')}
  (gr_rect (start 0 0) (end 60 40) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))
  (gr_circle (center 4 4) (end 5.6 4) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))
${out.join('\n')}
  (zone (net 1) (net_name "GND") (layer "In2.Cu") (hatch edge 0.5)
    (polygon (pts (xy 1 1) (xy 59 1) (xy 59 39) (xy 1 39)))
  )
)
`;
mkdirSync('public/samples', { recursive: true });
writeFileSync('public/samples/demo.kicad_pcb', file);
console.log(`demo.kicad_pcb: ${file.length} bytes`);

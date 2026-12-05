# Fixtures

Diseños propios, no confidenciales y de baja tensión. No se guardan aquí diseños de clientes.

Una carpeta por fixture:

```
pcbqa/fixtures/<nombre>/
  A/   placa.kicad_pcb, placa.kicad_pro y, si aplica, placa.kicad_dru
  B/   los mismos archivos, con la corrección
  README.md   qué infracción tiene A, cómo la corrige B y el resultado esperado de cada una
```

Reglas (PCBQA-F2):

- A y B son el mismo proyecto con las mismas reglas. `.kicad_pro` y `.kicad_dru` no cambian entre A y B.
- A tiene una infracción reproducible. B la corrige moviendo o cambiando geometría; no la excluye ni relaja la regla.
- La evidencia de CLI de cada revisión va en `pcbqa/evidence/<nombre>/`.

Responsable: Benjamín Fiora.

# Procedencia: copia de lectura del knowledge local de DRC

Copiado sin cambios el 2026-12-06 desde el knowledge de hardware local de DRC
(`knowledge/kicad/fixtures/`, sin commit, sobre la base `efc5abf2de67e5f6ee301a4fa86742193300a4a6`).
El knowledge original no se modificó. Sus resultados de referencia están en
`knowledge/kicad/README.md` y `knowledge/kicad/evidencia/resultados.json` de ese árbol:

| Prueba | A | B |
|---|---|---|
| KICAD-DRC-001 (`pcb/regla`) | 1 `clearance`, código 5 | 0 hallazgos, código 0 |
| KICAD-DRC-003 (`pcb/exclusion`) | 1 `clearance` activo | 1 `clearance` excluido, código 5 |
| KICAD-ERC-001 | 1 `pin_to_pin`, código 5 | 0 hallazgos |
| KICAD-ERC-002 (`erc/sin-cable`) | 2 `pin_not_connected` y 1 `pin_not_driven` | 0 hallazgos |

Este skillset vuelve a ejecutar esos casos con su propio ejecutor (`tests/test_engine.py`).

sha256 de los archivos copiados:

```
e4e681c6a708652f49257852180309aa05df12e2de8c88aaae97592745c474f7  ./erc/A/circuito.kicad_sch
f284f39288fc0c0cc8de14ddb153e857156ae3cf21737032c34951f2f425c722  ./erc/B/circuito.kicad_sch
85def43720e1d9ba0e9d6fdb219192b8ff7e88c57723db4af546c851190f5bee  ./erc/comun/Sonda.kicad_sym
c4e66785059971a3b92142bd2f768e3fe462a5083ca7f788c55e8ce0df9eda40  ./erc/comun/circuito.kicad_pro
ebb0a66b2b60e861683ae666d189f535a53f6a90acf217c80dbb1e620c23191c  ./erc/comun/sym-lib-table
e49298d8f5f56e996b8067a196d5c4c1ecd1589defc1b281b48e08d387b8279b  ./erc/sin-cable/circuito.kicad_sch
13e9c6e03f5457c4ee498fc28e1c6aa7215c3007d9df2778fecf151fdec1d970  ./pcb/A/placa.kicad_pcb
f52f2ca45e65969a4f3dc89ee9761d4b52b654c4a5238cd4133340b9bb360fe4  ./pcb/B/placa.kicad_pcb
5f31d23ae21dad56a70cd77f539198fd77c4588201ac45e0cfd1379f191b2951  ./pcb/clase/placa.kicad_pro
3aa1701170365ff499ecf6f3c194be06f28e01c55ac43adee1f297d5b6748dc1  ./pcb/exclusion/placa.kicad_dru
1315ea95b01f0450d78897dfc08b4e0e4e922d0795207031b18db198fb2b34ce  ./pcb/regla/placa.kicad_dru
```

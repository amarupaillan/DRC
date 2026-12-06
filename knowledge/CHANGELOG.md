# Checkpoints

## 2026-12-05 · tanda 1, apertura

- Base remota y configuración T3 verificadas. Cuatro solicitudes de delegación T3 aceptadas, con enlaces en [cobertura](COVERAGE.md). Líneas 5–8 en cola.
- PCB-PROFILE-001 ejecutado con KiCad 10.0.8. A y B devolvieron 5 con el perfil predeterminado. Solo B devolvió 0 al incluir exclusivamente errores. El control ilegible devolvió 3 y carece de informe. [Evidencia](tests/evidence/PCB-PROFILE-001.json).

## Tanda 1 · primera revisión de la integradora

- Repetición byte a byte del perfil DRC y contraste con los reportes en la base Git. En PCB-GAP-001 se observaron errores a 0,199 mm y cero errores a 0,200 y 0,201 mm en el perfil seleccionado.
- MEC-01 a MEC-03 y PI-AB se reprodujeron. El error de signo del voladizo y la sustitución temporal del condensador B por el de A activaron el rechazo previsto. Cinco protocolos de integridad quedaron documentados. [Revisión y resultados](tests/evidence/revision.json).
- T3 confirmó el cierre de mecánica e integridad. Se activaron metrología y materiales en las dos plazas liberadas.

## Tanda 2 · revisión de KiCad y apertura de los ocho carriles

- La integradora repitió las 13 invocaciones de los cinco casos de KiCad y cotejó los resultados con los marcadores, objetos, filtros y códigos esperados. Con dos pads separados 0,50 mm, el mínimo sintético de 0,80 mm produce `clearance`. Excluir la regla conserva un marcador excluido cuando el informe lo solicita.
- Se activaron los dos subhilos pendientes, proveedores y lógica digital. El máximo simultáneo fue cuatro.
- PCB-DFX-001 trasladó el ancho publicado de un proceso concreto al mínimo de placa de KiCad. La misma pista pasó con 0,1000 mm configurados y falló al exigir 0,1524 mm. La corrección a 0,1524 mm eliminó ese error. [Evidencia](tests/evidence/PCB-DFX-001.json) · [Servicio de dos capas](https://docs.oshpark.com/services/two-layer/).

## Tanda 2 · cierre y aceptación local

- La revisión reprodujo los casos de juego diametral y decisión con guarda, expansión térmica nominal y con eje incorrecto, y el modelo digital de referencia. El control del encaje pasó de 20 µm de juego mínimo a 5 µm de interferencia.
- Se verificaron los datos publicados por los dos proveedores y las condiciones faltantes para el panel y la PCB. Los dos protocolos de cotización y CAD conservaron estado documentado.
- El subhilo digital entregó RTL implementado. A continuación la integradora verificó el SHA-256 de una distribución temporal de Icarus Verilog 13.0 y ejecutó el testbench real. El caso nominal aceptó 13 flancos y el negativo se detuvo en el flanco 3 con código 1. DIG-RTL-001 pasó a ejecutado. [Registro RTL](digital/evidencia/rtl-13.json).
- Catálogo aceptado tras la segunda revisión de unidades, fuentes, modelos, evidencias y comparaciones. Resultado final: 18 ejecutados, 0 implementados pendientes de ejecución y 10 documentados. Ocho subhilos T3 completados, máximo cuatro activos. [Cobertura al cierre](COVERAGE.md) · [Segunda revisión](tests/evidence/revision.json).

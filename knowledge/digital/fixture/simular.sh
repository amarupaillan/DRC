#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
compilador=${IVERILOG:-iverilog}
motor=${VVP:-vvp}
for herramienta in "$compilador" "$motor"; do
    if ! command -v "$herramienta" >/dev/null 2>&1; then
        echo "SIMULACION_PENDIENTE: falta $herramienta" >&2
        exit 2
    fi
done

trabajo=$(mktemp -d ./.simulacion.XXXXXX)
trap 'rm -rf "$trabajo"' EXIT
export TMPDIR="$trabajo"
"$compilador" -V
"$motor" -V
"$compilador" -g2012 -Wall -s tb_contador -o "$trabajo/tb.vvp" fixture/contador.sv fixture/tb_contador.sv
"$motor" "$trabajo/tb.vvp" > "$trabajo/nominal.log"
cat "$trabajo/nominal.log"
grep -Fxq 'NOMINAL_OK ciclos=13' "$trabajo/nominal.log"
estado=0
"$motor" "$trabajo/tb.vvp" +HABILITAR_ATASCADA > "$trabajo/negativo.log" 2>&1 || estado=$?
cat "$trabajo/negativo.log"
if [ "$estado" -eq 0 ]; then
    echo 'El control negativo pasó inadvertido' >&2
    exit 1
fi
grep -Eq 'DISCREPANCIA ciclo=3 esperado=1 observado=2$' "$trabajo/negativo.log"
echo "CONTROL_NEGATIVO_DETECTADO codigo=$estado"

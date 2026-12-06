`timescale 1ns/1ps
module tb_contador;
    reg clk = 0;
    reg rst, orden;
    wire [1:0] cuenta;
    bit atascada;
    wire habilitar = atascada ? 1'b1 : orden;
    contador dut (.clk(clk), .rst(rst), .habilitar(habilitar), .cuenta(cuenta));

    integer fd, leidos, r, h, esperado, anterior;
    integer ciclo = 0;
    initial begin
        atascada = $test$plusargs("HABILITAR_ATASCADA");
        fd = $fopen("fixture/vectores.txt", "r");
        if (!fd) $fatal(1, "VECTORES_INACCESIBLES");
        leidos = $fscanf(fd, "%d %d %d", r, h, esperado);
        while (leidos == 3) begin
            ciclo = ciclo + 1;
            if ((r != 0 && r != 1) || (h != 0 && h != 1) ||
                esperado < 0 || esperado > 3)
                $fatal(1, "VECTOR_INVALIDO ciclo=%0d", ciclo);
            rst = r[0];
            orden = h[0];
            #4;
            if (ciclo > 1 && cuenta !== anterior[1:0])
                $fatal(1, "CAMBIO_SIN_FLANCO ciclo=%0d", ciclo);
            #1 clk = 1;
            #1;
            if (cuenta !== esperado[1:0])
                $fatal(1, "DISCREPANCIA ciclo=%0d esperado=%0d observado=%0d",
                       ciclo, esperado, cuenta);
            anterior = esperado;
            #4 clk = 0;
            leidos = $fscanf(fd, "%d %d %d", r, h, esperado);
        end
        if (!$feof(fd) || leidos > 0 || ciclo != 13)
            $fatal(1, "FIXTURE_INCOMPLETA ciclos=%0d", ciclo);
        $fclose(fd);
        $display("NOMINAL_OK ciclos=%0d", ciclo);
        $finish;
    end
endmodule

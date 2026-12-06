`timescale 1ns/1ps
module contador (
    input  wire       clk,
    input  wire       rst,
    input  wire       habilitar,
    output reg  [1:0] cuenta
);
    always @(posedge clk) begin
        if (rst)
            cuenta <= 2'd0;
        else if (habilitar && cuenta != 2'd3)
            cuenta <= cuenta + 2'd1;
    end
endmodule

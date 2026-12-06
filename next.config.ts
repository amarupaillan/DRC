import type { NextConfig } from "next";
import { CABECERAS_MARCO } from "./src/marco/cabeceras";

const nextConfig: NextConfig = {
  // Las rutas leen archivos del repo con process.cwd(): en Vercel hay que incluirlos en la función.
  outputFileTracingIncludes: {
    "/**": ["./pcbqa/examples/**", "./pcbqa/references/raspberry-pi/**/*.kicad_pcb", "./knowledge/**"],
  },
  async headers() {
    return [{ source: "/:path*", headers: [...CABECERAS_MARCO] }];
  },
};

export default nextConfig;

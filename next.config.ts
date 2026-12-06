import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Las rutas leen archivos del repo con process.cwd(): en Vercel hay que incluirlos en la función.
  outputFileTracingIncludes: {
    "/**": ["./pcbqa/examples/**", "./pcbqa/references/raspberry-pi/**/*.kicad_pcb", "./knowledge/**"],
  },
};

export default nextConfig;

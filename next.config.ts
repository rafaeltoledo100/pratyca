import type { NextConfig } from "next";

// Todas as telas dependem do usuário logado e da clínica dele, então são dinâmicas.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

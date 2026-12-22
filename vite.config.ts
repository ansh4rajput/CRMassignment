import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },

  optimizeDeps: {
    exclude: [
      "@napi-rs/canvas",
      "pdfjs-dist",
      "pdfjs-dist/legacy/build/pdf.mjs",
    ],
  },

  ssr: {
    external: ["@napi-rs/canvas", "pdfjs-dist"],
  },

  plugins: [
    tailwindcss(),

    tanstackStart({
      server: {
        entry: "./src/server.ts",
      },
    }),

    nitro({
      preset: "vercel",
      traceDeps: ["pdfjs-dist*"],
    }),

    viteReact(),
  ],
});
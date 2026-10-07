// Redeploy marker: TanStack Start security patch verified.
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },

  plugins: [
    tailwindcss(),

    tanstackStart({
      server: {
        entry: "./src/server.ts",
      },
    }),

    // Keep Nitro after TanStack Start and before the React plugin.
    nitro({
      preset: "vercel",
    }),

    viteReact(),
  ],
});

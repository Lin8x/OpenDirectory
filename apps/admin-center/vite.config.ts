import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import pkg from "./package.json" with { type: "json" };

// Tauri expects a fixed port in dev and static files in dist/.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The web console has no Tauri getVersion(), so bake the version in.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  clearScreen: false,
  // fs.allow: the shared window-size breakpoints (../window-shapes.json) and section colors (design/icons/sections.json).
  server: { port: 1420, strictPort: true, fs: { allow: [".", "../window-shapes.json", "../../design/icons/sections.json"] } },
  build: { target: "es2022", outDir: "dist", chunkSizeWarningLimit: 1500 },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync } from "node:fs";
export default defineConfig({
  plugins: [
    {
      name: "normalize-legacy-engine-line-endings",
      enforce: "pre",
      load(id) {
        if (!id.endsWith("/prototype/legacy-engine.html?raw")) return;
        // Windows editors may write CRLF even when Git normalizes to LF.
        // Normalize before raw-module generation, not at browser runtime, so
        // the committed single-file artifact is byte-identical on Linux CI.
        const html = readFileSync(id.slice(0, -4), "utf8").replace(/\r\n?/g, "\n");
        return `export default ${JSON.stringify(html)};`;
      },
    },
    react(), tailwindcss(), viteSingleFile()
  ],
  build: { assetsInlineLimit: 20000000, chunkSizeWarningLimit: 20000 },
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8770" } },
});

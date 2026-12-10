import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const root = resolve(import.meta.dirname, "src/frontend");

export default defineConfig({
  root,
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(root, "index.html"),
        login: resolve(root, "login.html"),
        dre: resolve(root, "dre.html"),
        metas: resolve(root, "metas.html"),
      },
    },
  },
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:3000" },
  },
  test: {
    root: import.meta.dirname,
    include: ["tests/**/*.test.ts"],
  },
});

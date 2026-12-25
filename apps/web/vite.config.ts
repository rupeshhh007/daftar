import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@daftar/contracts": path.resolve(__dirname, "../../packages/contracts/src/schema.ts"),
      "@daftar/office-scene/adapter": path.resolve(__dirname, "../../packages/office-scene/src/adapter/OfficeEventAdapter.ts"),
      "@daftar/office-scene": path.resolve(__dirname, "../../packages/office-scene/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    host: "localhost",
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
  },
});

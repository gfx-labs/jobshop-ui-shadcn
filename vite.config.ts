import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Relative asset paths so Jobshop Desk can mount one static build at any
  // base path prefix using <base href="...">.
  base: "./",
  build: {
    emptyOutDir: true,
    // Keep assets external so Desk's CSP (script-src 'self') never blocks them.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  server: {
    // Desk checks Origin against Host for writes, so keep changeOrigin: false.
    proxy: {
      "/api": {
        target: process.env.JOBSHOP_DESK_TARGET || "http://127.0.0.1:7480",
        changeOrigin: false,
      },
      "/jobshop.desk.v1.DeskService": {
        target: process.env.JOBSHOP_DESK_TARGET || "http://127.0.0.1:7480",
        changeOrigin: false,
      },
    },
  },
});

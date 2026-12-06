import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const BUILD_ID = String(process.env.VERCEL_GIT_COMMIT_SHA || Date.now()).slice(0, 12);

function emitVersionJsonPlugin() {
  return {
    name: "emit-version-json",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({ buildId: BUILD_ID, builtAt: new Date().toISOString() }),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), emitVersionJsonPlugin()],
  define: {
    __APP_BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  publicDir: "public",
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:3000",
    },
  },
});

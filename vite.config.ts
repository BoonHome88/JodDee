import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        // Split heavy libraries so app updates don't re-download them.
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@supabase")) return "supabase";
          if (/recharts|d3-|victory-vendor|react-smooth|lodash|decimal\.js/.test(id)) return "charts";
          return "vendor";
        },
      },
    },
  },
});

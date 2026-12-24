import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          database: ["dexie", "dexie-react-hooks", "zod"],
          animation: ["motion/react"],
          react: ["react", "react-dom", "react-router-dom"],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["180.png", "valley.svg"],
      manifest: {
        name: "Personal Tracker",
        short_name: "Tracker",
        display: "standalone",
        start_url: "/",
        background_color: "#f7f8f4",
        theme_color: "#244e40",
        icons: [192, 512].map((n) => ({
          src: "/" + n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
          purpose: "any maskable",
        })),
      },
    }),
  ],
});

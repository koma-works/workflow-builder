import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const webApp = fileURLToPath(new URL("..", import.meta.url));

// The window uses the web app's own components, theme and React
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": webApp.replace(/\/$/, "") } },
  server: {
    port: 1430,
    strictPort: true,
    fs: { allow: [webApp] },
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: { target: "safari16" },
});

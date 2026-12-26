import { defineConfig } from "vite"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
export default defineConfig({
  resolve: { preserveSymlinks: true },
  plugins: [react(), tailwindcss()],
  build: { license: { fileName: "THIRD-PARTY.md" }, target: "es2022", chunkSizeWarningLimit: 1800 },
  server: { host: "127.0.0.1" },
})

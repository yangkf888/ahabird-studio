import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const directorDeskRoot = fileURLToPath(new URL(".", import.meta.url));
const directorDeskOutput = fileURLToPath(new URL("../public/director-desk", import.meta.url));

export default defineConfig({
  root: directorDeskRoot,
  base: "/director-desk/",
  assetsInclude: ["**/*.fbx", "**/*.obj"],
  plugins: [react()],
  publicDir: "public",
  build: {
    outDir: directorDeskOutput,
    license: { fileName: "THIRD-PARTY.md" },
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        // These assets also pass the Product bundle's private model identity guard.
        hashCharacters: "hex",
        manualChunks(id) {
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/scheduler/")
          ) {
            return "react-vendor";
          }

          if (id.includes("node_modules/three/build/")) {
            return "three-core-vendor";
          }

          if (
            id.includes("node_modules/three/examples/") ||
            id.includes("node_modules/three-stdlib/") ||
            id.includes("node_modules/camera-controls/")
          ) {
            return "three-extras-vendor";
          }

          if (
            id.includes("node_modules/@react-three/") ||
            id.includes("node_modules/react-reconciler/") ||
            id.includes("node_modules/suspend-react/") ||
            id.includes("node_modules/its-fine/")
          ) {
            return "react-three-vendor";
          }
        }
      }
    },
  },
});

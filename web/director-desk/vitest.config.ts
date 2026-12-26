import { defineConfig, mergeConfig } from "vitest/config";
import directorConfig from "./vite.config";

export default mergeConfig(directorConfig, defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));

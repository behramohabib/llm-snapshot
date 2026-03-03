import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: {
      background: "src/background/index.ts",
      content: "src/content/index.ts"
    },
    format: ["iife"],
    platform: "browser",
    outDir: "dist",
    outExtension() {
      return { js: ".js" };
    },
    sourcemap: true,
    clean: true,
    splitting: false
  },
  {
    entry: {
      popup: "src/ui/popup.ts"
    },
    format: ["iife"],
    platform: "browser",
    outDir: "dist",
    outExtension() {
      return { js: ".js" };
    },
    sourcemap: true,
    clean: false,
    splitting: false
  }
]);

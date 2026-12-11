import { defineConfig } from "vite";

// The Zama relayer SDK uses WASM workers; cross-origin isolation headers
// let it use multi-threaded TFHE in the browser.
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  server: { port: 5173, headers: isolationHeaders },
  preview: { port: 4173, headers: isolationHeaders },
  optimizeDeps: { exclude: ["@zama-fhe/relayer-sdk"] },
});

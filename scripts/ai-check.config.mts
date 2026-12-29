import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Gerçek Gemini anahtarıyla çalışan deneme: npm run test:ai
// Normal testlere (npm test) dahil değildir; kota kullanır.
const root = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => {
  const { GEMINI_API_KEY = "", GEMINI_MODEL = "" } = loadEnv(mode, root, "GEMINI_");
  return {
    root,
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("../src", import.meta.url)),
        "server-only": fileURLToPath(new URL("./server-only-stub.ts", import.meta.url)),
      },
    },
    test: {
      environment: "node",
      include: ["scripts/ai-check.ts"],
      testTimeout: 180_000,
      env: { GEMINI_API_KEY, GEMINI_MODEL },
    },
  };
});

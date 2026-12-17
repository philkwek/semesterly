import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import path from "node:path";

// Live AI evaluation config: never part of `npm test` / CI. Only SOCLAAS_*
// variables are forwarded to tests so the key stays server-side.
export default defineConfig(() => {
  const loaded = loadEnv("development", process.cwd(), "");
  const testEnv: Record<string, string> = { TZ: "Asia/Singapore" };
  for (const [key, value] of Object.entries(loaded)) {
    if (key.startsWith("SOCLAAS_")) testEnv[key] = value;
  }

  return {
    resolve: { alias: { "@": path.resolve(__dirname, "src") } },
    test: {
      environment: "node",
      include: ["src/ai-eval/**/*.eval.ts"],
      testTimeout: 180_000,
      env: testEnv,
    },
  };
});

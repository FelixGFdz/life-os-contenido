import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["pruebas/**/*.test.ts"], setupFiles: ["pruebas/preparar.ts"], testTimeout: 20000 } });

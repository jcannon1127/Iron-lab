import { defineConfig } from "vitest/config";
import path from "path";

const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  root: templateRoot,
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "client", "src"),
      "@shared": path.resolve(templateRoot, "shared"),
      "@assets": path.resolve(templateRoot, "attached_assets"),
    },
  },
  test: {
    environment: "node",
    // Safe placeholders so the suite runs on any machine or CI without real
    // secrets. Real values (when set in the shell) take precedence.
    env: {
      JWT_SECRET: process.env.JWT_SECRET ?? "test-only-jwt-secret-not-used-in-production",
      APPLE_BUNDLE_ID: process.env.APPLE_BUNDLE_ID ?? "com.yogademocracy.ironlab",
      VITE_GOOGLE_CLIENT_ID:
        process.env.VITE_GOOGLE_CLIENT_ID ?? "test-client.apps.googleusercontent.com",
    },
    include: ["server/**/*.test.ts", "server/**/*.spec.ts"],
  },
});

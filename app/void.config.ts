import { defineConfig } from "void/config";
export default defineConfig({
  worker: { compatibility_date: "2026-12-01" },
  cloudflare: { name: "seminar-live", workers_dev: true },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: process.env.PORT_PREVIEW_SITE === "1" ? "/" : "/unhyu-manager/",
  plugins: [react()],
  worker: { format: 'es' },
});

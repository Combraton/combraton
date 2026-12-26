import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

/** The examples page. It is only for us: the app is built from `apps/web` and never sees it. */
export default defineConfig({
  root: import.meta.dirname,
  // The same compiler as in the app, so that a screen behaves here as it does there.
  plugins: [tailwindcss(), react({ compiler: true })],
  server: { host: "127.0.0.1", port: 5180, fs: { allow: ["../../.."] } },
});

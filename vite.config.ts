import { defineConfig } from "vite";
export default defineConfig({
  base: "/casino/",
  build: { rollupOptions: { input: { main: "index.html", legal: "legal.html" } } },
});

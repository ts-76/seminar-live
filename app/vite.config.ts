import { defineConfig } from "vite";
import { voidPlugin } from "void";

export default defineConfig({
  plugins: [voidPlugin()],
  environments: {
    client: {
      build: { rolldownOptions: { input: ["index.html", "admin.html"] } },
    },
  },
});

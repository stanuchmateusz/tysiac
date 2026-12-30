import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
    plugins: [solid(), tailwindcss()],
    build: {
        target: "es2022",
        // Cards stay separate files: inlined, they would make the code of the table bigger.
        assetsInlineLimit: (file) => (file.endsWith(".svg") ? false : undefined),
    },
});

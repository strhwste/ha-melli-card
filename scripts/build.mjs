import { build } from "esbuild";

const minify = process.argv.includes("--minify");

await build({
  entryPoints: ["src/melli-card.ts"],
  outfile: "dist/melli-card.js",
  bundle: true,
  format: "esm",
  target: ["es2021"],
  minify,
  sourcemap: false,
  legalComments: "none",
  logLevel: "info",
});

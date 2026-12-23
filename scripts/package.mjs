// Builds the npm package into dist/: npm run package. It takes player.wasm from public/, so build that first.
//
// ygg-animation's controller, element and React component are used as they are. Their imports of its
// player lead to the one in lib/, and those of its .ygga parser to one that is loaded when it is needed.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";
import { rollup } from "rollup";
import { dts } from "rollup-plugin-dts";
import { licenses } from "./licenses.mjs";

const HERE = join(import.meta.dirname, "..");
const OUT = join(HERE, "dist");
const ORIGINAL = resolve(HERE, "../ygg-animation/src");
const OURS = new Map([
  [join(ORIGINAL, "player/player"), join(HERE, "lib/player.ts")],
  [join(ORIGINAL, "ygga/index"), join(HERE, "lib/ygga.ts")],
]);
const EXTERNAL = ["flatbuffers", "react", "react-dom", "react/jsx-runtime"];
const entries = { index: "lib/index.ts", react: "lib/react.ts", element: "lib/element.ts" };

/** The file that an import leads to, if this has a say in it. */
function lead(path, from) {
  if (!path.startsWith(".")) return null;
  const whole = resolve(dirname(from), path).replace(/\.js$/, "");
  if (!from.startsWith(join(HERE, "lib")) && OURS.has(whole)) return OURS.get(whole);
  if (whole === join(ORIGINAL, "schema/ygg-animation") && /src\/(controller|element)\.ts$/.test(from)) return join(HERE, "lib/file.ts");
  if (!whole.startsWith(ORIGINAL) && !whole.startsWith(join(HERE, "lib"))) return null;
  return [".ts", ".tsx"].map((it) => whole + it).find((it) => statSync(it, { throwIfNoEntry: false })) ?? null;
}

mkdirSync(OUT, { recursive: true });
for (const it of readdirSync(OUT)) if (/\.(js|map|ts|wasm)$/.test(it)) unlinkSync(join(OUT, it));

await esbuild.build({
  absWorkingDir: HERE, entryPoints: { ...entries, low: "lib/low.ts" }, outdir: OUT, entryNames: "[name]", chunkNames: "chunk-[hash]",
  bundle: true, splitting: true, format: "esm", target: "es2022", minify: true, sourcemap: true, sourcesContent: false,
  jsx: "automatic", external: EXTERNAL, logLevel: "warning",
  plugins: [{
    name: "lead",
    setup(build) {
      build.onResolve({ filter: /^\./ }, ({ path, importer, kind }) => {
        const found = kind === "entry-point" ? null : lead(path, importer);
        if (!found) return null;
        // The element defines itself, and ygg-animation's package.json doesn't say so of its source.
        return { path: found, sideEffects: /\/element\.ts$/.test(found) || found.endsWith("/player/player.ts") || undefined };
      });
    },
  }],
});

const types = await rollup({
  input: Object.fromEntries(Object.entries(entries).map(([name, path]) => [name, join(HERE, path)])),
  external: EXTERNAL,
  plugins: [{ name: "lead", resolveId: (path, from) => (from ? lead(path, from) : null) }, dts({ tsconfig: join(HERE, "tsconfig.lib.json") })],
  onwarn: (it) => it.code !== "EMPTY_BUNDLE" && console.warn(it.message),
});
await types.write({ dir: OUT, format: "es", entryFileNames: "[name].d.ts", chunkFileNames: "types-[hash].d.ts" });

copyFileSync(join(HERE, "public/player.wasm"), join(OUT, "player.wasm"));
writeFileSync(join(OUT, "THIRD_PARTY.md"), licenses());
for (const it of readdirSync(OUT).filter((it) => /\.(js|wasm)$/.test(it)).sort()) {
  const data = readFileSync(join(OUT, it));
  console.log(`${it.padEnd(22)} ${(data.length / 1000).toFixed(0).padStart(6)} kB, gzipped ${(gzipSync(data).length / 1000).toFixed(0)} kB`);
}

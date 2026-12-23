// The package as npm would send it: packed, unpacked into an app of its own, and built, served and
// type-checked there. The app has the element and the React component, each with a slot.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { build, createServer, preview } from "vite";

const HERE = join(import.meta.dirname, "..");
const ROOT = join(HERE, "build/packed");
const APP = join(ROOT, "app");
const puppeteer = createRequire(join(HERE, "../ygg-animation/package.json"))("puppeteer-core");
const put = (name, text) => writeFileSync(join(APP, name), text);
const run = (command, ...args) => execFileSync(command, args, { cwd: ROOT, encoding: "utf8" });

const slotted = {
  width: 200, height: 100, outPoint: 60,
  layers: [{ type: "precomp", name: "deck", refId: "deck", position: [20, 10] }, { type: "solid", width: 200, height: 100, color: "#101820" }],
  precomps: [{ id: "deck", layers: [{ type: "slot", name: "card", width: 40, height: 30, position: [30, 20] }] }],
};

let browser, files;
before(async () => {
  rmSync(ROOT, { recursive: true, force: true });
  const own = join(APP, "node_modules/ygg-animation-rattle");
  mkdirSync(own, { recursive: true });
  mkdirSync(join(APP, "public"));
  const [packed] = JSON.parse(run("npm", "pack", HERE, "--json", "--ignore-scripts"));
  files = packed.files.map((it) => it.path);
  run("tar", "-xzf", join(ROOT, packed.filename), "-C", own, "--strip-components=1");
  copyFileSync(join(HERE, "../ygg-animation/samples/showcase/loader.yggab"), join(APP, "public/a.yggab"));
  put("public/s.ygga", JSON.stringify(slotted));
  put("index.html", `<!doctype html><link rel="icon" href="data:,"><div id="app" style="width:300px"></div><div id="react" style="width:300px"></div><script type="module" src="./main.tsx"></script>`);
  put("main.tsx", `
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import 'ygg-animation-rattle/element';
import type { YggAnimationElement } from 'ygg-animation-rattle/element';
import { YggAnimation } from 'ygg-animation-rattle/react';
import { createPlayer, isSupported, type YggPlayer } from 'ygg-animation-rattle';

const log: string[] = [];
Object.assign(window, { log });
function Card() {
  const [n, setN] = useState(0);
  return <button id="card" data-n={n} onClick={() => setN(n + 1)} style={{ width: '100%', height: '100%', padding: 0 }}>{n}</button>;
}
const element: YggAnimationElement = document.createElement('ygg-animation');
element.addEventListener('ready', () => log.push('element'));
element.addEventListener('error', (e: Event) => log.push(String((e as CustomEvent).detail)));
Object.assign(element, { src: '/a.yggab', autoplay: true, loop: true });
document.getElementById('app')!.append(element);
createRoot(document.getElementById('react')!).render(
  <YggAnimation src="/s.ygga" autoplay loop slots={{ card: <Card /> }} onReady={() => log.push('react')} onError={(e) => log.push(String(e))} />,
);
async function plain() {
  if (!(await isSupported())) return;
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const bytes = new Uint8Array(await (await fetch('/a.yggab')).arrayBuffer());
  const player: YggPlayer = await createPlayer(canvas, bytes, { fit: 'cover', segment: [0, 10], onGpuError: (e) => log.push(e.message) });
  await player.ready;
  log.push('plain');
}
void plain();
`);
  put("tsconfig.json", JSON.stringify({
    compilerOptions: { strict: true, module: "ESNext", moduleResolution: "bundler", target: "ES2022", lib: ["ES2022", "DOM", "DOM.Iterable"], jsx: "react-jsx", noEmit: true, types: [] }, include: ["main.tsx"],
  }));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium", headless: true,
    args: ["--no-sandbox", "--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-angle=vulkan"],
  });
});
after(() => browser?.close());

test("has what it should, and nothing else", () => {
  const known = [/^dist\/(index|react|element)\.(js|js\.map|d\.ts)$/, /^dist\/chunk-\w+\.js(\.map)?$/, /^dist\/types-[\w-]+\.d\.ts$/, /^dist\/[\w-]+-bytes-\w+\.js(\.map)?$/, /^dist\/(player\.wasm|THIRD_PARTY\.md)$/, /^(package\.json|README\.md|LICENSE)$/];
  assert.deepEqual(files.filter((it) => !known.some((one) => one.test(it))), []);
  for (const it of ["dist/index.js", "dist/index.d.ts", "dist/react.d.ts", "dist/element.d.ts", "dist/player.wasm", "dist/THIRD_PARTY.md", "LICENSE"]) assert.ok(files.includes(it), it);
  for (const it of files.filter((it) => it.endsWith(".d.ts") || it.endsWith(".js"))) {
    assert.doesNotMatch(readFileSync(join(HERE, it), "utf8"), /from\s*["'][^"']*\.\.\//, `${it} leads out of the package`);
  }
});

test("its types are right in an app", () => {
  run(join(HERE, "node_modules/.bin/tsc"), "-p", APP);
});

/** Opens the app and tries it. */
async function tryOut(url) {
  const page = await browser.newPage();
  const problems = [];
  page.on("pageerror", (it) => problems.push(it.message));
  page.on("console", (it) => ["error", "warn"].includes(it.type()) && problems.push(it.text()));
  await page.goto(url);
  await page.waitForFunction(() => window.log?.length >= 3, { timeout: 20_000 }).catch(() => {});
  assert.deepEqual([(await page.evaluate(() => window.log)).sort(), problems], [["element", "plain", "react"], []]);
  await page.click("#card");
  const seen = await page.evaluate(() => {
    const player = document.querySelector("ygg-animation").player;
    player.pause();
    player.seek(player.outPoint / 2);
    const context = new OffscreenCanvas(50, 50).getContext("2d");
    context.drawImage(player.canvas, 0, 0, 50, 50);
    return { clicks: document.getElementById("card").dataset.n, colors: new Set(new Uint32Array(context.getImageData(0, 0, 50, 50).data.buffer)).size };
  });
  await page.close();
  assert.equal(seen.clicks, "1");
  assert.ok(seen.colors > 5, `${seen.colors} colors`);
}

const config = { root: APP, configFile: false, logLevel: "error" };
test("works in an app that Vite built", async () => {
  await build({ ...config, build: { outDir: "out" } });
  const server = await preview({ ...config, build: { outDir: "out" }, preview: { port: 0 } });
  try {
    await tryOut(server.resolvedUrls.local[0]);
  } finally {
    await new Promise((done) => server.httpServer.close(done));
  }
});

test("works in Vite's dev server, with the setting that the README gives", async () => {
  const server = await createServer({ ...config, server: { port: 0 }, optimizeDeps: { exclude: ["ygg-animation-rattle"] } });
  try {
    await server.listen();
    await tryOut(server.resolvedUrls.local[0]);
  } finally {
    await server.close();
  }
});

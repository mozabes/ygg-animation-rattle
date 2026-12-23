// Headless Chromium with WebGPU, on a page that can load this repo's files and its neighbours'.
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";

const PROJECTS = resolve(import.meta.dirname, "../..");
const puppeteer = createRequire(join(PROJECTS, "ygg-animation/package.json"))("puppeteer-core");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".png": "image/png" };

/** `folders` adds more places to load files from, each under its own name. */
export async function openPage(folders = {}) {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname).slice(1);
    if (path === "blank") return response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><script type=\"importmap\">{\"imports\":{\"flatbuffers\":\"/ygg-animation/node_modules/flatbuffers/mjs/flatbuffers.js\"}}</script><body></body>");
    const [head, ...rest] = path.split("/");
    const base = folders[head] ?? PROJECTS;
    const file = resolve(base, folders[head] ? rest.join("/") : path);
    if (!file.startsWith(base) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-angle=vulkan"],
    protocolTimeout: 600_000,
  });
  const page = await browser.newPage();
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (it) => ["error", "warning", "warn"].includes(it.type()) && problems.push(it.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/blank`);
  return { page, problems, async close() { await browser.close(); server.close(); } };
}

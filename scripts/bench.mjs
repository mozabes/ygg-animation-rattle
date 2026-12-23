// Times this player, the Rust runtime's browser build and the TypeScript player on the same files,
// in one browser. A frame ends when the GPU has finished it.
//   npm run bench -- FOLDER [--frames=12] [--only=rattle]
// The Rust build comes from ygg-animation-rs/scripts/build-web.sh, and heavy scenes from
// `npx tsx bench/generate-heavy.ts FOLDER` in ygg-animation.
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { openPage } from "./browser.mjs";

const args = process.argv.slice(2);
const option = (name, initial) => args.find((it) => it.startsWith(`--${name}=`))?.split("=")[1] ?? initial;
const folder = resolve(args.find((it) => !it.startsWith("--")) ?? "build/heavy/720");
const frames = Number(option("frames", 12));
const passes = Number(option("passes", 4));
const players = option("only", "rattle,rust,typescript").split(",");

const { page, problems, close } = await openPage({ files: folder });
await page.evaluate(async () => {
  const pick = () => document.body.replaceChildren(document.createElement("canvas")) ?? document.body.firstChild;
  // Reading the measured canvas itself would move it to Chromium's CPU canvas.
  const sink = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  window.open = {
    async rattle(bytes) {
      const { createPlayer, loadModule } = await import("/ygg-animation-rattle/web/player.js");
      const canvas = pick();
      const player = await createPlayer(canvas, bytes, loadModule("/ygg-animation-rattle/public/player.wasm"));
      [canvas.width, canvas.height] = [player.width, player.height];
      return { ...player, flush: player.finished };
    },
    async rust(bytes) {
      const module = await import("/ygg-animation-rs/web/pkg/ygg_web.js");
      await (window.ready ??= module.default());
      const canvas = pick();
      const player = await module.YggPlayer.create(canvas, bytes);
      [canvas.width, canvas.height] = [player.width, player.height];
      const { inPoint, outPoint } = player;
      return { inPoint, outPoint, draw: (frame) => player.render(frame), flush: () => player.finished(), close: () => player.free() };
    },
    async typescript(bytes) {
      const { createPlayer, deserialize } = await import("/ygg-animation/dist/index.js");
      const file = deserialize(bytes);
      const canvas = pick();
      [canvas.style.width, canvas.style.height] = [`${file.width}px`, `${file.height}px`];
      const player = createPlayer(canvas, bytes, { dpr: 1, loop: false });
      await player.ready;
      return {
        inPoint: file.inPoint, outPoint: file.outPoint, draw: (frame) => player.seek(frame), close: () => player.destroy(),
        flush() {
          sink.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
          sink.getImageData(0, 0, 1, 1);
        },
      };
    },
  };
  window.time = async (which, url, count, passes) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const player = await window.open[which](bytes);
    const at = (i) => player.inPoint + ((player.outPoint - player.inPoint - 1) * i) / (count - 1);
    const middle = (all) => all.sort((a, b) => a - b)[all.length >> 1];
    const whole = [], script = [], evaluate = [], plan = [];
    for (let pass = 0; pass < passes; pass++) {
      const start = performance.now();
      let ours = 0;
      for (let i = 0; i < count; i++) {
        const before = performance.now();
        player.draw(at(i));
        ours += performance.now() - before;
        await player.flush();
      }
      if (pass) whole.push((performance.now() - start) / count), script.push(ours / count);
      if (player.evaluate) {
        const from = performance.now();
        for (let i = 0; i < count; i++) player.evaluate(at(i));
        const between = performance.now();
        for (let i = 0; i < count; i++) player.plan(at(i));
        evaluate.push((between - from) / count);
        plan.push((performance.now() - between) / count);
      }
    }
    player.close();
    return { whole: middle(whole), script: middle(script), evaluate: evaluate.length ? middle(evaluate) : undefined, plan: evaluate.length ? middle(plan) - middle(evaluate) : undefined };
  };
});

console.log("ms a frame: until the GPU is done (and how much of it is the player's own code)");
console.log("file".padEnd(16) + players.map((it) => it.padStart(18)).join("") + (players.includes("rattle") ? "   evaluate      plan" : ""));
for (const file of readdirSync(folder).filter((it) => it.endsWith(".yggab")).sort()) {
  const row = [];
  let evaluate = "";
  for (const which of players) {
    let it;
    try {
      it = await page.evaluate((...all) => window.time(...all), which, `/files/${file}`, frames, passes);
    } catch (error) {
      if (which !== "rust" || !error.message.includes("NeedsFeature")) throw error;
      row.push("can't play it".padStart(18));
      continue;
    }
    row.push(`${it.whole.toFixed(1)} (${it.script.toFixed(1)})`.padStart(18));
    if (it.evaluate !== undefined) evaluate = [it.evaluate, it.plan].map((part) => part.toFixed(1).padStart(10)).join("");
  }
  console.log(file.replace(".yggab", "").padEnd(16) + row.join("") + evaluate);
}
if (problems.length) console.log("problems:", [...new Set(problems)].slice(0, 5));
await close();

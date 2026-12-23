// Draws the golden frames of ygg-animation in Chromium, and compares them with the TypeScript
// player's pictures by the same rule as the Rust runtime: over grey, at most 0.3% of the pixels may
// have a channel that is more than 48 of 255 away.
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openPage } from "../scripts/browser.mjs";

const HERE = join(import.meta.dirname, "..");
const LIMIT = 0.3;
/** How far off a channel may be on average, of 255. This finds soft edges that are too wide. */
const AVERAGE = 0.7;
/** The two that differ in edges, since WebGPU has 4 samples a pixel. The Rust runtime's limits. */
const KNOWN = { "alpha-matte": 0.5, gradients: 2.5 };
const KNOWN_AVERAGE = { gradients: 1.5 };
/** What isn't drawn yet, and says so. */
const REFUSED = ["f-box-text", "f-text-path"];
const names = readdirSync(join(HERE, "../ygg-animation/golden")).filter((it) => it.endsWith("-0.png")).map((it) => it.slice(0, -6)).sort();

let its;
before(async () => {
  its = await openPage();
  await its.page.evaluate(async () => {
    const { createPlayer, loadModule } = await import("/ygg-animation-rattle/web/player.js");
    const module = loadModule("/ygg-animation-rattle/public/player.wasm");
    const pixels = (source, w, h) => {
      const context = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
      context.fillStyle = "rgb(128,128,128)";
      context.fillRect(0, 0, w, h);
      context.drawImage(source, 0, 0, w, h);
      return context.getImageData(0, 0, w, h).data;
    };
    window.compare = async (name) => {
      const canvas = document.createElement("canvas");
      const bytes = new Uint8Array(await (await fetch(`/ygg-animation/samples/${name}.yggab`)).arrayBuffer());
      const player = await createPlayer(canvas, bytes, module);
      const [w, h] = [canvas.width, canvas.height] = [player.width, player.height];
      const results = [];
      for (const [k, share] of [0.05, 0.5, 0.95].entries()) {
        const frame = +(player.inPoint + (player.outPoint - 1 - player.inPoint) * share).toFixed(2);
        player.draw(frame);
        const ours = pixels(canvas, w, h); // before the canvas is shown and emptied
        const golden = await createImageBitmap(await (await fetch(`/ygg-animation/golden/${name}-${k}.png`)).blob());
        const theirs = pixels(golden, w, h);
        let off = 0, sum = 0;
        for (let i = 0; i < ours.length; i += 4) {
          for (const c of [0, 1, 2]) sum += Math.abs(ours[i + c] - theirs[i + c]);
          if ([0, 1, 2].some((c) => Math.abs(ours[i + c] - theirs[i + c]) > 48)) off++;
        }
        results.push({ percent: (100 * off) / (w * h), average: sum / (3 * w * h), picture: canvas.toDataURL === undefined ? null : await shot(ours, w, h) });
      }
      player.close();
      return results;
    };
    async function shot(data, w, h) {
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [w, h];
      canvas.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
      return canvas.toDataURL("image/png");
    }
  });
});
after(() => its.close());

for (const name of names) {
  test(name, async () => {
    its.problems.length = 0;
    if (REFUSED.includes(name)) {
      await assert.rejects(its.page.evaluate((it) => window.compare(it), name), /needs a feature/);
      return;
    }
    const results = await its.page.evaluate((it) => window.compare(it), name);
    const limit = KNOWN[name] ?? LIMIT;
    const bad = results.flatMap((it, k) => (it.percent > limit || it.average > (KNOWN_AVERAGE[name] ?? AVERAGE) ? [`frame ${k}: ${it.percent.toFixed(3)}%, ${it.average.toFixed(2)} on average`] : []));
    if (bad.length) {
      mkdirSync(join(HERE, "build/frames"), { recursive: true });
      results.forEach((it, k) => writeFileSync(join(HERE, `build/frames/${name}-${k}.png`), Buffer.from(it.picture.split(",")[1], "base64")));
    }
    assert.deepEqual([...bad, ...its.problems.slice(0, 3)], []);
  });
}

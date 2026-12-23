// The real, showcase and motion files have no golden frames, so these are compared with what the
// TypeScript player draws at the same moment, by the golden test's rule. Expressions are baked into
// keyframes first, since this player doesn't run them.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openPage } from "../scripts/browser.mjs";

const SAMPLES = join(import.meta.dirname, "../../ygg-animation/samples");
const names = ["real", "showcase", "motion"].flatMap((folder) =>
  readdirSync(join(SAMPLES, folder)).filter((it) => it.endsWith(".yggab")).map((it) => `${folder}/${it}`));

/** Hundreds of small shapes, so more of it is edges, and WebGPU has 4 samples a pixel. */
const KNOWN = { "showcase/swarm.yggab": 0.5 };

let its;
before(async () => {
  its = await openPage();
  await its.page.evaluate(async () => {
    const { createPlayer, loadModule } = await import("/ygg-animation-rattle/web/player.js");
    const other = await import("/ygg-animation/dist/index.js");
    const module = loadModule("/ygg-animation-rattle/public/player.wasm");
    window.compare = async (name) => {
      const file = other.deserialize(new Uint8Array(await (await fetch(`/ygg-animation/samples/${name}`)).arrayBuffer()));
      // Baking fails on this one, in ygg-animation, so both draw it as it is without them.
      if (name === "real/monster.yggab") {
        for (const it of [file, ...file.precomps]) for (const layer of it.layers) layer.expressions = [];
        file.requiredFeatures = file.requiredFeatures.filter((it) => it !== 1);
      } else other.bakeExpressions(file);
      const bytes = other.packAnimation(file);
      const canvases = [0, 1].map(() => document.createElement("canvas"));
      document.body.replaceChildren(...canvases);
      const mine = await createPlayer(canvases[0], bytes, module);
      const { width: w, height: h, inPoint, outPoint } = mine;
      for (const it of canvases) [it.style.width, it.style.height] = [`${w}px`, `${h}px`];
      [canvases[0].width, canvases[0].height] = [w, h];
      const theirs = other.createPlayer(canvases[1], bytes.slice(), { dpr: 1, loop: false, autoplay: false });
      await theirs.ready;
      const pixels = (canvas) => {
        const context = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
        context.fillStyle = "rgb(128,128,128)";
        context.fillRect(0, 0, w, h);
        context.drawImage(canvas, 0, 0, w, h);
        return context.getImageData(0, 0, w, h).data;
      };
      const results = [];
      for (const share of [0.05, 0.35, 0.65, 0.95]) {
        const frame = +(inPoint + (outPoint - 1 - inPoint) * share).toFixed(2);
        mine.draw(frame);
        const a = pixels(canvases[0]);
        theirs.seek(frame);
        const b = pixels(canvases[1]);
        let off = 0, sum = 0;
        for (let i = 0; i < a.length; i += 4) {
          const far = [0, 1, 2].map((c) => Math.abs(a[i + c] - b[i + c]));
          sum += far[0] + far[1] + far[2];
          if (Math.max(...far) > 48) off++;
        }
        results.push({ frame, percent: (100 * off) / (w * h), average: sum / (3 * w * h) });
      }
      const { leftOut } = mine;
      mine.close();
      theirs.destroy();
      return { results, leftOut };
    };
  });
});
after(() => its.close());

for (const name of names) {
  test(name, async () => {
    const { results, leftOut } = await its.page.evaluate((it) => window.compare(it), name);
    const said = results.map((it) => `frame ${it.frame}: ${it.percent.toFixed(3)}%, ${it.average.toFixed(2)} on average`);
    if (leftOut.length) {
      assert.deepEqual([name, leftOut], ["real/banner.yggab", ["text"]]);
      return;
    }
    assert.ok(results.every((it) => it.percent <= (KNOWN[name] ?? 0.3) && it.average <= 0.7), said.join("; "));
  });
}

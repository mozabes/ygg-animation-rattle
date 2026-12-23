// The player keeps shapes, outlines and surfaces from one frame to the next. A frame has to look the
// same whether it was played up to or is the first one drawn, also at another size.
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openPage } from "../scripts/browser.mjs";

const HERE = join(import.meta.dirname, "..");
const SAMPLES = join(HERE, "../ygg-animation/samples");
const files = ["showcase", "real"].flatMap((folder) =>
  readdirSync(join(SAMPLES, folder)).filter((it) => it.endsWith(".yggab")).map((it) => `/ygg-animation/samples/${folder}/${it}`));
files.push(...["f-masks", "f-mask-feather", "f-filters", "f-merge-paths", "f-twist", "gradients", "trim-path"]
  .filter((it) => existsSync(join(SAMPLES, `${it}.yggab`))).map((it) => `/ygg-animation/samples/${it}.yggab`));

let its;
before(async () => {
  its = await openPage();
  await its.page.evaluate(async () => {
    const { createPlayer, loadModule } = await import("/ygg-animation-rattle/web/player.js");
    const module = loadModule("/ygg-animation-rattle/public/player.wasm");
    const pixels = (canvas) => {
      const context = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    window.compare = async (url) => {
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      const open = async () => {
        const canvas = document.createElement("canvas");
        return { canvas, player: await createPlayer(canvas, bytes, module) };
      };
      const played = await open();
      const { player, canvas } = played;
      const size = (scale) => [Math.round(player.width * scale), Math.round(player.height * scale)];
      const span = player.outPoint - 1 - player.inPoint;
      const worst = [];
      for (const [scale, from] of [[1, 0.1], [0.6, 0.45], [1.4, 0.7]]) {
        [canvas.width, canvas.height] = size(scale);
        let frame;
        for (let i = 0; i < 40; i++) player.draw((frame = player.inPoint + span * (from + i * 0.004)));
        const mine = pixels(canvas);
        const fresh = await open();
        [fresh.canvas.width, fresh.canvas.height] = size(scale);
        fresh.player.draw(frame);
        const theirs = pixels(fresh.canvas);
        fresh.player.close();
        let off = 0;
        for (let i = 0; i < mine.length; i++) if (Math.abs(mine[i] - theirs[i]) > 24) off++;
        worst.push((100 * off) / mine.length);
      }
      player.close();
      return worst;
    };
  });
});
after(() => its.close());

for (const file of files) {
  test(file.split("/").slice(3).join("/"), async () => {
    its.problems.length = 0;
    const off = await its.page.evaluate((it) => window.compare(it), file);
    // An outline that was kept from a larger size is a little finer, which moves some edge samples.
    assert.ok(off.every((it) => it < 0.2), `${off.map((it) => it.toFixed(3)).join(", ")}% differs`);
    assert.deepEqual(its.problems, []);
  });
}

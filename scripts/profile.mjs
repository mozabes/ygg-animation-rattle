// Says which functions a player's time goes to: npm run profile -- FILE... [--frames=60] [--top=25]
// `player.wasm` has no names in it, so that script builds one that does.
import { basename, dirname, resolve } from "node:path";
import { openPage } from "./browser.mjs";

const args = process.argv.slice(2);
const option = (name, initial) => Number(args.find((it) => it.startsWith(`--${name}=`))?.split("=")[1] ?? initial);
const frames = option("frames", 60), top = option("top", 25);

for (const path of args.filter((it) => !it.startsWith("--")).map((it) => resolve(it))) {
  const { page, close } = await openPage({ files: dirname(path) });
  await page.evaluate(async (url) => {
    const { createPlayer, loadModule } = await import("/ygg-animation-rattle/web/player.js");
    const canvas = document.body.appendChild(document.createElement("canvas"));
    const player = await createPlayer(canvas, new Uint8Array(await (await fetch(url)).arrayBuffer()), loadModule("/ygg-animation-rattle/build/named.wasm"));
    [canvas.width, canvas.height] = [player.width, player.height];
    window.run = async (count) => {
      for (let i = 0; i < count; i++) {
        player.draw(player.inPoint + ((player.outPoint - player.inPoint - 1) * i) / count);
        await player.finished();
      }
    };
    // Until the wasm is optimized, the times are of something else.
    await window.run(30);
  }, `/files/${basename(path)}`);
  const session = await page.createCDPSession();
  await session.send("Profiler.enable");
  await session.send("Profiler.setSamplingInterval", { interval: 200 });
  await session.send("Profiler.start");
  await page.evaluate((count) => window.run(count), frames);
  const { profile } = await session.send("Profiler.stop");
  const names = new Map(profile.nodes.map((it) => [it.id, it.callFrame.functionName || "(no name)"]));
  const spent = new Map();
  profile.samples.forEach((id, i) => {
    const name = names.get(id);
    spent.set(name, (spent.get(name) ?? 0) + profile.timeDeltas[i] / 1000 / frames);
  });
  for (const it of ["(idle)", "(program)", "(root)"]) spent.delete(it);
  const all = [...spent.values()].reduce((a, b) => a + b, 0);
  console.log(`\n${basename(path)}: ${all.toFixed(2)} ms a frame`);
  for (const [name, time] of [...spent].sort((a, b) => b[1] - a[1]).slice(0, top)) {
    console.log(`${time.toFixed(2).padStart(8)} ${((100 * time) / all).toFixed(0).padStart(3)}%  ${name.slice(0, 150)}`);
  }
  await close();
}

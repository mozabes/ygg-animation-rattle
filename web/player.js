// The page's half of a player: it fetches the wasm, unzips `.yggabz`, decodes pictures, and keeps
// the canvas's size. Everything else is Rattle.
import { gpuImports, openGpu } from "../../ygg-rattle-wasm/web/gpu.js";
import { createHost } from "../../ygg-rattle-wasm/src/host.js";

const modules = new Map();
/** Compiles the wasm once for the whole page. */
export function loadModule(url) {
  if (!modules.has(url)) modules.set(url, WebAssembly.compileStreaming(fetch(url)));
  return modules.get(url);
}

async function unzipped(bytes) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The picture, and then copies that are each half as large, down to one pixel. */
async function halves(blob) {
  const all = [await createImageBitmap(blob)];
  for (let last = all[0]; last.width >= 2 && last.height >= 2; last = all.at(-1)) {
    const canvas = new OffscreenCanvas(Math.round(last.width / 2), Math.round(last.height / 2));
    const context = canvas.getContext("2d");
    context.drawImage(last, 0, 0, canvas.width, canvas.height);
    all.push(canvas);
  }
  return all;
}

/**
 * A player for the bytes of a `.yggab` or `.yggabz` file. Each has a canvas of its own. It throws if
 * the file can't be played, or if the browser has no WebGPU.
 */
export async function createPlayer(canvas, bytes, module) {
  const gpu = await openGpu(canvas);
  if (!gpu) throw new Error("This browser has no WebGPU.");
  const host = createHost({ write: (fd, part) => (fd === 2 ? console.error : console.log)(new TextDecoder().decode(part).trimEnd()) });
  let its, problem = "";
  const env = {
    ...gpuImports(gpu, () => its.memory),
    js_problem: (at, size) => void (problem = new TextDecoder().decode(new Uint8Array(its.memory.buffer, at, size))),
  };
  its = (await WebAssembly.instantiate(await module, { rattle: host.rattle, env })).exports;
  host.attach(its.memory);

  const file = await unzipped(bytes);
  const room = its.room(file.length);
  new Uint8Array(its.memory.buffer, its.room_at(room), file.length).set(file);
  const player = its.open(room);
  if (!player) throw new Error(problem);
  its.prepare(player);
  await Promise.all(Array.from({ length: its.picture_count(player) }, async (_, i) => {
    const at = its.picture_at(player, i), size = its.picture_size(player, i);
    if (!size) return;
    try {
      for (const it of await halves(new Blob([new Uint8Array(its.memory.buffer, at, size).slice()]))) {
        its.add_picture(player, i, gpu.addTexture(it, it.width, it.height), it.width, it.height);
      }
    } catch {
      console.warn(`picture ${i} can't be decoded, so it isn't drawn`);
    }
  }));

  const [width, height, frameRate, inPoint, outPoint] = [0, 1, 2, 3, 4].map((which) => its.fact(player, which));
  return {
    width, height, frameRate, inPoint, outPoint,
    /** What the file has that this player doesn't draw yet. */
    leftOut: ["expressions", "text"].filter((_, i) => its.left_out(player) >> i & 1),
    /** Draws a frame, fitted into the canvas's pixels. */
    draw: (frame) => its.draw(player, frame),
    /** Works a frame out without drawing it, and returns how many things are in it. */
    evaluate: (frame) => its.work_out(player, frame, 0),
    /** The same, and also plans the passes that would draw it. Returns how many there are. */
    plan: (frame) => its.work_out(player, frame, 1),
    /** Resolves when the GPU has done everything so far. */
    finished: () => gpu.device.queue.onSubmittedWorkDone(),
    close() {
      its.close(player);
      gpu.device.destroy();
    },
  };
}

// The player without a clock, for this repo's tests, measurements and page. Each has a device of its own,
// as the other players it is compared with do. Apps use the package: see lib/index.ts.
import { createCore, createDriver, createPictures, deserialize, inflate, loadModule, targetOf } from "../dist/low.js";
export { loadModule };

/** A player for the bytes of a `.yggab` or `.yggabz` file. It throws if the file can't be played. */
export async function createPlayer(canvas, bytes, module) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("This browser has no WebGPU.");
  const device = await adapter.requestDevice();
  const file = await inflate(bytes);
  const core = createCore(await module, device, file);
  core.setTarget(targetOf(canvas, device));
  core.prepare();
  const pictures = createPictures(core, {}, () => {});
  const driver = core.facts.features.includes(1) ? createDriver(deserialize(file), core, true) : null;
  await pictures.load();
  const { width, height, frameRate, inPoint, outPoint } = core.facts;
  return {
    width, height, frameRate, inPoint, outPoint,
    /** Draws a frame, fitted into the canvas's pixels. */
    draw: core.draw,
    /** Works a frame out without drawing it, and returns how many things are in it. */
    evaluate: (frame) => core.workOut(frame, false),
    /** The same, and also plans the passes that would draw it. Returns how many there are. */
    plan: (frame) => core.workOut(frame, true),
    /** Resolves when the GPU has done everything so far. */
    finished: () => device.queue.onSubmittedWorkDone(),
    close() {
      driver?.bindings.dispose();
      pictures.destroy();
      core.close();
      device.destroy();
    },
  };
}

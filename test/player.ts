// Runs player.wasm in Node, without a GPU.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHost } from "../../ygg-rattle-wasm/src/host.js";

const HERE = join(import.meta.dirname, "..");
export const SAMPLES = join(HERE, "../ygg-animation/samples");
const module = new WebAssembly.Module(readFileSync(join(HERE, "public/player.wasm")));

export function start() {
  const printed: Uint8Array[] = [];
  const host = createHost({ write: (_: number, part: Uint8Array) => printed.push(part) });
  const env = new Proxy({}, { get: (_, name) => () => { throw new Error(`${String(name)} needs a GPU`); }, has: () => true });
  const { exports } = new WebAssembly.Instance(module, { rattle: host.rattle, env });
  const its = exports as any;
  host.attach(its.memory);
  return {
    its,
    /** What it has printed since the last time. */
    printed: () => Buffer.concat(printed.splice(0)).toString(),
    /** Puts a file in its memory. */
    file(bytes: Uint8Array) {
      const room = its.room(bytes.length);
      new Uint8Array(its.memory.buffer, Number(its.room_at(room)), bytes.length).set(bytes);
      return room;
    },
  };
}

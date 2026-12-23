// Runs player.wasm in Node, without a GPU.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHost } from "../../ygg-rattle-wasm/src/host.js";

const HERE = join(import.meta.dirname, "..");
export const SAMPLES = join(HERE, "../ygg-animation/samples");
const module = new WebAssembly.Module(readFileSync(join(HERE, "build/checks.wasm")));

/** Reads a file into a player. `problem` is why it can't be, if it can't. */
/** `[closed, vertices, outgoing handles, incoming handles]` */
export type Path = [boolean, number[][], number[][], number[][]];

export function open(bytes: Uint8Array) {
  const printed: Uint8Array[] = [];
  const host = createHost({ write: (_: number, part: Uint8Array) => printed.push(part) });
  let its: any, problem = "";
  const own: Record<string, unknown> = {
    js_problem: (at: number, size: number) => void (problem = Buffer.from(its.memory.buffer, at, size).toString()),
  };
  const env = new Proxy(own, { get: (_, name: string) => own[name] ?? (() => { throw new Error(`${name} needs a GPU`); }), has: () => true });
  its = new WebAssembly.Instance(module, { rattle: host.rattle, env }).exports;
  host.attach(its.memory);
  const give = (bytes: Uint8Array) => {
    const room = its.room(bytes.length);
    new Uint8Array(its.memory.buffer, its.room_at(room), bytes.length).set(bytes);
    return room;
  };
  const player = its.open(give(bytes));
  const said = (print: () => void) => (print(), Buffer.concat(printed.splice(0)).toString().trimEnd());
  return {
    problem,
    /** Works out a frame without drawing it, and its passes if `planned`. */
    workOut: (frame: number, planned: boolean): number => its.work_out(player, frame, planned ? 1 : 0),
    changed(paths: Path[], which: number, a: number, b: number, c: number): Path[] {
      const numbers = paths.flatMap(([closed, v, o, i]) => [Number(closed), v.length, ...v.flatMap((it, k) => [...it, ...o[k], ...i[k]])]);
      const text = said(() => its.print_changed(give(new Uint8Array(new Float64Array(numbers).buffer)), which, a, b, c));
      return JSON.parse(text.replaceAll("(", "[").replaceAll(")", "]"));
    },
    animation: () => said(() => its.print(player)),
    scene: (frame: number) => said(() => its.print_scene(player, frame)),
  };
}

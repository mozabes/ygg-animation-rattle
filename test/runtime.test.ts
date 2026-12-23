// The reader and the evaluator give what the Rust runtime's do. Neither needs a GPU.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { open, SAMPLES } from "./player.ts";

const ORACLE = join(import.meta.dirname, "../oracle/target/release/oracle");
const oracle = (...args: string[]) => execFileSync(ORACLE, args, { encoding: "utf8", maxBuffer: 1 << 30 });
const files = readdirSync(SAMPLES, { recursive: true, encoding: "utf8" }).filter((it) => it.endsWith(".yggab")).sort();

/** Ten frames across the animation, some of them between two whole ones. */
function frames(animation: string): string[] {
  const [, first, last] = animation.match(/ in_point: ([\d.e-]+), out_point: ([\d.e-]+), layers/)!.map(Number);
  return Array.from({ length: 10 }, (_, i) => String(+(first + (last - 1 - first) * (i / 9)).toFixed(i % 2 ? 2 : 0)));
}

/** The largest difference between two numbers in the same place, or null if the rest differs. */
function difference(a: string, b: string): number | null {
  const number = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
  if (a === b) return 0;
  if (a.replace(number, "#") !== b.replace(number, "#")) return null;
  const [mine, theirs] = [a.match(number)!, b.match(number)!];
  return Math.max(...mine.map((it, i) => Math.abs(+it - +theirs[i]) / Math.max(1, Math.abs(+it))));
}

for (const name of files) {
  test(name, () => {
    const path = join(SAMPLES, name);
    const player = open(readFileSync(path));
    const animation = oracle("animation", path).trimEnd();
    const at = frames(animation);
    const theirs = oracle("scene", path, ...at).trimEnd().split("\n");
    if (theirs.length === 1) {
      // This runtime has the shape modifiers and the feather, which the Rust one refuses.
      const isMore = ["feather", "merge-paths", "offset-path", "pucker-bloat", "twist", "zig-zag"].some((it) => name.includes(it));
      assert.equal(player.problem, isMore ? "" : theirs[0]);
      return;
    }
    assert.ok(player.animation() === animation, "reads as another animation");
    at.forEach((frame, i) => {
      const most = difference(player.scene(Number(frame)).replaceAll(" feather: 0.0,", ""), theirs[i]);
      assert.ok(most !== null && most < 1e-6, `frame ${frame} differs: ${most ?? "another structure"}`);
    });
  });
}

// Damaged files are read or refused, and never crash the reader. The proof covers every read of the
// bytes and the reader's limits. This is about the rest: the tables' own functions and collections.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { open, SAMPLES } from "./player.ts";

let seed = 11;
const random = (below: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) % below;

const files = readdirSync(SAMPLES, { recursive: true, encoding: "utf8" })
  .filter((it) => it.endsWith(".yggab")).map((it) => readFileSync(join(SAMPLES, it))).filter((it) => it.length < 60_000);

const ways: Record<string, (bytes: Uint8Array) => Uint8Array> = {
  "a few bytes changed": (it) => {
    for (let i = 0; i <= random(6); i++) it[random(it.length)] = random(256);
    return it;
  },
  "offsets that lead far away": (it) => {
    for (let i = 0; i <= random(4); i++) new DataView(it.buffer).setUint32(random(it.length - 4), [0, 1, 0x7fffffff, 0x80000000, 0xffffffff][random(5)], true);
    return it;
  },
  "cut short": (it) => it.slice(0, random(it.length)),
  "noise after the tag": (it) => {
    for (let i = 8; i < it.length; i++) it[i] = random(4) ? 0 : random(256);
    return it;
  },
};

for (const [name, damage] of Object.entries(ways)) {
  test(name, () => {
    let read = 0, refused = 0, longest = 0;
    for (let round = 0; round < 1500; round++) {
      const bytes = damage(new Uint8Array(files[random(files.length)]));
      const start = performance.now();
      const { problem } = open(bytes);
      longest = Math.max(longest, performance.now() - start);
      if (problem) refused++;
      else read++;
    }
    console.log(`${name}: ${read} read, ${refused} refused, the longest took ${longest.toFixed(0)} ms`);
    assert.ok(refused > 0 && longest < 2000);
  });
}

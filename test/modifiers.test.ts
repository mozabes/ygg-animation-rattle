// The shape modifiers give what ygg-animation's TypeScript ones do, on random paths.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { offsetPath, puckerBloat, twist, zigZag } from "../../ygg-animation/src/player/modifiers.ts";
import { combinePaths } from "../../ygg-animation/src/player/boolean.ts";
import { open, SAMPLES, type Path } from "./player.ts";

const player = open(readFileSync(join(SAMPLES, "f-twist.yggab")));

let seed = 7;
const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 2 ** 24;
const near = (at: number[], by: number) => [at[0] + (random() - 0.5) * by, at[1] + (random() - 0.5) * by];
/** Straight or curved, open or closed, sometimes on whole numbers so that edges line up. */
function path(): Path {
  const curved = random() < 0.6, whole = random() < 0.4;
  const v = Array.from({ length: 2 + Math.floor(random() * 6) }, () => near([100, 100], 200)).map((it) => (whole ? it.map((x) => Math.round(x / 40) * 40) : it));
  const handles = () => v.map((it) => (curved ? near(it, 120) : [...it]));
  return [random() < 0.7, v, handles(), handles()];
}
const theirs = ([closed, v, o, i]: Path) => ({ closed, v, o, i }) as any;
const ours = ({ closed, v, o, i }: any): Path => [closed, v, o, i];

function same(mine: Path[], other: Path[], what: string) {
  assert.deepEqual(mine.map((it) => [it[0], it[1].length]), other.map((it) => [it[0], it[1].length]), `${what}: another shape`);
  const [a, b] = [mine, other].map((all) => all.flat(4).map(Number));
  const most = a.reduce((most, it, i) => Math.max(most, Math.abs(it - b[i]) / Math.max(1, Math.abs(it))), 0);
  assert.ok(most < 1e-6, `${what} is off by ${most}`);
}

const ROUNDS = 300;
const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
const each = (name: string, which: number, theirsOf: (p: any, a: number, b: number, c: number) => any, options: () => [number, number, number]) =>
  test(name, () => {
    for (let round = 0; round < ROUNDS; round++) {
      const own = path(), [a, b, c] = options();
      same(player.changed([own], which, a, b, c), [ours(theirsOf(theirs(own), a, b, c))], `round ${round} (${a}, ${b}, ${c})`);
    }
  });

each("zig zag", 0, (p, a, b, c) => zigZag(p, a, b, c === 1), () => [random() * 40 - 20, random() * 8, pick([0, 1])]);
each("offset path", 1, (p, a, b, c) => offsetPath(p, a, (["miter", "round", "bevel"] as const)[b], c), () => [random() * 60 - 30, pick([0, 1, 2]), pick([4, 50])]);
each("pucker and bloat", 2, (p, a) => puckerBloat(p, a), () => [random() * 200 - 100, 0, 0]);

test("twist", () => {
  for (let round = 0; round < ROUNDS; round++) {
    const all = [path(), path()], a = random() * 720 - 360, b = random() * 200, c = random() * 200;
    same(player.changed(all, 3, a, b, c), twist(all.map(theirs), a, [b, c]).map(ours), `round ${round}`);
  }
});

(["add", "subtract", "intersect", "exclude"] as const).forEach((op, which) =>
  test(`merge paths: ${op}`, () => {
    for (let round = 0; round < ROUNDS; round++) {
      const all = Array.from({ length: 2 + Math.floor(random() * 2) }, path);
      same(player.changed(all, 4, which, 0, 0), combinePaths(all.map((it) => [theirs(it)]), op).map(ours), `round ${round}`);
    }
  }));

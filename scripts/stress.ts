// Heavy scenes, each made to stress one part of a player. They come from Lottie JSON, through
// ygg-animation's own converter, and are the same at each run.
//   npm run stress [-- FOLDER]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { convertLottieToYgganim } from '../../ygg-animation/src/convert/lottie-converter.ts';
import { snapPaths } from '../../ygg-animation/src/testdata/grid.ts';

type Json = Record<string, unknown>;
type Point = [number, number];
const W = 1280, H = 720, END = 120;
const TAU = Math.PI * 2;

const st = (k: unknown) => ({ a: 0, k });
const even = { o: { x: [0.4], y: [0] }, i: { x: [0.6], y: [1] } };
const straight = { o: { x: [0], y: [0] }, i: { x: [1], y: [1] } };
/** There and back, or once around with `once`. */
const wave = (from: unknown, to: unknown) => ({
  a: 1, k: [{ t: 0, s: [from].flat(), ...even }, { t: END / 2, s: [to].flat(), ...even }, { t: END, s: [from].flat() }],
});
const once = (from: unknown, to: unknown) => ({ a: 1, k: [{ t: 0, s: [from].flat(), ...straight }, { t: END, s: [to].flat() }] });

const transform = (more: Json = {}): Json => ({ p: st([0, 0]), a: st([0, 0]), s: st([100, 100]), r: st(0), o: st(100), sk: st(0), sa: st(0), ...more });
const group = (...items: Json[]): Json => ({ ty: 'gr', it: [...items, { ty: 'tr', ...transform() }] });
const layer = (ind: number, shapes: Json[], ks: Json, more: Json = {}): Json =>
  ({ ddd: 0, ind, ty: 4, nm: `l${ind}`, ip: 0, op: END, st: 0, sr: 1, ks: transform(ks), shapes, ...more });
const ellipse = (w: number, h = w): Json => ({ ty: 'el', d: 1, p: st([0, 0]), s: st([w, h]) });
const fill = (c: number[], opacity = 100): Json => ({ ty: 'fl', c: st([...c, 1]), o: st(opacity), r: 1 });
const star = (points: number, outer: number, inner: number, r: unknown = st(0)): Json =>
  ({ ty: 'sr', sy: 1, d: 1, p: st([0, 0]), pt: st(points), r, or: st(outer), os: st(0), ir: st(inner), is: st(0) });
const ramp = (a: number[], b: number[]) => ({ p: 2, k: st([0, ...a, 1, ...b]) });

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A smooth closed ring of points, `radius` away from the middle at each angle. */
function ring(count: number, radius: (angle: number) => number) {
  const v = Array.from({ length: count }, (_, i): Point => {
    const angle = (i / count) * TAU, r = radius(angle);
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });
  const slope = (i: number): Point => {
    const a = v[(i + count - 1) % count], b = v[(i + 1) % count];
    return [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6];
  };
  return { c: true, v, o: v.map((_, i) => slope(i)), i: v.map((_, i) => slope(i).map((it) => -it)) };
}

type Tools = { next: () => number; color: () => number[]; place: () => Point; drift: (far: number) => Json };
const scenes: Record<string, (tools: Tools) => Json[]> = {
  // Many small shapes that only move.
  confetti: ({ next, color, drift }) => Array.from({ length: 20000 }, (_, i) =>
    layer(i + 1, [group(i % 2 ? ellipse(4 + next() * 8) : star(5, 7, 3), fill(color()))], drift(200))),
  // Soft light over most of the picture, many times over.
  nebula: ({ color, drift }) => Array.from({ length: 150 }, (_, i) => {
    const c = color();
    return layer(i + 1, [group(ellipse(620), {
      ty: 'gf', o: st(22), r: 1, t: 2, s: st([0, 0]), e: st([310, 0]), h: st(0), a: st(0), g: { p: 2, k: st([0, ...c, 1, ...c, 0, 1, 1, 0]) },
    })], drift(500));
  }),
  // Outlines with gradients, of which a different part shows in each frame.
  ribbons: ({ next, color, drift }) => Array.from({ length: 400 }, (_, i) => {
    const size = 60 + next() * 160, waves = 3 + Math.floor(next() * 5);
    return layer(i + 1, [group(
      { ty: 'sh', ks: st(ring(48, (angle) => size * (1 + 0.35 * Math.sin(angle * waves)))) },
      { ty: 'tm', s: st(0), e: wave(12, 60), o: once(0, 360), m: 1 },
      { ty: 'gs', t: 1, s: st([-size, 0]), e: st([size, 0]), g: ramp(color(), color()), o: st(100), w: st(4), lc: 2, lj: 2 },
    )], drift(120));
  }),
  // Outlines with many points, all of them moving.
  jellies: ({ next, color, drift }) => Array.from({ length: 250 }, (_, i) => {
    const size = 30 + next() * 70, waves = 6 + Math.floor(next() * 12);
    const at = (deep: number) => ring(160, (angle) => size * (1 + deep * Math.sin(angle * waves)));
    return layer(i + 1, [group({ ty: 'sh', ks: wave(at(0.05), at(0.4)) }, fill(color(), 80))], drift(200));
  }),
  // Stars that are bent, twisted and given teeth again in each frame.
  bent: ({ next, color, drift }) => Array.from({ length: 300 }, (_, i) => {
    const size = 25 + next() * 45;
    return layer(i + 1, [group(
      star(7, size, size * 0.5), { ty: 'pb', a: wave(-30, 40) }, { ty: 'zz', s: wave(1, 5), r: st(4), pt: st(2) },
      { ty: 'tw', a: wave(-90, 90), c: st([0, 0]) }, fill(color(), 90),
    )], drift(200));
  }),
  // Shapes cut out of each other, as both move.
  cutouts: ({ next, color, drift }) => Array.from({ length: 200 }, (_, i) => {
    const size = 30 + next() * 40;
    return layer(i + 1, [group(
      ellipse(size * 2), star(9, size * 0.9, size * 0.45, once(0, 360)), { ty: 'mm', mm: 3 }, fill(color()),
    )], drift(200));
  }),
  // A few shapes, repeated thousands of times.
  mandala: ({ color }) => Array.from({ length: 60 }, (_, i) => {
    const far = 20 + i * 11;
    return layer(i + 1, [
      { ty: 'gr', it: [
        ellipse(26, 9), { ty: 'gf', o: st(75), r: 1, t: 1, s: st([-13, 0]), e: st([13, 0]), g: ramp(color(), color()) },
        { ty: 'tr', ...transform({ p: st([far, 0]), r: wave(0, 180) }) },
      ] },
      { ty: 'rp', c: st(90), o: st(0), m: 1, tr: { ty: 'tr', ...transform({ r: st(4) }), so: st(100), eo: st(100) } },
    ], { p: st([W / 2, H / 2]), r: once(0, i % 2 ? 90 : -90) });
  }),
  // Layers with a soft mask, each on a surface of its own.
  portholes: ({ next, color, drift }) => Array.from({ length: 60 }, (_, i) => {
    const size = 60 + next() * 100;
    return layer(i + 1, [group(ellipse(size * 3), { ty: 'gf', o: st(100), r: 1, t: 1, s: st([-size, 0]), e: st([size, 0]), g: ramp(color(), color()) })], drift(200), {
      hasMask: true, masksProperties: [{ inv: false, mode: 'a', pt: st(ring(12, () => size)), o: st(100), x: st(0), f: st([30, 30]) }],
    });
  }),
};

const folder = resolve(process.argv[2] ?? 'build/stress');
mkdirSync(folder, { recursive: true });
for (const [name, make] of Object.entries(scenes)) {
  const next = random(7);
  const place = (): Point => [next() * W, next() * H];
  const layers = make({
    next, place,
    color: () => [0, 0, 0].map(() => 0.25 + next() * 0.75),
    drift(far) {
      const [x, y] = place();
      return { p: wave([x, y], [x + (next() - 0.5) * far, y + (next() - 0.5) * far]), r: once(0, 360) };
    },
  });
  const json = snapPaths({ v: '5.7.0', nm: name, fr: 30, ip: 0, op: END, w: W, h: H, ddd: 0, assets: [], layers });
  const bytes = convertLottieToYgganim(json as never, { onUnsupported: (it: string) => { throw new Error(`${name}: ${it} was left out`); } });
  writeFileSync(join(folder, `${name}.yggab`), bytes);
  console.log(name.padEnd(12), `${(bytes.length / 1e6).toFixed(1)} MB`);
}

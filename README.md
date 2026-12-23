# ygg-animation-rattle

Plays [ygg-animation](https://github.com/mozabes/ygg-animation) files from
[Rattle](https://github.com/anthropics/rattle), in the browser. It is the format's third player, after
the TypeScript and Rust ones. Rattle runs as wasm on the page's own thread and calls WebGPU itself.

```sh
npm install
npm run dev      # localhost:5204, beside the TypeScript player
npm test         # needs Chromium with WebGPU, and Rust for the comparison
npm run prove    # checks the proof
npm run break    # breaks the proved code eight ways, and checks that the prover refuses each
npm run stress   # makes eight heavy scenes in build/stress
npm run bench -- FOLDER   # times the three players on a folder of .yggab files
npm run profile -- FILE   # says which functions the time goes to
```

It needs `../ygg-rattle-wasm` with a built Rattle compiler where that repo expects one, a built
`../ygg-animation`, and `../ygg-ui`. The tests also need `../ygg-animation-rs`.

## What it draws

Everything the Rust runtime does.

Not yet:

- **Text.** Its layers are left out. A file with text in a box or along a path is refused.
- **Live expressions.** Properties keep the values that they have without them. `ygga --bake` turns
  expressions into keyframes, and those play.
- **Slots.**

`player.leftOut` says which of the first two a file has, and the page shows it.

## How it is checked

- **Reading:** all 64 samples read as the same animation as in Rust, character for character.
- **Working out frames:** ten frames each of the 62 samples that the Rust runtime takes, against it.
- **Modifiers:** 300 random paths for each, against the TypeScript functions.
- **Pictures:** 42 samples against ygg-animation's golden frames, and the real, showcase and motion
  files against the TypeScript player. `real/banner` isn't compared, because it has text.
- **Playing:** a frame that was played up to against the same frame drawn first, at three sizes, since
  much is kept from one frame to the next.
- **Damaged files:** 6,000 of them. Each is read or refused, and none crashes the reader.

## What is proved

`bytes/` does every read of the file. The proof says that, whatever the bytes are and however it is
called:

- no read is outside the file, and every offset and list it returns is inside;
- it never crashes: no overflow, no index that is out of range;
- each call ends, and entering a table always uses up some of a limit that never grows. That is why
  a file whose offsets go in circles can't be read for ever.

What the proof leaves out:

- **The rest of the reader:** `app/src/format.rt`, with a generated function for each table, and
  `app/src/read.rt`, which makes the lists and strings. So "the whole reader never crashes" is
  tested, and not proved.
- **Everything after reading.** A damaged file that can still be read may be slow to draw, or crash.
- **The wasm.** The proof is about the Rattle code.
- **Rattle's `core` library.** Its contracts are used, but its own proofs aren't checked again.

## Layout

| Folder | What it has |
|---|---|
| `bytes/` | Reads from the file, with the proof |
| `app/` | The player: `read`, `eval` (a frame as a scene), `plan` (a scene as passes), `gpu` |
| `stroke/` | Outlines of strokes: tiny-skia-path in Rattle, under its own license |
| `web/` | `player.js`, the page's half |
| `src/` | The page, on ygg-ui |
| `scripts/` | `generate.ts` makes `format.rt` from ygg-animation's schema |
| `oracle/` | A small Rust program that says what the Rust runtime reads and works out |

`app/src/main.rt` is what the page gets. `app/src/checks.rt` is the same with printing, for the tests.

## How a frame is drawn

- **Shapes** go to the GPU as corners, and the shader makes triangles of them. A shape that isn't convex
  is counted in the stencil first. Shapes that don't overlap share a call.
- **Clips and plain masks** are bits of the stencil, so they need no surface and no pass of their own.
- **Soft masks, mattes, filters and blend modes** need surfaces. Each is only as large as what is on it.
- **What stays the same is kept:** layers without keyframes, shapes without keyframes, their outlines and
  their lengths. A frame then only moves the points.

## Speed

Milliseconds a frame until the GPU is done, and in brackets the player's own code. On this desktop in
headless Chromium, with an AMD Radeon RX 5700 XT. Runs differ by a few ms. `npm run stress` makes the
first eight, and the rest are ygg-animation's heavy scenes and real files.

| Scene | Rattle | Rust (wasm) | TypeScript |
|---|---|---|---|
| bent | 32.5 (27.0) | 41.0 (31.9) | 112.5 (83.2) |
| confetti | 27.8 (22.7) | 181.7 (99.6) | 158.3 (100.3) |
| cutouts | 17.8 (15.1) | 26.4 (18.6) | 187.4 (169.8) |
| jellies | 9.9 (6.8) | 12.3 (6.4) | 26.2 (6.6) |
| mandala | 14.7 (11.4) | 27.7 (21.5) | 59.5 (21.8) |
| nebula | 5.0 (1.3) | 10.4 (5.3) | 17.8 (1.5) |
| portholes | 19.4 (2.8) | 125.2 (15.7) | 18.4 (9.0) |
| ribbons | 16.8 (11.9) | 25.7 (17.1) | 17.7 (5.2) |
| gradient-1000 | 7.8 (4.2) | 37.1 (21.6) | 62.2 (14.9) |
| morph-1000 | 7.3 (4.0) | 17.4 (7.3) | 23.4 (6.3) |
| overlap-0400 | 6.1 (2.4) | 9.5 (4.7) | 18.5 (2.7) |
| swarm-8000 | 18.6 (14.3) | 51.6 (40.3) | 76.5 (35.3) |
| monster | 7.0 (2.1) | 92.4 (15.7) | 21.1 (2.8) |
| navidad | 5.1 (0.8) | 65.4 (7.3) | 31.9 (1.4) |
| ripple | 3.9 (0.9) | 38.8 (7.0) | 8.3 (4.1) |
| adrock | 3.9 (0.8) | 4.9 (1.1) | 10.5 (0.8) |

In small scenes much of the time is the wait for the GPU, which is about 3 ms here for any player.
`player.wasm` is 4.2 MB, or 1.7 MB gzipped.

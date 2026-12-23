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

Everything the Rust runtime does, and also zig zag, offset path, pucker & bloat, twist, merge paths,
mask feather and masks that shrink.

Not yet:

- **Text.** Its layers are left out. A file with text in a box or along a path is refused.
- **Live expressions.** Properties keep the values that they have without them. `ygga --bake` turns
  expressions into keyframes, and those play.
- **Slots.**

`player.leftOut` says which of the first two a file has, and the page shows it.

## How it is checked

- **Reading:** all 64 samples read as the same animation as in Rust, character for character.
- **Working out frames:** ten frames each of the 56 samples that the Rust runtime takes, against it.
- **Modifiers:** 300 random paths for each, against the TypeScript functions.
- **Pictures:** 42 samples against ygg-animation's golden frames, and the real, showcase and motion
  files against the TypeScript player. `real/banner` isn't compared, because it has text.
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

## Speed

Milliseconds a frame until the GPU is done, on this desktop in headless Chromium, 1280x720, with
ygg-animation's heavy scenes. Runs differ by a few ms.

| Scene | Rattle | Rust (wasm) | TypeScript |
|---|---|---|---|
| gradient-0200 | 8.0 | 11.1 | 22.8 |
| gradient-1000 | 28.2 | 36.1 | 51.7 |
| morph-0200 | 6.0 | 6.1 | 15.6 |
| morph-1000 | 15.1 | 19.8 | 25.2 |
| overlap-0100 | 4.2 | 4.5 | 8.9 |
| overlap-0400 | 11.9 | 8.9 | 11.6 |
| swarm-0500 | 7.0 | 6.6 | 11.1 |
| swarm-2000 | 13.5 | 14.3 | 22.4 |
| swarm-8000 | 46.2 | 51.4 | 70.9 |

In small scenes the TypeScript player's own code takes less time than this one's, since the browser
does its drawing later.

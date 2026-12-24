# ygg-animation-rattle

Plays [ygg-animation](https://github.com/mozabes/ygg-animation) files on the web with WebGPU. The player is
written in [Rattle](https://github.com/anthropics/rattle) and runs as wasm. It has the same API as
ygg-animation's own player, and is faster on heavy files.

```sh
npm install ygg-animation-rattle
```

```js
import { createPlayer } from 'ygg-animation-rattle';

const bytes = new Uint8Array(await (await fetch('/loader.yggab')).arrayBuffer());
const player = await createPlayer(document.querySelector('canvas'), bytes, { autoplay: true });
```

In React:

```jsx
import { YggAnimation } from 'ygg-animation-rattle/react';

<YggAnimation src="/loader.yggab" autoplay loop label="Loading" />
```

Anywhere else, as an element:

```html
<script type="module">import 'ygg-animation-rattle/element';</script>
<ygg-animation src="/loader.yggab" autoplay loop></ygg-animation>
```

## Which player to use

It needs WebGPU, and about 0.5 MB of gzipped wasm. For a small icon, or a browser without WebGPU, use
ygg-animation. To choose as the page loads:

```js
import { isSupported } from 'ygg-animation-rattle';

const { createPlayer } = (await isSupported()) ? await import('ygg-animation-rattle') : await import('ygg-animation');
const player = await createPlayer(canvas, bytes);
```

## What it plays

Everything in the format: shapes, text, pictures, masks, mattes, filters, 3D, expressions, slots and sound.

- **Text** uses the outlines in the file. Without them the browser's own font is used.
- **Expressions** run live. They are JavaScript, so set `expressions: false` for files that you don't trust.
- **Slots** need an element instead of a canvas. Put content in `player.slots[0].element`, or give `slots` to
  the React component. GPU slots take `gpu`, as in ygg-animation.
- **Overrides** change any property: `overrides: { card: { 'transform.opacity': 40 } }`.

What differs from ygg-animation:

- `createPlayer` returns a promise. `decode(bytes)` reads a file once for many players, and
  `createPlayerFromAnimation(target, file)` then makes each at once.
- `setImage` copies the picture. Call it again when a canvas that you gave has changed.
- `setTexture(id, texture)` shows a texture of the `gpuDevice` that you gave, for a picture that is new each frame.
  It never leaves the GPU, and is seen from the next frame that is drawn.
- `cache` does nothing, and there is no `player.stats()`.
- React has `YggAnimation`, but not `PlayerProvider` and its parts. Vue, Solid and Svelte have no component of
  their own, so use the element there.
- Both elements are called `ygg-animation`, so import one of them on a page.

## Drawings that are made while the page runs

`createPainter(device)` draws a `.yggab` file into a texture, and then another one, without setting up anything again. An
editor can make a small file of each drawing and show it as it will be played:

```js
const painter = await createPainter(device);
painter.draw(texture, packAnimation(animation), 0);
```

## The wasm file

`player.wasm` is loaded from beside the JavaScript, which bundlers understand. Two cases need more:

- **Vite's dev server** moves packages but not their wasm files. Add this to `vite.config.js`:

  ```js
  optimizeDeps: { exclude: ['ygg-animation-rattle'] }
  ```

- **Anywhere else**, copy the file to where you like, and say where before the first animation:

  ```js
  import { setWasmUrl } from 'ygg-animation-rattle';
  setWasmUrl('/files/player.wasm');
  ```

With a content security policy, allow `'wasm-unsafe-eval'`. Expressions need `'unsafe-eval'`.

## Working on it

```sh
npm install
npm run dev      # localhost:5204, beside the TypeScript player
npm run build    # the wasm, and the package in dist/
npm test         # needs Chromium with WebGPU, and Rust for the comparison
npm run prove    # checks the proof
npm run break    # breaks the proved code eight ways, and checks that the prover refuses each
npm run stress   # makes eight heavy scenes in build/stress
npm run bench -- FOLDER   # times the three players on a folder of .yggab files
npm run profile -- FILE   # says which functions the time goes to
```

It needs `../ygg-rattle-wasm`, with a built Rattle compiler where that repo expects one, a built
`../ygg-animation`, and `../ygg-ui`. The tests also need `../ygg-animation-rs`.

## How it is checked

- **Reading:** all 64 samples read as the same animation as in Rust, character for character.
- **Working out frames:** ten frames each of all 64 samples, against the Rust runtime.
- **Modifiers:** 300 random paths for each, against the TypeScript functions.
- **Pictures:** 44 samples against ygg-animation's golden frames, and the real, showcase and motion
  files against the TypeScript player, with their expressions running.
- **What no sample has:** slots, overrides, text in the browser's fonts, swapped pictures, grown masks,
  sound, and a GPU that goes away. Small files made for it play beside the TypeScript player.
- **The package:** packed, put in an app of its own, type-checked, built, and tried in a browser.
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
| `app/` | The player: `read`, `eval` (a frame as a scene), `text`, `driven` (values from outside), `plan` (a scene as passes), `share` (fewer passes), `gpu` |
| `stroke/` | Outlines of strokes: tiny-skia-path in Rattle, under its own license |
| `lib/` | The package: ygg-animation's API over the wasm. It bundles ygg-animation's own expressions, bindings, element and React component |
| `web/` | `player.js`, a player without a clock, for the tests and measurements |
| `src/` | The page, on ygg-ui |
| `scripts/` | `generate.ts` makes `format.rt` from ygg-animation's schema |
| `oracle/` | A small Rust program that says what the Rust runtime reads and works out |

`app/src/main.rt` is what the page gets. `app/src/checks.rt` is the same with printing, for the tests.

## How a frame is drawn

- **Shapes** go to the GPU as corners, and the shader makes triangles of them. A shape that isn't convex
  is counted in the stencil first. Shapes that don't overlap share a call.
- **Clips and plain masks** are bits of the stencil, so they need no surface and no pass of their own.
- **Soft masks, mattes, filters and blend modes** need surfaces. Each is only as large as what is on it.
- **Small surfaces share textures,** side by side, when they don't need each other. Then one pass draws many
  masks, and one more blurs them: `portholes` has 34 passes a frame instead of 243.
- **What stays the same is kept:** layers without keyframes, shapes without keyframes, their outlines and
  their lengths. A frame then only moves the points.

## Speed

Milliseconds a frame until the GPU is done, and in brackets the player's own code. On this desktop in
headless Chromium, with an AMD Radeon RX 5700 XT. Runs differ by a few ms. `npm run stress` makes the
first eight, and the rest are ygg-animation's heavy scenes and real files. All measured together on 2026-12-23,
with 8 frames and 3 passes.

| Scene | Rattle | Rust (wasm) | TypeScript |
|---|---|---|---|
| bent | 32.3 (26.8) | 27.8 (24.0) | 81.5 (52.3) |
| confetti | 29.5 (24.0) | 27.8 (22.3) | 97.2 (62.7) |
| cutouts | 17.4 (14.5) | 13.0 (10.0) | 44.8 (32.1) |
| jellies | 9.7 (6.7) | 7.7 (4.9) | 29.8 (11.1) |
| mandala | 15.4 (12.1) | 11.2 (8.3) | 55.0 (20.9) |
| nebula | 5.9 (1.4) | 4.8 (1.0) | 13.2 (0.4) |
| portholes | 12.1 (2.4) | 11.0 (2.0) | 19.3 (8.3) |
| ribbons | 16.7 (11.6) | 12.5 (8.3) | 23.7 (8.6) |
| gradient-1000 | 10.5 (7.4) | 7.7 (4.7) | 34.6 (6.3) |
| morph-1000 | 9.1 (6.3) | 6.7 (4.0) | 25.3 (7.4) |
| overlap-0400 | 6.4 (2.7) | 4.5 (1.6) | 13.5 (1.6) |
| swarm-8000 | 17.5 (13.7) | 15.0 (11.9) | 63.1 (20.9) |
| monster | 7.7 (2.3) | 6.3 (1.8) | 15.8 (3.4) |
| navidad | 5.4 (0.7) | 5.6 (0.5) | 22.4 (1.0) |
| ripple | 5.4 (2.1) | 3.4 (0.7) | 6.8 (3.0) |
| adrock | 3.5 (0.7) | 3.0 (0.3) | 9.7 (0.5) |

In small scenes much of the time is the wait for the GPU, which is about 3 ms here for any player.
`player.wasm` is 1.4 MB, or 0.5 MB gzipped.

/** One animation inside the wasm: the calls into it, and the functions that it calls on the page. */
import type { GpuDevice } from '../../ygg-animation/src/player/gpu.js';
import { gpuImports } from '../../ygg-rattle-wasm/web/gpu.js';
import { createHost } from '../../ygg-rattle-wasm/src/host.js';
import { rasterize } from './text.js';

/** What the player needs to know of a file before it draws. */
export interface Facts {
  width: number;
  height: number;
  frameRate: number;
  inPoint: number;
  outPoint: number;
  /** The numbers of the schema's `Feature`s. */
  features: number[];
  images: { id: string; uri: string; mime: string; width: number; height: number }[];
  fonts: { family: string; style: string }[];
  markers: { name: string; time: number; duration: number }[];
  sounds: number;
}

/** What the wasm says while it builds and draws a stage. */
export interface StageCalls {
  part(kind: number, parent: number, name: string, path: string, width: number, height: number, blend: number): void;
  run(part: number, shown: boolean, order: number): void;
  place(part: number, shown: boolean, order: number, opacity: number, numbers: Float64Array): void;
}

/** What the wasm draws on next. */
export interface Target {
  canvas: { width: number; height: number };
  context: { getCurrentTexture(): unknown };
}

/** The format that this browser's canvases are fastest with. */
export const canvasFormat = () => (navigator as any).gpu.getPreferredCanvasFormat();

export type Core = ReturnType<typeof createCore>;

/** Reads a file into a new instance of the wasm. Throws, with the reason, if the file can't be played. */
export function createCore(module: WebAssembly.Module, device: GpuDevice, bytes: Uint8Array) {
  const say = (fd: number, part: Uint8Array) => (fd === 2 ? console.error : console.log)(new TextDecoder().decode(part).trimEnd());
  const host = createHost({ write: say });
  let its: any;
  let said = '';
  let target: Target = { canvas: { width: 1, height: 1 }, context: { getCurrentTexture: () => { throw new Error('there is no canvas to draw on'); } } };
  let stage: StageCalls | null = null;
  let values: (layer: number, frame: number) => void = () => {};
  const text = (at: number, size: number) => new TextDecoder().decode(new Uint8Array(its.memory.buffer, at, size));
  const numbers = (at: number, count: number) => new Float64Array(its.memory.buffer, at, count);

  // The GPU's functions keep these two, so they lead to whichever canvas is drawn on now.
  const gpu: any = {
    canvas: { get width() { return target.canvas.width; }, get height() { return target.canvas.height; } },
    context: { getCurrentTexture: () => target.context.getCurrentTexture() },
    device,
    format: canvasFormat(),
  };
  const env = {
    ...gpuImports(gpu, () => its.memory),
    js_problem: (at: number, size: number) => void (said = text(at, size)),
    js_facts: (at: number, size: number) => void (said = text(at, size)),
    js_values: (layer: number, frame: number) => values(layer, frame),
    js_text(at: number, size: number, family: number, familySize: number, style: number, styleSize: number, all: number): number {
      const picture = rasterize(text(at, size), text(family, familySize), text(style, styleSize), numbers(all, 25));
      if (!picture) return 0;
      numbers(all, 4).set([picture.x, picture.y, picture.canvas.width, picture.canvas.height]);
      return gpu.addTexture(picture.canvas, picture.canvas.width, picture.canvas.height);
    },
    js_part: (kind: number, parent: number, name: number, nameSize: number, path: number, pathSize: number, width: number, height: number, blend: number) =>
      stage?.part(kind, parent, text(name, nameSize), text(path, pathSize), width, height, blend),
    js_run: (part: number, shown: number, order: number) => stage?.run(part, !!shown, order),
    js_place: (part: number, shown: number, order: number, opacity: number, at: number, count: number) =>
      stage?.place(part, !!shown, order, opacity, numbers(at, count).slice()),
  };
  its = new WebAssembly.Instance(module, { rattle: host.rattle, env } as unknown as WebAssembly.Imports).exports;
  host.attach(its.memory);

  /** Puts bytes in the wasm's memory. The function that they are for takes them, and frees them. */
  const room = (data: Uint8Array): number => {
    const made = its.room(data.length);
    new Uint8Array(its.memory.buffer, its.room_at(made), data.length).set(data);
    return made;
  };
  const roomOf = (it: string | number[]) => room(typeof it === 'string' ? new TextEncoder().encode(it) : new Uint8Array(new Float64Array(it).buffer));

  const player: number = its.open(room(bytes));
  if (!player) throw new Error(said);
  its.facts(player);
  const facts: Facts = JSON.parse(said);
  let isReady = false;
  let isOpen = true;

  return {
    device,
    facts,
    /** Puts another file in place of this one, without new pipelines. `facts` stays that of the first. */
    change(bytes: Uint8Array) {
      if (!its.change(player, room(bytes))) throw new Error(said);
    },
    /** Makes the shaders and pipelines, once. */
    prepare() {
      if (!isReady) its.prepare(player);
      isReady = true;
    },
    /** A copy of the bytes of a picture or a font that is in the file. */
    data: (kind: 'image' | 'font', index: number): Uint8Array<ArrayBuffer> => {
      const isFont = kind === 'font' ? 1 : 0;
      return new Uint8Array(its.memory.buffer, its.data_at(player, isFont, index), its.data_size(player, isFont, index)).slice();
    },
    /** Gives a picture, and then copies that are each half as large. Without any, it isn't drawn. */
    setPicture(index: number, levels: (ImageBitmap | OffscreenCanvas | HTMLImageElement | HTMLCanvasElement)[], sizes: [number, number][], width: number, height: number) {
      its.drop_picture(player, index);
      its.size_picture(player, index, width, height);
      levels.forEach((it, i) => its.add_picture(player, index, gpu.addTexture(it, ...sizes[i]), ...sizes[i]));
    },
    /** The same with textures of this device, which belong to the wasm from now on. */
    setTextures(index: number, levels: { width: number; height: number }[], width: number, height: number) {
      its.drop_picture(player, index);
      its.size_picture(player, index, width, height);
      for (const it of levels) its.add_picture(player, index, gpu.takeTexture(it), it.width, it.height);
    },
    setView: (sx: number, sy: number, x: number, y: number) => its.set_view(player, sx, sy, x, y),
    /** What is kept between frames may be out of date. */
    forget: () => its.forget(),
    /** Says the parts of a stage. With `used`, every frame is drawn on it from now on. */
    openStage(calls: StageCalls, used: boolean) {
      stage = calls;
      its.open_stage(player, used ? 1 : 0);
      if (!used) stage = null;
    },
    setTarget: (next: Target) => void (target = next),
    draw: (frame: number) => its.draw(player, frame),
    /** Works a frame out without drawing it. Returns how many things are in it, or passes if `planned`. */
    workOut: (frame: number, planned: boolean): number => its.work_out(player, frame, planned ? 1 : 0),

    /** Called just before a layer with changing values is worked out at a frame. */
    onValues: (give: (layer: number, frame: number) => void) => void (values = give),
    undrive: () => its.undrive(player),
    /** The number of a property that is driven from now on, or -1 if it is nothing that is drawn. */
    drive: (layer: number, path: string, changes: boolean): number => its.drive(player, layer, roomOf(path), changes ? 1 : 0),
    driveNumbers: (property: number, a: number, b = 0, c = 0, d = 0) => its.drive_numbers(property, a, b, c, d),
    drivePath: (property: number, vertices: number[], closed: boolean) => its.drive_path(property, roomOf(vertices), closed ? 1 : 0),
    setDocument: (layer: number, index: number, words: string, font: string, rest: number[]) =>
      its.set_document(player, layer, index, roomOf(words), roomOf(font), roomOf(rest)),

    close() {
      if (isOpen) its.close(player);
      isOpen = false;
    },
  };
}

// ─── Loading ─────────────────────────────────────────────────────────────

let wasm: string | URL | undefined;
const modules = new Map<string, Promise<WebAssembly.Module>>();

/** Where `player.wasm` is, if not beside this file. Set it before the first animation is loaded. */
export function setWasmUrl(url: string | URL): void {
  wasm = url;
}

/** Compiles the wasm, once for the whole page. */
export function loadModule(url: string | URL = wasm ?? new URL('./player.wasm', import.meta.url)): Promise<WebAssembly.Module> {
  const key = String(url);
  let module = modules.get(key);
  if (!module) {
    module = (async () => {
      const response = await fetch(url);
      const type = response.headers.get('content-type') ?? '';
      if (!response.ok || type.includes('text/html')) {
        throw new Error(`player.wasm is not at ${key}${response.ok ? ' (that is a web page)' : `: ${response.status}`}. See "The wasm file" in ygg-animation-rattle's README, or call setWasmUrl(url).`);
      }
      // A server may not know the type of a wasm file, and then the browser won't compile it as it comes in.
      return type.includes('application/wasm') ? WebAssembly.compileStreaming(response) : WebAssembly.compile(await response.arrayBuffer());
    })();
    modules.set(key, module);
    module.catch(() => modules.delete(key));
  }
  return module;
}

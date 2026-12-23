/**
 * The elements of a file with slots. The wasm says which parts there are and where each is in a frame
 * (`app/src/eval/stage.rt`), and this makes them and puts them there, as ygg-animation's `stage.ts` does.
 */
import { GpuSurface, type GpuDevice, type GpuErrorHandler, type GpuSlotContent } from '../../ygg-animation/src/player/gpu.js';
import { Mat2D } from '../../ygg-animation/src/player/matrix.js';
import { gpuProjection, toGpu, IDENTITY4 } from '../../ygg-animation/src/player/space.js';
import type { PlayerSlot } from '../../ygg-animation/src/player/stage.js';
import { canvasFormat, type Core, type StageCalls, type Target } from './core.js';

enum Kind { Run, Slot, Gpu, Group }

interface Part {
  kind: Kind;
  element: HTMLElement;
  depth: number;
  target?: Target;
  surface?: GpuSurface;
}

/** From device pixels to CSS pixels, and what a GPU slot needs to know. */
export interface StageView {
  x: number;
  y: number;
  base: Mat2D;
  width: number;
  height: number;
  frameRate: number;
}

export type Stage = ReturnType<typeof createStage>;

/** CSS's names for the blend modes, in the schema's order. */
const BLENDS = ['', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];

/** A canvas that the wasm can draw on with this device. */
export function targetOf(canvas: HTMLCanvasElement, device: GpuDevice): Target {
  const context = canvas.getContext('webgpu') as any;
  if (!context) throw new Error('This canvas already has another kind of context (2d or webgl), so WebGPU can\'t draw on it.');
  context.configure({ device, format: canvasFormat(), alphaMode: 'premultiplied' });
  return { canvas, context };
}

/** The file's slots with nowhere to go, for a player that draws on one canvas. */
export function unhostedSlots(core: Core): PlayerSlot[] {
  const slots: PlayerSlot[] = [];
  const part: StageCalls['part'] = (kind, _, name, path, width, height) => {
    if (kind === Kind.Slot || kind === Kind.Gpu) slots.push({ kind: kind === Kind.Gpu ? 'gpu' : 'element', name, path, width, height, element: null });
  };
  core.openStage({ part, run() {}, place() {} }, false);
  return slots;
}

export function createStage(host: HTMLElement, core: Core, report: GpuErrorHandler) {
  const doc = host.ownerDocument;
  const before = { position: host.style.position, overflow: host.style.overflow, isolation: host.style.isolation };
  if (!host.style.position && (doc.defaultView?.getComputedStyle(host).position ?? 'static') === 'static') host.style.position = 'relative';
  host.style.overflow = 'hidden';
  host.style.isolation = 'isolate';

  const parts: Part[] = [];
  const added: HTMLElement[] = [];
  const canvases: HTMLCanvasElement[] = [];
  const surfaces: HTMLCanvasElement[] = [];
  const slots: PlayerSlot[] = [];
  let view: StageView = { x: 1, y: 1, base: new Mat2D(), width: 1, height: 1, frameRate: 1 };

  const make = <T extends HTMLElement>(el: T, css: string): T => {
    el.style.cssText = `position:absolute;left:0;top:0;margin:0;${css}`;
    return el;
  };
  // Canvases ignore the pointer, so clicks reach the slot content below them.
  const makeCanvas = (css = '') => {
    const canvas = make(doc.createElement('canvas'), `width:100%;height:100%;display:block;pointer-events:none${css}`);
    surfaces.push(canvas);
    return canvas;
  };

  const build = (kind: Kind, depth: number, path: string, width: number, height: number, blend: number): HTMLElement => {
    if (kind === Kind.Run) {
      const canvas = makeCanvas();
      canvases.push(canvas);
      return canvas;
    }
    if (kind === Kind.Gpu) return makeCanvas(';visibility:hidden');
    // Inside a group, which lets the pointer through, a box has to ask for it back.
    if (kind === Kind.Slot) return make(doc.createElement('div'), `width:${width}px;height:${height}px;transform-origin:0 0;visibility:hidden${depth ? ';pointer-events:auto' : ''}`);
    // A group isolates what is inside, as a precomp does, and takes its opacity, blend mode and clip.
    const element = make(doc.createElement('div'), 'width:100%;height:100%;isolation:isolate;pointer-events:none;visibility:hidden');
    element.style.mixBlendMode = BLENDS[blend] ?? '';
    element.dataset.yggGroup = path;
    return element;
  };

  const calls: StageCalls = {
    part(kind, parent, name, path, width, height, blend) {
      const depth = parent < 0 ? 0 : parts[parent].depth + 1;
      const element = build(kind, depth, path, width, height, blend);
      const part: Part = { kind, element, depth };
      parts.push(part);
      if (parent < 0) added.push(element);
      (parent < 0 ? host : parts[parent].element).appendChild(element);
      if (kind !== Kind.Slot && kind !== Kind.Gpu) return;
      element.dataset.yggSlot = path;
      const slot: PlayerSlot = { kind: kind === Kind.Gpu ? 'gpu' : 'element', name, path, width, height, element: kind === Kind.Gpu ? null : element };
      slots.push(slot);
      if (kind === Kind.Gpu) part.surface = new GpuSurface(element as HTMLCanvasElement, slot, report);
    },
    run(number, shown, order) {
      const { element, target } = parts[number];
      element.style.visibility = shown ? '' : 'hidden';
      if (order >= 0) element.style.zIndex = String(order);
      core.setTarget(target!);
    },
    place(number, shown, order, opacity, numbers) {
      const { kind, element, surface } = parts[number];
      if (order >= 0) element.style.zIndex = String(order);
      if (surface) shown &&= surface.ready;
      // Hidden, never removed: the page's content keeps its state while the layer is out.
      element.style.visibility = shown ? '' : 'hidden';
      if (!shown) return;
      element.style.opacity = String(opacity);
      const { x, y } = view;
      if (surface) {
        const [frame] = numbers;
        const camera = numbers.length > 17 ? { view: [...numbers.subarray(17, 33)], zoom: numbers[33], cx: numbers[34], cy: numbers[35] } : null;
        surface.render({
          frame,
          time: frame / view.frameRate,
          model: toGpu([...numbers.subarray(1, 17)]),
          view: toGpu(camera?.view ?? IDENTITY4),
          projection: gpuProjection(view.base, view.width, view.height, camera),
        });
      } else if (kind === Kind.Group) {
        const corners = Array.from({ length: numbers.length / 2 }, (_, i) => `${numbers[2 * i] * x}px ${numbers[2 * i + 1] * y}px`);
        element.style.clipPath = corners.length ? `polygon(${corners.join(',')})` : '';
      } else if (numbers.length === 6) {
        const [a, b, c, d, e, f] = numbers;
        element.style.transform = `matrix(${a * x},${b * y},${c * x},${d * y},${e * x},${f * y})`;
      } else {
        const h = numbers;
        element.style.transform = `matrix3d(${[h[0] * x, h[3] * y, 0, h[6], h[1] * x, h[4] * y, 0, h[7], 0, 0, 1, 0, h[2] * x, h[5] * y, 0, h[8]].join(',')})`;
      }
    },
  };
  /** Gives each canvas that the wasm draws on to its device. */
  const aim = () => {
    for (const it of parts) if (it.kind === Kind.Run) it.target = targetOf(it.element as HTMLCanvasElement, core.device);
    // All of them have the same size, and the wasm asks for that before it says which it draws on.
    core.setTarget(parts.find((it) => it.target)?.target ?? targetOf(canvases[0], core.device));
  };
  core.openStage(calls, true);
  if (canvases.length === 0) {
    // Nothing draws, but a player always has a canvas.
    const canvas = makeCanvas();
    canvases.push(canvas);
    host.prepend(canvas);
    added.push(canvas);
  }
  aim();
  const gpus = parts.flatMap((it) => it.surface ?? []);

  return {
    /** Those that the wasm draws on, the lowest first. There is always at least one. */
    canvases,
    /** Every canvas, GPU slots' too: they all take the stage's size. */
    surfaces,
    /** The lowest first. */
    slots,
    setView: (next: StageView) => void (view = next),
    /** Returns whether any GPU slot has something to draw, and so needs a device. */
    setGpu(content: Record<string, GpuSlotContent> | null, device: GpuDevice | null): boolean {
      let isWanted = false;
      for (const gpu of gpus) {
        const fill = content?.[gpu.slot.path] ?? content?.[gpu.slot.name] ?? null;
        isWanted ||= !!fill;
        gpu.set(fill, device);
        if (!gpu.ready) gpu.canvas.style.visibility = 'hidden';
      }
      return isWanted;
    },
    /** Goes on with another instance of the wasm. The elements stay the same. */
    connect(next: Core) {
      core = next;
      core.openStage({ ...calls, part() {} }, true);
      aim();
    },
    destroy() {
      for (const gpu of gpus) gpu.release();
      for (const el of added) el.remove();
      Object.assign(host.style, before);
    },
  };
}

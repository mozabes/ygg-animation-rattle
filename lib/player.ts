/**
 * The player: ygg-animation's API, over the Rattle one. ygg-animation's own controller, element and React
 * component are built on this file in place of its `player.ts` (see `scripts/package.mjs`).
 */
import { inflate } from '../../ygg-animation/src/codec.js';
import { AudioTrack } from '../../ygg-animation/src/player/audio.js';
import type { Overrides } from '../../ygg-animation/src/player/bindings.js';
import { sharedGpuDevice, type GpuDevice, type GpuErrorHandler, type GpuSlotContent } from '../../ygg-animation/src/player/gpu.js';
import type { ImageInput, ImageSources } from '../../ygg-animation/src/player/images.js';
import { Mat2D } from '../../ygg-animation/src/player/matrix.js';
import { deserialize } from '../../ygg-animation/src/player/player.js';
import type { PlayerSlot } from '../../ygg-animation/src/player/stage.js';
import { embeddedFonts } from '../../ygg-animation/src/player/text.js';
import { Feature, type AnimationT } from '../../ygg-animation/src/schema/ygg-animation.js';
import { createCore, loadModule, type Core } from './core.js';
import { createDriver, type Driver } from './driver.js';
import { createPictures } from './pictures.js';
import { createStage, targetOf, unhostedSlots } from './stage.js';

export type { ImageInput, PlayerSlot };
/** A `GPUTexture`. */
export type GpuTextureInput = { readonly width: number; readonly height: number; createView(): unknown };

// ─── Types ───────────────────────────────────────────────────────────────

export type Fit = 'contain' | 'cover' | 'fill' | 'none';

export interface PlayerOptions extends ImageSources {
  /** Start playing as soon as the player is made. Default false. */
  autoplay?: boolean;
  /** true loops forever, false plays once, a number plays that many times. Default true. */
  loop?: boolean | number;
  /** Loudness of the file's sound, 0 to 1. Default 1. */
  volume?: number;
  /** Play without sound. Default false. A browser may block sound until the person clicks: see `soundAllowed`. */
  muted?: boolean;
  /** Playback rate (it changes the pitch of sound). Default 1. */
  speed?: number;
  /** 1 forwards, -1 backwards. Default 1. */
  direction?: 1 | -1;
  /** Play only frames [start, end). Default: the whole animation. */
  segment?: [number, number] | null;
  /** Canvas pixels per CSS pixel. Default: the display's. */
  dpr?: number;
  /** How the animation fits its box. Default 'contain'. */
  fit?: Fit;
  /** Draw between frames, for smooth motion at any display rate (true), or whole frames only (false). Default true. */
  subframes?: boolean;
  /** Property overrides: layer id (or name) -> property path -> value, or a function of the value it would have had. */
  overrides?: Overrides;
  /** Run the file's expressions (they are JavaScript: only for files you trust). Default true. */
  expressions?: boolean;
  /** For the same options as ygg-animation's. It does nothing here: what stays the same is always kept. */
  cache?: 'exact' | 'fast' | false;
  /** WebGPU drawing for the file's GPU slots, by slot path or name. The player must have been given an element. */
  gpu?: Record<string, GpuSlotContent> | null;
  /** Draw with this device instead of the page's shared one. */
  gpuDevice?: GpuDevice;
  /** A GPU slot can't be drawn, or the player lost its device and got no other. Default: logged. */
  onGpuError?: GpuErrorHandler;
}

export interface YggPlayer {
  /** The canvas drawn on. When the player was given an element, the lowest canvas that it made there. */
  canvas: HTMLCanvasElement;
  /** The file's slots, including those inside precomps, the lowest first. Put content in a slot's `element`. */
  readonly slots: readonly PlayerSlot[];
  /** Does the file have any sound? */
  readonly hasAudio: boolean;
  volume: number;
  muted: boolean;
  /** False while the browser is blocking sound. Calling `play()` or setting `muted` to false from a click lets it through. */
  readonly soundAllowed: boolean;
  /** Resolves once pictures, sound and the file's fonts have loaded (the first frames are drawn without them). */
  ready: Promise<void>;
  play(): void;
  pause(): void;
  /** Pause and go back to the start of the segment. */
  stop(): void;
  /** Go to a frame. It may be between two whole ones. */
  seek(frame: number): void;
  /** While paused, show a frame without moving the playhead. */
  showPoster(frame: number): void;
  setSegment(segment: [number, number] | null): void;
  /** The file's named ranges, in frames. */
  readonly markers: { name: string; time: number; duration: number }[];
  /** Play a named range from its start. Returns false if there is none. */
  playMarker(name: string): boolean;
  /** A property's value now (or at `frame`), with expressions and overrides. Undefined if there is no such layer or path. */
  read(layer: string, path: string, frame?: number): unknown;
  /** Replace what draws the GPU slots (null: nothing) and redraw. Resolves once they can draw. */
  setGpuSlots(content: Record<string, GpuSlotContent> | null): Promise<void>;
  /** Replace the property overrides (null: none) and redraw. */
  setOverrides(overrides: Overrides | null): void;
  /** Show `source` for the image `id` (null: the file's own picture) and redraw. Give a canvas again when it has changed. */
  setImage(id: string, source: ImageInput | null): Promise<void>;
  /**
   * Show a texture of `options.gpuDevice` for the image `id` (null: the file's own picture). It is copied on the GPU, which takes
   * no time to speak of, and it is seen from the next frame that is drawn. It needs `TEXTURE_BINDING`.
   */
  setTexture(id: string, texture: GpuTextureInput | null): void;
  /** Ids of the file's images. */
  readonly imageIds: string[];
  /** Measure the canvas again and redraw (done by itself when its size changes). */
  resize(): void;
  destroy(): void;
  speed: number;
  direction: 1 | -1;
  loop: boolean | number;
  currentFrame: number;
  /** Frames in the active segment. */
  totalFrames: number;
  frameRate: number;
  /** Seconds in the active segment. */
  duration: number;
  playing: boolean;
  /** The animation's first frame, and the one after its last. */
  readonly inPoint: number;
  readonly outPoint: number;
  onFrame?: (frame: number) => void;
  /** Each time playback wraps around. */
  onLoop?: () => void;
  /** When playback reaches the end and stops. */
  onComplete?: () => void;
}

/** A file that is read and can be played, by any number of players. */
export interface YggFile {
  readonly width: number;
  readonly height: number;
  readonly frameRate: number;
  readonly inPoint: number;
  readonly outPoint: number;
  /** The numbers of the features that it uses, as ygg-animation's `Feature` has them. */
  readonly requiredFeatures: readonly number[];
}

// ─── Files ───────────────────────────────────────────────────────────────

interface Opened {
  bytes: Uint8Array;
  module: WebAssembly.Module;
  device: GpuDevice;
  /** Already read. The first player takes it. */
  core: Core | null;
}
const opened = new WeakMap<YggFile, Opened>();

/** Whether this browser can play anything here. Where it can't, use ygg-animation's own player. */
export async function isSupported(): Promise<boolean> {
  try {
    return !!(await sharedGpuDevice());
  } catch {
    return false;
  }
}

/** Reads .yggab or .yggabz bytes, and gets the wasm and the GPU ready. */
export async function decode(data: Uint8Array): Promise<YggFile> {
  const [bytes, module, device] = await Promise.all([
    inflate(data),
    loadModule(),
    sharedGpuDevice().catch(() => { throw new Error('ygg-animation-rattle needs WebGPU, and this browser has none. Ask isSupported() first, and use ygg-animation there.'); }),
  ]);
  const core = createCore(module, device, bytes);
  const { width, height, frameRate, inPoint, outPoint, features } = core.facts;
  const file: YggFile = Object.freeze({ width, height, frameRate, inPoint, outPoint, requiredFeatures: features });
  opened.set(file, { bytes, module, device, core });
  return file;
}

/**
 * Plays bytes on a canvas, or in an empty element, for a file with slots: the player then makes its own canvases
 * and slot boxes inside it (see `YggPlayer.slots`). On a canvas, slots draw nothing.
 */
export async function createPlayer(target: HTMLElement, data: Uint8Array, options: PlayerOptions = {}): Promise<YggPlayer> {
  return createPlayerFromAnimation(target, await decode(data), options);
}

// ─── The player ──────────────────────────────────────────────────────────

export function createPlayerFromAnimation(target: HTMLElement, file: YggFile, options: PlayerOptions = {}): YggPlayer {
  const source = opened.get(file);
  if (!source) throw new Error('This is not a file from ygg-animation-rattle\'s decode(bytes)');
  const { bytes, module } = source;
  let device: GpuDevice = options.gpuDevice ?? source.device;
  const isFirst = source.core?.device === device;
  let core: Core = isFirst ? source.core! : createCore(module, device, bytes);
  if (isFirst) source.core = null;

  const { facts } = core;
  const onGpuError: GpuErrorHandler =
    options.onGpuError ?? ((e, slot) => console.warn(`ygg-animation-rattle: ${slot ? `GPU slot "${slot.path}": ` : ''}${e.message}`));
  const stage = 'getContext' in target ? null : createStage(target, core, onGpuError);
  const canvas = stage ? stage.canvases[0] : (target as HTMLCanvasElement);
  if (!stage) core.setTarget(targetOf(canvas, device));
  core.prepare();

  const pictures = createPictures(core, options, () => draw());
  // Expressions, overrides, sound and `read` use the file as JavaScript knows it. Most files need none of them.
  let decoded: AnimationT | null = null;
  const animation = () => (decoded ??= deserialize(bytes));
  let driver: Driver | null = null;
  const drive = () => (driver ??= createDriver(animation(), core, options.expressions !== false));
  if (options.expressions !== false && facts.features.includes(Feature.Expressions)) drive();
  if (options.overrides) drive().setOverrides(options.overrides);

  const fit = options.fit ?? 'contain';
  const subframes = options.subframes ?? true;
  let gpuContent = options.gpu ?? null;
  let base = new Mat2D();
  let [width, height] = [0, 0];
  let segment: [number, number] = options.segment ?? [facts.inPoint, facts.outPoint];
  let rafId = 0;
  let lastTime = 0;
  /** Times through so far. They are kept over a pause, so `loop: 3` is three whatever interrupts it. */
  let plays = 0;
  /** The frame shown instead of the playhead's, until something plays or seeks. */
  let poster: number | null = null;
  let isDestroyed = false;
  /** Between losing a device and having another, nothing is drawn. */
  let isLost = false;

  // If the page hasn't sized the canvas, show it at the animation's own size. An element that the page gave no
  // size to takes the animation's shape, and its width if it has none.
  if (stage) {
    if (!target.clientHeight && !target.style.height) target.style.aspectRatio = `${facts.width} / ${facts.height}`;
    if (!target.clientWidth && !target.style.width) target.style.width = `${facts.width}px`;
  } else if (!canvas.style.width && !canvas.style.height && !canvas.getAttribute('width')) {
    canvas.style.width = `${facts.width}px`;
    canvas.style.height = `${facts.height}px`;
  }

  const fonts = embeddedFonts({ fonts: facts.fonts.map((it, i) => ({ ...it, data: core.data('font', i) })) } as unknown as AnimationT);
  const loaded = Promise.all([pictures.load(), fonts]).then(([hasPictures]) => {
    if (isDestroyed || !(fonts || hasPictures)) return;
    if (fonts) core.forget(); // Text was drawn in another font.
    draw();
  });

  const audio = facts.sounds > 0 ? new AudioTrack(animation(), options.imageBase) : null;
  let volume = options.volume ?? 1;
  let muted = options.muted ?? false;
  if (audio) [audio.volume, audio.muted] = [volume, muted];
  // No frames are drawn in a hidden tab, so the sound would run on without the picture.
  const tabHidden = () => document.hidden && audio?.silence();
  if (audio) document.addEventListener('visibilitychange', tabHidden);

  // A font that the page loads changes the text that the browser draws.
  const pageFonts = facts.features.includes(Feature.Text) ? (document.fonts as FontFaceSet & { readonly size: number }) : undefined;
  let fontCount = pageFonts?.size ?? 0;
  const fontsArrived = () => {
    core.forget();
    draw();
  };
  pageFonts?.addEventListener('loadingdone', fontsArrived);

  /** A lost device takes everything on it along: start again on a new one, unless it was destroyed on purpose. */
  function watch(it: GpuDevice) {
    void it.lost.then(async (info: { reason: string; message: string }) => {
      if (isDestroyed || device !== it) return;
      isLost = true;
      stage?.setGpu(null, null);
      if (info.reason === 'destroyed' || options.gpuDevice) return onGpuError(new Error(`the WebGPU device is gone: ${info.message || info.reason}`), null);
      try {
        const next = await sharedGpuDevice();
        if (isDestroyed) return;
        const made = createCore(module, next, bytes);
        core.close();
        [core, device] = [made, next];
        if (stage) stage.connect(core);
        else core.setTarget(targetOf(canvas, device));
        core.prepare();
        pictures.connect(core);
        driver?.connect(core);
        isLost = false;
        stage?.setGpu(gpuContent, device);
        width = 0;
        measure();
        draw();
        watch(next);
      } catch (e) {
        if (!isDestroyed) onGpuError(e as Error, null);
      }
    });
  }
  watch(device);
  stage?.setGpu(gpuContent, device);

  const player: YggPlayer = {
    canvas,
    slots: stage?.slots ?? unhostedSlots(core),
    ready: audio ? Promise.all([loaded, audio.ready]).then(() => {}) : loaded,
    hasAudio: !!audio,
    get volume() {
      return volume;
    },
    set volume(v) {
      volume = v;
      if (!audio) return;
      audio.volume = v;
      if (player.playing) audio.wake();
    },
    get muted() {
      return muted;
    },
    set muted(m) {
      muted = m;
      if (!audio) return;
      audio.muted = m;
      if (!m && player.playing) audio.wake();
    },
    get soundAllowed() {
      return audio?.allowed ?? false;
    },
    speed: options.speed ?? 1,
    direction: options.direction ?? 1,
    loop: options.loop ?? true,
    currentFrame: segment[0],
    totalFrames: segment[1] - segment[0],
    frameRate: facts.frameRate,
    duration: (segment[1] - segment[0]) / facts.frameRate,
    playing: false,
    inPoint: facts.inPoint,
    outPoint: facts.outPoint,

    play() {
      if (player.playing || isDestroyed) return;
      // Start over if playback had finished.
      const [a, b] = segment;
      if (player.direction > 0 && player.currentFrame >= b - 1e-6) player.currentFrame = a;
      if (player.direction < 0 && player.currentFrame <= a + 1e-6) player.currentFrame = b;
      player.playing = true;
      poster = null;
      audio?.wake();
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    },

    pause() {
      player.playing = false;
      cancelAnimationFrame(rafId);
      audio?.sleep();
    },

    stop() {
      player.pause();
      poster = null;
      plays = 0;
      player.currentFrame = player.direction > 0 ? segment[0] : segment[1];
      draw();
    },

    showPoster(frame) {
      if (player.playing) return;
      poster = Math.max(segment[0], Math.min(segment[1], frame));
      draw();
    },

    seek(frame) {
      poster = null;
      player.currentFrame = Math.max(segment[0], Math.min(segment[1], frame));
      draw();
      player.onFrame?.(player.currentFrame);
    },

    read(key, path, frame) {
      if (isDestroyed) return undefined;
      const { bindings, layers } = drive();
      const layer = layers.find((it) => it.id === key) ?? layers.find((it) => it.name === key);
      return layer && bindings.read(layer, path, frame ?? player.currentFrame);
    },

    setImage: pictures.set,
    setTexture(id, texture) {
      if (!isDestroyed && !isLost) pictures.setTexture(id, texture);
    },
    imageIds: pictures.ids,

    async setGpuSlots(content) {
      gpuContent = content;
      if (isDestroyed || isLost) return;
      stage?.setGpu(content, device);
      draw();
    },

    setOverrides(overrides) {
      if (isDestroyed || (!overrides && !driver)) return;
      drive().setOverrides(overrides);
      draw();
    },

    setSegment(next) {
      segment = next ?? [facts.inPoint, facts.outPoint];
      poster = null;
      plays = 0;
      player.totalFrames = segment[1] - segment[0];
      player.duration = player.totalFrames / facts.frameRate;
      player.currentFrame = Math.max(segment[0], Math.min(segment[1], player.currentFrame));
      draw();
    },

    markers: facts.markers,

    playMarker(name) {
      const m = player.markers.find((it) => it.name === name);
      if (!m) return false;
      player.pause();
      player.setSegment([m.time, m.duration > 0 ? m.time + m.duration : facts.outPoint]);
      player.seek(player.direction > 0 ? segment[0] : segment[1]);
      player.play();
      return true;
    },

    resize() {
      measure();
      draw();
    },

    destroy() {
      if (isDestroyed) return;
      isDestroyed = true;
      player.pause();
      observer.disconnect();
      pageFonts?.removeEventListener('loadingdone', fontsArrived);
      if (audio) document.removeEventListener('visibilitychange', tabHidden);
      audio?.destroy();
      driver?.bindings.dispose();
      pictures.destroy();
      core.close();
      stage?.destroy();
    },
  };

  /** Gives the canvases as many pixels as they are shown with. Returns whether the picture would be another. */
  function measure(): boolean {
    let dpr = options.dpr ?? (window.devicePixelRatio || 1);
    const [cssW, cssH] = [target.clientWidth || facts.width, target.clientHeight || facts.height];
    // A GPU has a largest size for what it draws on.
    dpr = Math.min(dpr, device.limits.maxTextureDimension2D / Math.max(cssW, cssH));
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    let isResized = w !== width || h !== height;
    for (const it of stage?.surfaces ?? [canvas]) {
      if (it.width !== w) isResized = !!(it.width = w);
      if (it.height !== h) isResized = !!(it.height = h);
    }
    [width, height] = [w, h];
    let [sx, sy] = [w / facts.width, h / facts.height];
    if (fit === 'contain') sx = sy = Math.min(sx, sy);
    else if (fit === 'cover') sx = sy = Math.max(sx, sy);
    else if (fit === 'none') sx = sy = dpr;
    const [x, y] = [(w - facts.width * sx) / 2, (h - facts.height * sy) / 2];
    const isMoved = sx !== base.a || sy !== base.d || x !== base.e || y !== base.f;
    base = new Mat2D(sx, 0, 0, sy, x, y);
    core.setView(sx, sy, x, y);
    stage?.setView({ x: cssW / w, y: cssH / h, base, width: w, height: h, frameRate: facts.frameRate });
    return isResized || isMoved;
  }

  function draw() {
    if (isDestroyed || isLost) return;
    // The end of a segment isn't in it, as the out point isn't: showing it shows the last frame before it.
    const end = facts.outPoint - 1e-4;
    const f = Math.max(Math.min(segment[0], end), Math.min(poster ?? player.currentFrame, segment[1] - 1e-4, end));
    // A font face that is added when it is already loaded fires no event.
    if (pageFonts && pageFonts.size !== fontCount) {
      fontCount = pageFonts.size;
      core.forget();
    }
    core.draw(subframes ? f : Math.floor(f));
  }

  function tick(now: number) {
    if (!player.playing) return;
    // A frame's time is when the frame began, which can be before `play()` was called.
    const passed = Math.max(0, Math.min(0.25, (now - lastTime) / 1000));
    lastTime = now;
    const [a, b] = segment;
    const length = b - a;
    let f = player.currentFrame + passed * facts.frameRate * player.speed * player.direction;
    let isFinished = false;
    if (length > 0 && (f >= b || f < a)) {
      plays += 1;
      // Read now, so that changing `loop` while it plays counts.
      if (plays < (typeof player.loop === 'number' ? player.loop : player.loop ? Infinity : 1)) {
        f = a + ((((f - a) % length) + length) % length);
        player.onLoop?.();
      } else {
        f = player.direction > 0 ? b : a;
        isFinished = true;
        plays = 0;
      }
    }
    player.currentFrame = f;
    draw();
    if (!isFinished) audio?.sync(f, player.speed * player.direction, driver?.bindings);
    player.onFrame?.(f);
    if (isFinished) {
      player.pause();
      player.onComplete?.();
    } else if (player.playing) rafId = requestAnimationFrame(tick);
  }

  // The observer also reports when it starts watching: draw only if the size really changed.
  const observer = new ResizeObserver(() => !isDestroyed && measure() && draw());
  observer.observe(target);

  measure();
  draw();
  if (options.autoplay) player.play();
  return player;
}

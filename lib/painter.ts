/** Draws files that are made while the page runs, each only for a moment, such as the drawings of an editor. */
import type { GpuDevice } from '../../ygg-animation/src/player/gpu.js';
import { createCore, loadModule, type Core } from './core.js';
import type { GpuTextureInput } from './player.js';

export interface Painter {
  /**
   * Draws a frame of a `.yggab` file over all of a texture, which has the format of `navigator.gpu.getPreferredCanvasFormat()`.
   * It keeps its pipelines, and surfaces of the texture's size, so use another painter for another size.
   * The file has no pictures, fonts, expressions or slots.
   */
  draw(texture: GpuTextureInput, file: Uint8Array, frame?: number): void;
  destroy(): void;
}

export async function createPainter(device: GpuDevice): Promise<Painter> {
  const module = await loadModule();
  let core: Core | null = null;
  return {
    draw(texture, file, frame = 0) {
      if (core) core.change(file);
      else core = createCore(module, device, file);
      core.setTarget({ canvas: texture, context: { getCurrentTexture: () => texture } });
      core.prepare();
      core.draw(frame);
    },
    destroy() {
      core?.close();
      core = null;
    },
  };
}

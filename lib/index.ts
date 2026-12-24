/** ygg-animation files, played by Rattle: compiled to wasm, drawing with WebGPU. The API is ygg-animation's. */
export { createPlayer, createPlayerFromAnimation, decode, isSupported } from './player.js';
export { createPainter, type Painter } from './painter.js';
export type { Fit, GpuTextureInput, ImageInput, PlayerOptions, PlayerSlot, YggFile, YggPlayer } from './player.js';
export { setWasmUrl } from './core.js';
export { shaderSlot, sharedGpuDevice, SHADER_PRELUDE } from '../../ygg-animation/src/player/gpu.js';
export type { GpuDevice, GpuDraw, GpuSlotContent, GpuSlotFrame, GpuSlotSetup, ShaderSlotOptions } from '../../ygg-animation/src/player/gpu.js';
export type { LayerOverrides, Overrides, OverrideValue } from '../../ygg-animation/src/player/bindings.js';

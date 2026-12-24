/** A texture of the page as a picture: a copy of it, and smaller ones, all made on the GPU. */
import type { GpuDevice } from '../../ygg-animation/src/player/gpu.js';

const SHADER = /* wgsl */ `
@group(0) @binding(0) var its: texture_2d<f32>;
@group(0) @binding(1) var smooth_: sampler;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f };
@vertex fn whole(@builtin(vertex_index) i: u32) -> Out {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Out(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}
@fragment fn copy(in: Out) -> @location(0) vec4f { return textureSampleLevel(its, smooth_, in.uv, 0.0); }`;

const FORMAT = 'rgba8unorm';
/** `GPUTextureUsage`'s RENDER_ATTACHMENT and TEXTURE_BINDING. */
const [DRAWN, READ] = [0x10, 0x04];
const made = new WeakMap<object, { pipeline: any; sampler: any }>();

function toolsOf(device: any) {
  let it = made.get(device);
  if (!it) {
    const module = device.createShaderModule({ code: SHADER });
    it = {
      pipeline: device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'whole' }, fragment: { module, entryPoint: 'copy', targets: [{ format: FORMAT }] } }),
      sampler: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
    };
    made.set(device, it);
  }
  return it;
}

/** Room for a picture of this size, and for copies that are each half as large, down to one pixel. */
export function openLevels(device: GpuDevice, width: number, height: number) {
  const levels: any[] = [];
  for (;;) {
    levels.push((device as any).createTexture({ size: [width, height], format: FORMAT, usage: DRAWN | READ }));
    if (width < 2 || height < 2) return levels;
    [width, height] = [Math.round(width / 2), Math.round(height / 2)];
  }
}

/** Copies `source` into the first level, and each level into the next. */
export function fillLevels(device: any, source: any, levels: any[]): void {
  const { pipeline, sampler } = toolsOf(device);
  const encoder = device.createCommandEncoder();
  let from = source;
  for (const to of levels) {
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: to.createView(), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: from.createView() }, { binding: 1, resource: sampler }] }));
    pass.draw(3);
    pass.end();
    from = to;
  }
  device.queue.submit([encoder.finish()]);
}

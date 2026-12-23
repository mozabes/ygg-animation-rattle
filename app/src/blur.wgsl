// Layer filters (src/player/filters.ts): a one-axis Gaussian blur on premultiplied pixels (outside the layer is
// transparent), run once per axis; and a drop shadow's source, the layer's alpha in one colour, moved.

struct Params {
    dir: vec2<f32>,     // (1, 0) or (0, 1) for a blur
    sigma: f32,
    mode: f32,          // 0 blur, 1 shadow source
    color: vec4<f32>,   // shadow colour, premultiplied
    offset: vec2<f32>,  // shadow offset in pixels
    target_at: vec2<f32>, // where the target is in its texture, which others may share
    source: vec4<f32>,  // where the source is in `src`, and its size
};
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;

@vertex
fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let x = f32((i << 1u) & 2u);
    let y = f32(i & 2u);
    return vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}

fn load(p: vec2<i32>) -> vec4<f32> {
    let size = vec2<i32>(params.source.zw);
    if (p.x < 0 || p.y < 0 || p.x >= size.x || p.y >= size.y) { return vec4<f32>(0.0); }
    return textureLoad(src, p + vec2<i32>(params.source.xy), 0);
}

@fragment
fn fragment(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let own = pos.xy - params.target_at;
    let p = vec2<i32>(floor(own));
    if (params.mode > 0.5) {
        return params.color * load(p - vec2<i32>(round(params.offset))).a;
    }
    let r = i32(ceil(3.0 * params.sigma));
    let d = vec2<i32>(params.dir);
    let scale = -1.0 / (2.0 * params.sigma * params.sigma);
    var sum = load(p);
    var total = 1.0;
    let size = vec2<i32>(params.source.zw);
    // Far from the edges, the sampler mixes two pixels by their weights.
    let near = p - d * (r + 1);
    let far = p + d * (r + 1);
    if (all(near >= vec2<i32>(0)) && all(far < size)) {
        let at = own + params.source.xy;
        let all_of_it = vec2<f32>(textureDimensions(src));
        for (var k = 1; k <= r; k += 2) {
            let a = exp(f32(k * k) * scale);
            let b = select(0.0, exp(f32((k + 1) * (k + 1)) * scale), k < r);
            let w = a + b;
            let step = params.dir * (f32(k) + b / w);
            sum += w * (textureSampleLevel(src, samp, (at + step) / all_of_it, 0.0) + textureSampleLevel(src, samp, (at - step) / all_of_it, 0.0));
            total += 2.0 * w;
        }
        return sum / total;
    }
    for (var k = 1; k <= r; k++) {
        let w = exp(f32(k * k) * scale);
        sum += w * (load(p + d * k) + load(p - d * k));
        total += 2.0 * w;
    }
    return sum / total;
}

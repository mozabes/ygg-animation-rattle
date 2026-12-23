// Fills: a polygon in device pixels is stencilled (even-odd or non-zero), then a covering quad
// draws the paint where the stencil is set. Paint is solid, a linear gradient, or a two-point
// radial gradient read from a ramp texture.

struct Draw {
    inv_ab: vec4<f32>,   // premultiplied solid colour, or inverse transform a, b, c, d (device pixel -> paint space)
    inv_ef: vec4<f32>,   // e, f, kind (0 solid, 1 linear, 2 radial), ramp row
    grad: vec4<f32>,     // linear: from.xy, to.xy; radial: focal.xy, centre.xy
    radius: f32,         // radial
    alpha: f32,
    at: i32,             // where the surface is in the picture, x and y in 16 bits each
    size: u32,           // its width and height, the same way
};

// One entry per shape of the batch; each polygon says which one it belongs to, so a run of shapes
// needs no rebinding and convex ones share a single draw call.
@group(0) @binding(0) var<storage, read> draws: array<Draw>;
@group(0) @binding(1) var ramp_sampler: sampler;
@group(0) @binding(2) var ramp: texture_2d<f32>;

// A corner of a polygon: `at` counts from 1. Before the first is a head, whose x is the number of the shape.
struct Corner { x: u32, y: u32, at: u32 };
const HEAD = 0xffffffffu;
@group(0) @binding(3) var<storage, read> corners: array<Corner>;

struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) px: vec2<f32>,
    @location(1) @interpolate(flat) index: u32,
};

@vertex
fn vertex(@builtin(vertex_index) i: u32) -> VsOut {
    var o: VsOut;
    // The triangle of this corner, the next one and the polygon's first. The ones that aren't there have no area.
    let own = i / 3u;
    let at = corners[own].at;
    if (at == HEAD || at < 2u || corners[own + 1u].at != at + 1u) {
        o.pos = vec4<f32>(0.0, 0.0, 0.0, 1.0);
        return o;
    }
    let index = corners[own - at].x;
    let draw = draws[index];
    let it = corners[select(own + i % 3u - 1u, own - at + 1u, i % 3u == 0u)];
    let p = vec2<f32>(bitcast<f32>(it.x), bitcast<f32>(it.y));
    o.index = index;
    o.pos = vec4<f32>((p.x - f32(extractBits(draw.at, 0u, 16u))) / f32(draw.size & 0xffffu) * 2.0 - 1.0, 1.0 - (p.y - f32(draw.at >> 16u)) / f32(draw.size >> 16u) * 2.0, 0.0, 1.0);
    o.px = p;
    return o;
}

@fragment
fn fragment(in: VsOut) -> @location(0) vec4<f32> {
    let draw = draws[in.index];
    let kind = draw.inv_ef.z;
    if (kind < 0.5) {
        return draw.inv_ab;
    }
    let p = vec2<f32>(
        draw.inv_ab.x * in.px.x + draw.inv_ab.z * in.px.y + draw.inv_ef.x,
        draw.inv_ab.y * in.px.x + draw.inv_ab.w * in.px.y + draw.inv_ef.y,
    );
    var t = 0.0;
    if (kind < 1.5) {
        let a = draw.grad.xy;
        let d = draw.grad.zw - a;
        let len2 = dot(d, d);
        if (len2 > 0.0) {
            t = dot(p - a, d) / len2;
        }
    } else {
        let f = draw.grad.xy;
        let d = draw.grad.zw - f;
        let e = p - f;
        let r = draw.radius;
        let a = dot(d, d) - r * r;
        let ed = dot(e, d);
        let disc = max(ed * ed - a * dot(e, e), 0.0);
        if (abs(a) > 1e-9) {
            t = (ed - sqrt(disc)) / a;
        }
    }
    t = clamp(t, 0.0, 1.0);
    let rows = f32(textureDimensions(ramp).y);
    let c = textureSampleLevel(ramp, ramp_sampler, vec2<f32>(t * (255.0 / 256.0) + 0.5 / 256.0, (draw.inv_ef.w + 0.5) / rows), 0.0);
    let a = c.a * draw.alpha;
    return vec4<f32>(c.rgb * a, a);
}

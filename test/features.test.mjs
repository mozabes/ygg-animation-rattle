// What no sample has: slots, overrides, text in the browser's fonts, swapped pictures, grown masks,
// sound, and a GPU that goes away. The package plays small files made here, below the TypeScript
// player playing the same one, and both are photographed.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { openPage } from "../scripts/browser.mjs";

const [W, H] = [400, 300];
let its;
before(async () => {
  its = await openPage();
  await its.page.setViewport({ width: 420, height: 640 });
  await its.page.evaluate(async (w, h) => {
    // Devices whose loss can be acted out.
    const ask = GPUAdapter.prototype.requestDevice;
    window.lose = [];
    GPUAdapter.prototype.requestDevice = async function (...all) {
      const device = await ask.apply(this, all);
      const lost = new Promise((done) => window.lose.push(() => { done({ reason: "unknown", message: "a test" }); device.destroy(); }));
      Object.defineProperty(device, "lost", { value: lost });
      return device;
    };
    const mine = await import("/ygg-animation-rattle/dist/index.js");
    const other = await import("/ygg-animation/dist/index.js");
    window.mine = mine;
    window.other = other;
    document.body.style.margin = 0;
    window.boxes = ["a", "b"].map((_, i) => {
      const box = document.body.appendChild(document.createElement("div"));
      box.style.cssText = `position:absolute;left:0;top:${i * (h + 20)}px;width:${w}px;height:${h}px;background:#777`;
      return box;
    });
    window.players = [];
    const RED = "#e8452c";
    window.fill = () => Object.assign(document.createElement("div"), { style: `width:100%;height:100%;background:${RED}` });
    /** Two players: ours of the first document, and the other of the second. */
    window.show = async (ours, theirs = ours, options = {}, itsOptions = options) => {
      for (const it of window.players.splice(0)) it.destroy();
      const surfaces = window.boxes.map((box, i) => {
        const el = document.createElement(i === 0 && options.slotted ? "div" : "canvas");
        el.style.cssText = `display:block;width:${w}px;height:${h}px`;
        box.replaceChildren(el);
        return el;
      });
      const revive = (o) => ({ ...o, ...(o.overrides && { overrides: Function(`return ${o.overrides}`)() }) });
      const bytes = other.packAnimation(other.parseYgga(ours));
      window.players.push(await mine.createPlayer(surfaces[0], bytes, { dpr: 1, loop: false, ...revive(options) }));
      window.players.push(other.createPlayerFromAnimation(surfaces[1], other.parseYgga(theirs), { dpr: 1, loop: false, cache: false, ...revive(itsOptions) }));
      for (const it of window.players[0].slots) it.element?.append(window.fill());
      await Promise.all(window.players.map((it) => it.ready));
    };
    window.seek = async (...frames) => {
      window.players.forEach((it, i) => it.seek(frames[i] ?? frames[0]));
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    };
  }, W, H);
});
after(() => its.close());

/** The percentage of pixels with a channel more than 48 away. */
async function difference(...frames) {
  await its.page.evaluate((all) => window.seek(...all), frames);
  const shots = await Promise.all([0, H + 20].map((y) => its.page.screenshot({ clip: { x: 0, y, width: W, height: H }, encoding: "base64" })));
  return its.page.evaluate(async (shots) => {
    const [a, b] = await Promise.all(shots.map(async (it) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${it}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    }));
    let off = 0;
    for (let i = 0; i < a.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 48)) off++;
    return (400 * off) / a.length;
  }, shots);
}

async function same(show, frames = [0, 13, 30, 45.5], limit = 0.3) {
  its.problems.length = 0;
  await its.page.evaluate((all) => window.show(...all), show);
  const off = [];
  for (const it of frames) off.push(await difference(it));
  assert.ok(off.every((it) => it <= limit), `${off.map((it) => it.toFixed(3)).join(", ")}% differs`);
  assert.deepEqual(its.problems, []);
}

const file = (layers, more) => ({ width: 200, height: 150, frameRate: 30, outPoint: 60, layers, ...more });
const under = { type: "solid", name: "under", width: 200, height: 150, color: "#101820" };
const over = { type: "solid", name: "over", width: 200, height: 16, color: "#2c6fe8", position: [0, 66] };
const turning = { keys: [{ t: 0, v: 0 }, { t: 59, v: 70 }] };
const RED = { type: "solid", color: "#e8452c" };

// ─── Slots ───────────────────────────────────────────────────────────────

const flat = (it) => file([
  over,
  { name: "card", parent: "rig", width: 80, height: 50, anchor: [40, 25], position: [20, 10], rotation: 12, outPoint: 50, opacity: { keys: [{ t: 0, v: 100 }, { t: 40, v: 60 }] }, ...it },
  { type: "null", name: "rig", skew: 10, position: { keys: [{ t: 0, v: [60, 50] }, { t: 40, v: [110, 90] }] }, rotation: turning, scale: { keys: [{ t: 0, v: [100, 100] }, { t: 40, v: [130, 90] }] } },
  under,
]);
const nested = (it) => file([
  over,
  { type: "precomp", name: "left", refId: "outer", anchor: [50, 40], position: [55, 75], clipWidth: 90, clipHeight: 66, rotation: turning, opacity: 70 },
  { type: "precomp", name: "right", refId: "outer", anchor: [50, 40], position: [145, 75], scale: [90, 110], startTime: 10, timeStretch: 1.5 },
  under,
], { precomps: [
  { id: "outer", layers: [
    { type: "precomp", name: "mid", refId: "inner", position: [10, 5], skew: 8, clipWidth: 80, clipHeight: 70, opacity: 85, outPoint: 40 },
    { type: "solid", name: "floor", width: 100, height: 80, color: "#243040" },
  ] },
  { id: "inner", layers: [
    { type: "solid", name: "dot", width: 10, height: 10, color: "#2c6fe8", position: [20, 20] },
    { name: "card", width: 60, height: 40, anchor: [30, 20], position: [40, 35], rotation: turning, ...it },
  ] },
] });
/** 3D layers that pass each other, so the slot is now in front and now behind. */
const deep = (it) => file([
  { name: "card", threeD: true, width: 70, height: 60, anchor: [35, 30], position: [100, 75], positionZ: { keys: [{ t: 0, v: -60 }, { t: 59, v: 80 }] }, rotationY: { keys: [{ t: 0, v: -30 }, { t: 59, v: 40 }] }, ...it },
  { type: "solid", name: "wall", threeD: true, width: 60, height: 90, color: "#2c6fe8", anchor: [30, 45], position: [120, 75] },
  under,
]);

for (const [name, doc] of Object.entries({ flat, nested, deep })) {
  test(`slots, ${name}: a filled box is where the solid is`, async () => {
    await same([doc({ type: "slot" }), doc(RED), { slotted: true }, {}]);
    // The check itself has to see a wrong time.
    assert.ok((await difference(13, 25)) > 0.3);
  });
}

test("slots: names, paths and elements, also on a canvas", async () => {
  const read = () => its.page.evaluate(() => window.players[0].slots.map((it) => [it.name, it.path, it.kind, it.width, it.height, !!it.element]));
  await its.page.evaluate((it) => window.show(it, it, { slotted: true }, {}), nested({ type: "slot" }));
  assert.deepEqual(await read(), [["card", "right/mid/card", "element", 60, 40, true], ["card", "left/mid/card", "element", 60, 40, true]]);
  await its.page.evaluate((it) => window.show(it), nested({ type: "slot" }));
  assert.deepEqual(await read(), [["card", "right/mid/card", "element", 60, 40, false], ["card", "left/mid/card", "element", 60, 40, false]]);
});

test("slots: elements stay, take clicks, follow a new size, and go away", async () => {
  await its.page.evaluate((it) => window.show(it, it, { slotted: true }, {}), flat({ type: "slot" }));
  const result = await its.page.evaluate(async () => {
    const [player] = window.players, { element } = player.slots[0], host = window.boxes[0].firstChild;
    const seen = () => getComputedStyle(element).visibility;
    await window.seek(5);
    const at = element.getBoundingClientRect();
    const isHit = element.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2));
    const first = seen();
    await window.seek(55); // past its out point
    const later = seen();
    await window.seek(5);
    host.style.width = "300px";
    await new Promise((done) => setTimeout(done, 100));
    const size = [...host.querySelectorAll("canvas")].map((it) => it.width);
    const isKept = player.slots[0].element === element && element.childElementCount === 1;
    player.destroy();
    return { isHit, first, later, size, isKept, left: host.childElementCount };
  });
  assert.deepEqual(result, { isHit: true, first: "visible", later: "hidden", size: [300, 300], isKept: true, left: 0 });
});

test("GPU slots draw where the solid is, in 3D too", async () => {
  for (const doc of [nested, deep]) {
    its.problems.length = 0;
    await its.page.evaluate(async (a, b) => {
      await window.show(a, b, { slotted: true }, {});
      await window.players[0].setGpuSlots({ card: window.mine.shaderSlot("@fragment fn fs(in: VertexOut) -> @location(0) vec4f { return vec4f(232.0, 69.0, 44.0, 255.0) / 255.0; }") });
    }, doc({ type: "slot", kind: "gpu" }), doc(RED));
    for (const frame of [0, 13, 30, 50]) assert.ok((await difference(frame)) <= 0.3, `frame ${frame}`);
    assert.deepEqual(its.problems, []);
  }
});

// ─── Values from outside ─────────────────────────────────────────────────

const shapes = file([
  { type: "shape", name: "dot", position: { keys: [{ t: 0, v: [50, 50] }, { t: 59, v: [150, 90] }] }, shapes: [
    { type: "group", name: "body", shapes: [{ type: "rect", name: "box", size: [50, 40] }, { type: "fill", name: "ink", color: "#ffcc00" }, { type: "stroke", name: "line", color: "#ffffff", width: 4 }] },
  ] },
  under,
]);
const overrides = {
  constant: `{ dot: { "transform.opacity": 40, "transform.rotation": 30, "shapes/body/ink.color": "#00ff66", "shapes/body/box.size": [90, 20] } }`,
  "a function": `{ dot: { "transform.position": ([x, y], { time }) => [x + 20 * Math.sin(3 * time), y - 10], "transform.rotation": (it, { frame }) => it + 3 * frame } }`,
  "one axis": `{ dot: { "transform.positionX": (x) => 200 - x, "shapes/#0/#2.width": 12 } }`,
};
for (const [name, it] of Object.entries(overrides)) {
  test(`overrides, ${name}`, () => same([shapes, shapes, { overrides: it }]));
}

test("overrides come and go, and `read` knows them", async () => {
  await its.page.evaluate((it) => window.show(it), shapes);
  assert.ok((await difference(20)) <= 0.3);
  const read = await its.page.evaluate((it) => {
    const [mine, other] = window.players;
    const before = mine.read("dot", "transform.position", 59);
    mine.setOverrides(Function(`return ${it}`)());
    return [before, mine.read("dot", "transform.opacity"), mine.read("dot", "shapes/body/box.size"), mine.read("nothing", "transform.opacity"), other.read("dot", "transform.position", 59)];
  }, overrides.constant);
  assert.deepEqual(read, [[150, 90], 40, [90, 20], null, [150, 90]]);
  assert.ok((await difference(20)) > 0.3);
  await its.page.evaluate(() => window.players[0].setOverrides(null));
  assert.ok((await difference(20)) <= 0.3);
});

test("an override that names nothing says so", async () => {
  its.problems.length = 0;
  await its.page.evaluate((it) => window.show(it, it, { overrides: `{ dot: { "transform.nothing": 1 } }` }, {}), shapes);
  assert.match(its.problems.join(), /"dot: transform.nothing" matches nothing/);
});

// ─── Text, masks and pictures ────────────────────────────────────────────

const fonts = [{ name: "sans", family: "sans-serif", style: "Regular", ascent: 75 }, { name: "bold", family: "serif", style: "Bold Italic", ascent: 75 }];
const text = (document, more) => ({ type: "text", name: "words", documents: [{ text: "Hello there", font: "sans", size: 24, fill: "#ffcc00", ...document }], position: [20, 60], ...more });
const texts = {
  plain: [text({})],
  "turned, stroked and half seen": [text({ font: "bold", size: 40, stroke: "#ffffff", strokeWidth: 2 }, { rotation: turning, opacity: 50 })],
  "in lines, centered and spaced": [text({ text: "one\nthree\nfifteen", justify: "center", tracking: 100, lineHeight: 30 }, { position: [100, 40] })],
  "in a precomp that is tilted": [{ type: "precomp", refId: "in", threeD: true, anchor: [100, 75], position: [100, 75], rotationY: 40 }],
};
for (const [name, layers] of Object.entries(texts)) {
  // Letters are all edge, and the pictures of two canvases differ there.
  test(`text in the browser's fonts, ${name}`, () => {
    const it = file([...layers, under], { fonts, precomps: [{ id: "in", layers: [text({ size: 34 })] }] });
    return same([it], undefined, name.includes("tilted") ? 1 : 0.3);
  });
}
test("text overrides", () => {
  const it = file([text({}), under], { fonts });
  return same([it, it, { overrides: `{ words: { "text.text": "Other words", "text.size": 32, "text.fill": "#00ff66" } }` }]);
});

const square = [[40, 30], [160, 30], [160, 120], [40, 120]];
const masked = (points, more) => file([
  { type: "solid", name: "sheet", width: 200, height: 150, color: "#e8452c", masks: [{ path: { closed: true, points }, ...more }] }, under,
]);
for (const [name, points] of [["one way", square], ["the other way", [...square].reverse()]]) {
  for (const expansion of [12, -12]) {
    for (const mode of ["add", "subtract"]) {
      test(`a mask drawn ${name}, ${mode}, expanded by ${expansion}`, () => same([masked(points, { expansion, mode })], [0], 0.3));
    }
  }
}

// Small layers that need surfaces of their own, which share textures. Each is another size and has another edge,
// and what is on one must not show on its neighbours.
const many = file(Array.from({ length: 24 }, (_, i) => {
  const [x, y, w, h] = [(i % 6) * 32 - 4, Math.floor(i / 6) * 36 - 4, 22 + (i % 5) * 7, 20 + (i % 7) * 5];
  const path = { closed: true, points: [[0, 0], [w, 0], [w, h], [0, h]] };
  return {
    type: "solid", name: `sheet ${i}`, width: 60, height: 60, color: ["#e8452c", "#ffcc00", "#2c6fe8", "#3ddc84"][i % 4], position: [x, y], rotation: turning,
    masks: [{ path, mode: "add", feather: [8, 8] }, ...(i % 3 ? [] : [{ path: { closed: true, points: [[4, 4], [w / 2, 4], [w / 2, h / 2], [4, h / 2]] }, mode: "subtract", opacity: 60 }])],
  };
}).concat(under));
test("many soft masks share their passes", async () => {
  await its.page.evaluate(() => {
    const begin = GPUCommandEncoder.prototype.beginRenderPass;
    window.passes = 0;
    GPUCommandEncoder.prototype.beginRenderPass = function (...all) { window.passes++; return begin.apply(this, all); };
  });
  await same([many], [0, 13, 30, 45.5], 0.3);
  const passes = await its.page.evaluate(() => { window.passes = 0; window.players[0].seek(20); return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(window.passes)))); });
  // A mask, two blurs, the layers and the picture, and one to show it. Alone, they would need about a hundred.
  assert.ok(passes > 0 && passes <= 12, `${passes} passes`);
});

const picture = (color, w = 40, h = 40) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${color}"/><circle cx="${w / 2}" cy="${h / 2}" r="${h / 4}" fill="white"/></svg>`;
test("pictures are swapped and put back", async () => {
  const it = file([{ type: "image", name: "photo", refId: "photo", position: [60, 40] }, under], { images: [{ id: "photo", uri: "/ygg-animation/none.png", width: 80, height: 60 }] });
  its.problems.length = 0;
  await its.page.evaluate(async (it, svg) => {
    await window.show(it);
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [80, 60];
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await image.decode();
    canvas.getContext("2d").drawImage(image, 0, 0);
    window.canvas = canvas;
    await Promise.all(window.players.map((it) => it.setImage("photo", canvas)));
  }, it, picture("#ffcc00", 80, 60));
  assert.deepEqual(await its.page.evaluate(() => window.players[0].imageIds), ["photo"]);
  assert.ok((await difference(0)) <= 0.3);
  await its.page.evaluate(() => window.players[1].setImage("photo", null));
  assert.ok((await difference(0)) > 5, "it was there");
  await its.page.evaluate(() => window.players[0].setImage("photo", null));
  assert.ok((await difference(0)) <= 0.3);
});

test("a picture can be a texture, large or small, and is copied each time", async () => {
  const it = file([{ type: "image", name: "photo", refId: "photo", position: [60, 40] }, under], { images: [{ id: "photo", uri: "/ygg-animation/none.png", width: 80, height: 60 }] });
  for (const scale of [1, 5]) {
    await its.page.evaluate(async (it, scale) => {
      const device = await (await navigator.gpu.requestAdapter()).requestDevice();
      await window.show(it, it, { gpuDevice: device }, {});
      const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
      const size = [canvas.width, canvas.height] = [80 * scale, 60 * scale];
      const texture = device.createTexture({ size, format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      // The second colour is the one to see.
      for (const color of ["#0044ff", "#ffcc00"]) {
        pen.fillStyle = color;
        pen.fillRect(0, 0, ...size);
        pen.fillStyle = "#fff";
        pen.fillRect(20 * scale, 20 * scale, 30 * scale, 20 * scale);
        device.queue.copyExternalImageToTexture({ source: canvas }, { texture, premultipliedAlpha: true }, size);
        window.players[0].setTexture("photo", texture);
      }
      window.players[0].seek(0);
      await window.players[1].setImage("photo", canvas);
    }, it, scale);
    assert.ok((await difference(0)) <= 0.3, `${scale} times as large`);
    await its.page.evaluate(() => { window.players[0].setTexture("photo", null); window.players[0].seek(0); });
    assert.ok((await difference(0)) > 5, "the file's own is back");
  }
});

test("a painter draws one file after another, each as a player would", async () => {
  const files = [[under], [{ ...under, position: [50, 50] }]].map((it) => file(it));
  its.problems.length = 0;
  const seen = await its.page.evaluate(async (files) => {
    const device = await (await navigator.gpu.requestAdapter()).requestDevice(), format = navigator.gpu.getPreferredCanvasFormat(), size = [400, 300];
    const make = () => device.createTexture({ size, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const read = async (texture) => {
      const buffer = device.createBuffer({ size: 1792 * 300, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: 1792 }, size);
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      return [...new Uint8Array(buffer.getMappedRange())];
    };
    const bytes = files.map((it) => window.other.packAnimation(window.other.parseYgga(it)));
    // Each on a painter of its own, and then both on the same.
    const alone = [];
    for (const it of bytes) { const painter = await window.mine.createPainter(device), to = make(); painter.draw(to, it); alone.push(await read(to)); painter.destroy(); }
    const painter = await window.mine.createPainter(device), to = make(), together = [];
    for (const it of bytes) { painter.draw(to, it); together.push(await read(to)); }
    let threw = false;
    try { painter.draw(to, new Uint8Array(40)); } catch { threw = true; }
    painter.draw(to, bytes[0]);
    together.push(await read(to));
    const same = (a, b) => a.every((it, i) => it === b[i]);
    return { filled: alone[0].some((it) => it > 0), differ: !same(...alone), first: same(alone[0], together[0]), second: same(alone[1], together[1]), again: same(alone[0], together[2]), threw };
  }, files);
  assert.deepEqual(seen, { filled: true, differ: true, first: true, second: true, again: true, threw: true });
});

// ─── The player ──────────────────────────────────────────────────────────

test("plays, loops, ends, and plays a marker", async () => {
  await its.page.evaluate((it) => window.show(it), { ...shapes, outPoint: 12, markers: [{ name: "end", time: 6, duration: 4 }] });
  const events = await its.page.evaluate(async () => {
    const [player] = window.players, events = [];
    player.onLoop = () => events.push("loop");
    const done = () => new Promise((it) => { player.onComplete = () => { events.push("complete"); it(); }; });
    player.loop = 2;
    player.play();
    await done();
    events.push(player.currentFrame, player.playing);
    player.loop = false;
    events.push(player.playMarker("none"), player.playMarker("end"));
    await done();
    return [...events, player.currentFrame, player.totalFrames];
  });
  assert.deepEqual(events, ["loop", "complete", 12, false, false, true, "complete", 10, 4]);
});

for (const [name, doc] of [["with slots and driven values", flat({ type: "slot" })], ["with pictures of text", file([text({}), under], { fonts })]]) {
  test(`goes on after the GPU is lost, ${name}`, async () => {
    await its.page.evaluate((it, isText) => window.show(it, it, isText ? {} : { slotted: true, overrides: `{ card: { "transform.rotation": 40 } }` }, isText ? {} : { overrides: `{ card: { "transform.rotation": 40 } }` }), doc, name.includes("text"));
    await its.page.evaluate(() => window.seek(10));
    const shot = () => its.page.screenshot({ clip: { x: 0, y: 0, width: W, height: H }, encoding: "base64" });
    const before = await shot();
    await its.page.evaluate(async () => {
      window.lose.forEach((it) => it());
      await new Promise((done) => setTimeout(done, 600));
    });
    const after = await shot();
    if (process.env.SHOTS) [before, after].forEach((it, i) => writeFileSync(`${process.env.SHOTS}/lost-${i}.png`, Buffer.from(it, "base64")));
    assert.ok(after === before, "it looks the same");
    // It is a drawing, and not only what was left on the screen.
    await its.page.evaluate(async () => { await window.seek(30); await window.seek(10); });
    assert.ok((await shot()) === before, "it is still drawn");
  });
}

test("two players of one file, and a canvas that is used again", async () => {
  const result = await its.page.evaluate(async (it) => {
    const { mine, other } = window;
    const read = await mine.decode(other.packAnimation(other.parseYgga(it)));
    const canvas = document.createElement("canvas");
    const all = [canvas, document.createElement("canvas")].map((el) => mine.createPlayerFromAnimation(el, read));
    all[0].destroy();
    const again = mine.createPlayerFromAnimation(canvas, read);
    again.seek(10);
    all[1].destroy();
    again.destroy();
    again.seek(5);
    return [read.width, read.outPoint];
  }, shapes);
  assert.deepEqual(result, [200, 60]);
});

test("says what is wrong", async () => {
  const messages = await its.page.evaluate(async (it) => {
    const { mine, other } = window;
    const said = async (work) => { try { await work(); return "nothing"; } catch (e) { return e.message; } };
    const taken = document.createElement("canvas");
    taken.getContext("2d");
    return [
      await said(() => mine.createPlayer(document.createElement("canvas"), new Uint8Array(40))),
      await said(() => mine.createPlayer(taken, other.packAnimation(other.parseYgga(it)))),
      await mine.isSupported(),
    ];
  }, shapes);
  assert.match(messages[0], /not a ygg-animation file/);
  assert.match(messages[1], /another kind of context/);
  assert.equal(messages[2], true);
});

test("sound plays in step", async () => {
  const RATE = 8000, wav = Buffer.alloc(44 + RATE * 4);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(RATE * 4, 40);
  for (let i = 0; i < RATE * 2; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / RATE) * 12000), 44 + i * 2);
  const it = file([{ type: "audio", name: "voice", refId: "tone" }, under], { audio: [{ id: "tone", mime: "audio/wav", uri: `data:audio/wav;base64,${wav.toString("base64")}` }] });
  await its.page.evaluate(async (it) => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) connect.call(this, (window.ear = new AnalyserNode(this.context, { fftSize: 2048 })));
      return connect.call(this, to, ...rest);
    };
    await window.show(it);
    window.players.pop().destroy();
    document.onclick = () => window.players[0].play();
  }, it);
  await its.page.mouse.click(10, 10);
  const [hasAudio, isAllowed, level] = await its.page.evaluate(async () => {
    await new Promise((done) => setTimeout(done, 700));
    const wave = new Float32Array(2048);
    window.ear.getFloatTimeDomainData(wave);
    const [player] = window.players;
    document.onclick = null;
    return [player.hasAudio, player.soundAllowed, Math.max(...wave)];
  });
  assert.ok(hasAudio && isAllowed && level > 0.1, JSON.stringify([hasAudio, isAllowed, level]));
});

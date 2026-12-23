/**
 * Values from outside the file: its expressions, which are JavaScript, and the page's overrides. Both run on the
 * file as ygg-animation's own bindings know it, and the wasm is told what comes out.
 */
import { Bindings, type Overrides, type Slot } from '../../ygg-animation/src/player/bindings.js';
import { installExpressions } from '../../ygg-animation/src/player/expressions.js';
import { ColorValue, PathValue, ScalarValue, VectorValue, type AnimationT, type LayerT, type RgbaT, type TextDocumentT } from '../../ygg-animation/src/schema/ygg-animation.js';
import type { Core } from './core.js';

/** What a driven value is written as, by kind (`write` in bindings.ts). */
const STATIC = { scalar: ScalarValue.StaticScalar, vector: VectorValue.StaticVector, color: ColorValue.StaticColor, path: PathValue.StaticPath };

export interface Driver {
  readonly bindings: Bindings;
  readonly layers: LayerT[];
  setOverrides(overrides: Overrides | null): void;
  /** Tells an instance of the wasm all of it. */
  connect(core: Core): void;
}

export function createDriver(anim: AnimationT, core: Core, expressions: boolean): Driver {
  const layers = [...anim.layers, ...anim.precomps.flatMap((p) => p.layers)];
  const bindings = new Bindings(() => layers, anim.frameRate);
  if (expressions) {
    installExpressions(bindings, anim, { onError: (e, layer, path) => console.warn(`ygg-animation-rattle: expression on "${layer.name}" ${path}:`, e) });
  }
  // An override that names nothing does nothing, which is hard to see: say so, once each.
  const said = new Set<string>();
  /** By the layer's number, its values that change, and the wasm's number for each. */
  let changing: [Slot, number][][] = [];

  const give = (slot: Slot, property: number) => {
    const { owner, key, kind } = slot;
    const value = owner[key];
    if (!value || owner[`${key}Type`] !== STATIC[kind]) return;
    if (kind === 'scalar') core.driveNumbers(property, value.value);
    else if (kind === 'vector') core.driveNumbers(property, value.x, value.y);
    else if (kind === 'color') core.driveNumbers(property, value.r, value.g, value.b, value.a);
    else core.drivePath(property, value.vertices, value.closed);
  };

  const connect = () => {
    core.undrive();
    changing = [];
    // Private in TypeScript, but they are exactly what is wanted here: every driven property and changed document.
    const { byLayer, textPatches } = bindings as unknown as { byLayer: Map<LayerT, Set<Slot>>; textPatches: { layer: LayerT; patched: TextDocumentT[] }[] };
    layers.forEach((layer, number) => {
      for (const slot of byLayer.get(layer) ?? []) {
        const property = core.drive(number, slot.path, slot.dynamic);
        if (property < 0) continue;
        if (slot.dynamic) (changing[number] ??= []).push([slot, property]);
        else give(slot, property);
      }
    });
    const color = (it: RgbaT | null) => (it ? [it.r, it.g, it.b] : [-1, 0, 0]);
    for (const { layer, patched } of textPatches) {
      patched.forEach((it, i) => core.setDocument(layers.indexOf(layer), i, String(it.text ?? ''), String(it.font ?? ''), [
        it.size, Number(it.justify), it.tracking, it.lineHeight, it.baselineShift, ...color(it.fill), ...color(it.stroke), it.strokeWidth,
      ].map(Number)));
    }
    core.onValues((number, frame) => {
      bindings.prepare(layers[number], frame);
      for (const [slot, property] of changing[number] ?? []) give(slot, property);
    });
  };
  connect();

  return {
    bindings,
    layers,
    setOverrides(overrides) {
      for (const miss of bindings.setOverrides(overrides)) {
        if (said.has(miss)) continue;
        said.add(miss);
        console.warn(`ygg-animation-rattle: the override "${miss}" matches nothing in this animation`);
      }
      connect();
    },
    connect(next) {
      core = next;
      connect();
    },
  };
}


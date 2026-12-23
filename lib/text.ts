/** Text in a font that the file has no outlines for. The browser draws it, and it becomes a picture. */
import { drawSystemText, systemTextBounds } from '../../ygg-animation/src/player/text.js';
import { AnimationT, FontT, LayerContent, LayerT, RgbaT, TextDocumentT, TextLayerT } from '../../ygg-animation/src/schema/ygg-animation.js';

const color = ([r, g, b]: Float64Array) => (r < 0 ? null : new RgbaT(r, g, b, 1));

/** `numbers` is in the order that `app/src/text.rt` has it. Null if there is nothing to see. */
export function rasterize(text: string, family: string, style: string, numbers: Float64Array): { canvas: OffscreenCanvas; x: number; y: number } | null {
  const [size, justify, tracking, lineHeight, baselineShift, boxWidth, boxX, boxY, ascent] = numbers;
  const [strokeWidth, strokeOverFill, a, b, c, d, e, f, width, height] = numbers.subarray(15);
  const own = Object.assign(new TextDocumentT(), {
    text, font: 'font', size, justify, tracking, lineHeight, baselineShift, strokeWidth, strokeOverFill: !!strokeOverFill,
    boxSize: boxWidth < 0 ? [] : [boxWidth, 0], boxPosition: [boxX, boxY], fill: color(numbers.subarray(9, 12)), stroke: color(numbers.subarray(12, 15)),
  });
  const animation = Object.assign(new AnimationT(), { fonts: [Object.assign(new FontT(), { name: 'font', family, style, ascent })] });
  const layer = Object.assign(new LayerT(), { contentType: LayerContent.TextLayer, content: Object.assign(new TextLayerT(), { documents: [own] }) });
  const box = systemTextBounds(animation, layer, 0);
  if (!box) return null;
  const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]];
  const xs = corners.map(([x, y]) => a * x + c * y + e);
  const ys = corners.map(([x, y]) => b * x + d * y + f);
  const [x0, x1] = [Math.max(0, Math.floor(Math.min(...xs)) - 1), Math.min(width, Math.ceil(Math.max(...xs)) + 1)];
  const [y0, y1] = [Math.max(0, Math.floor(Math.min(...ys)) - 1), Math.min(height, Math.ceil(Math.max(...ys)) + 1)];
  if (!(x1 > x0 && y1 > y0)) return null;
  const canvas = new OffscreenCanvas(x1 - x0, y1 - y0);
  const context = canvas.getContext('2d')!;
  context.setTransform(a, b, c, d, e - x0, f - y0);
  drawSystemText(context, animation, layer, 0, 1);
  return { canvas, x: x0, y: y0 };
}

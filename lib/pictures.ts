/** The file's pictures: ygg-animation loads and swaps them, and this gives them to the GPU. */
import { ImageStore, type ImageInput, type ImageSources, type LoadedImage } from '../../ygg-animation/src/player/images.js';
import type { AnimationT } from '../../ygg-animation/src/schema/ygg-animation.js';
import type { Core } from './core.js';
import { fillLevels, openLevels } from './shrink.js';

type Picture = Parameters<Core['setPicture']>[1][number];

/** The picture, and then copies that are each half as large, down to one pixel. */
function halves(first: Picture, width: number, height: number) {
  const levels: Picture[] = [first];
  const sizes: [number, number][] = [[width, height]];
  while (width >= 2 && height >= 2) {
    [width, height] = [Math.round(width / 2), Math.round(height / 2)];
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d')!.drawImage(levels[levels.length - 1], 0, 0, width, height);
    levels.push(canvas);
    sizes.push([width, height]);
  }
  return { levels, sizes };
}

/** A picture that is larger than the GPU takes is made to fit. */
function fitted(image: Picture, width: number, height: number, most: number): [Picture, number, number] {
  const scale = Math.min(1, most / width, most / height);
  if (scale === 1) return [image, width, height];
  const canvas = new OffscreenCanvas(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return [canvas, canvas.width, canvas.height];
}

export function createPictures(core: Core, sources: ImageSources, onChange: () => void) {
  const { images } = core.facts;
  const files = { images: images.map((it, i) => ({ ...it, data: core.data('image', i) })) };
  let given = new Map<number, LoadedImage | undefined>();
  /** What the pictures that are textures of the page are copied to. */
  const textures = new Map<number, any[]>();

  /** Gives the GPU the pictures that are new. */
  const give = () => {
    images.forEach(({ id }, i) => {
      if (textures.has(i)) return;
      const it = store.loaded.get(id);
      if (given.has(i) && it === given.get(i)) return;
      given.set(i, it);
      if (!it) return core.setPicture(i, [], [], images[i].width, images[i].height);
      const image = it.image as Picture & { naturalHeight?: number };
      const [width, height] = [it.naturalWidth ?? 0, image.naturalHeight || image.height];
      if (!width || !height) return core.setPicture(i, [], [], it.width, it.height);
      try {
        const { levels, sizes } = halves(...fitted(image, width, height, core.device.limits.maxTextureDimension2D));
        core.setPicture(i, levels, sizes, it.width, it.height);
      } catch (e) {
        console.warn(`ygg-animation-rattle: image "${id}" can't be drawn: ${(e as Error)?.message ?? e}`);
      }
    });
  };
  const store = new ImageStore(files as unknown as AnimationT, { ...sources, images: { ...sources.images } }, () => {
    give();
    onChange();
  });
  return {
    ids: store.ids,
    set(id: string, source: ImageInput | null) {
      const index = images.findIndex((it) => it.id === id);
      if (textures.delete(index)) given.delete(index);
      return store.set(id, source);
    },
    /** Copies a texture of the same device. Its smaller copies are kept, and filled again each time. */
    setTexture(id: string, source: any) {
      const index = images.findIndex((it) => it.id === id);
      if (index < 0) return;
      if (!source) {
        if (textures.delete(index)) given.delete(index);
        return give();
      }
      let levels = textures.get(index);
      if (levels?.[0].width !== source.width || levels?.[0].height !== source.height) {
        levels = openLevels(core.device, source.width, source.height);
        textures.set(index, levels);
        const { width, height } = images[index];
        core.setTextures(index, levels, width || source.width, height || source.height);
      }
      fillLevels(core.device, source, levels!);
    },
    /** Resolves to whether there is anything to draw. */
    async load(): Promise<boolean> {
      await store.loadAll();
      give();
      return store.loaded.size > 0;
    },
    /** Gives all of them to another instance of the wasm. */
    connect(next: Core) {
      core = next;
      given = new Map();
      textures.clear();
      give();
    },
    destroy: () => store.destroy(),
  };
}

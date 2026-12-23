// One animation in the Rattle player and in the TypeScript one, always at the same frame.
import { createPlayer as createOther } from '../../ygg-animation/dist/index.js';
import { createPlayer, loadModule } from '../web/player.js';

const module = loadModule(`${import.meta.env.BASE_URL}player.wasm`);

export interface Facts { width: number; height: number; frameRate: number; inPoint: number; outPoint: number; leftOut: string[] }
/** Milliseconds a frame that each player's own code takes. What the GPU does after isn't in it. */
export interface Times { rattle: number; typescript: number }
export type Pair = Awaited<ReturnType<typeof openPair>>;

export async function openPair(mine: HTMLCanvasElement, other: HTMLCanvasElement, bytes: Uint8Array) {
  const player = await createPlayer(mine, bytes, module);
  const second = createOther(other, bytes.slice(), { loop: false, autoplay: false });
  try {
    await second.ready;
  } catch (error) {
    player.close();
    second.destroy();
    throw error;
  }
  const { width, height, frameRate, inPoint, outPoint, leftOut } = player;
  const spent: Times = { rattle: 0, typescript: 0 };
  let frames = 0;
  return {
    facts: { width, height, frameRate, inPoint, outPoint, leftOut } satisfies Facts,
    draw(frame: number) {
      const size = [mine.clientWidth, mine.clientHeight].map((it) => Math.max(1, Math.round(it * devicePixelRatio)));
      if (mine.width !== size[0] || mine.height !== size[1]) [mine.width, mine.height] = size;
      const start = performance.now();
      player.draw(frame);
      const middle = performance.now();
      second.seek(frame);
      spent.rattle += middle - start;
      spent.typescript += performance.now() - middle;
      frames++;
    },
    /** The average since the last call. */
    times(): Times | null {
      if (!frames) return null;
      const result = { rattle: spent.rattle / frames, typescript: spent.typescript / frames };
      spent.rattle = spent.typescript = frames = 0;
      return result;
    },
    close() {
      player.close();
      second.destroy();
    },
  };
}

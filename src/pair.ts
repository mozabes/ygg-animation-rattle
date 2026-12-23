// One animation in the Rattle player and in the TypeScript one. Those that play are at the same frame.
import { createPlayer as createOther } from '../../ygg-animation/dist/index.js';
import { createPlayer, loadModule } from '../web/player.js';

const module = loadModule(`${import.meta.env.BASE_URL}player.wasm`);

export interface Facts { width: number; height: number; frameRate: number; inPoint: number; outPoint: number; leftOut: string[] }
/** Milliseconds a frame that each player's own code takes. What the GPU does after isn't in it. */
export interface Times { rattle?: number; typescript?: number }
export interface Which { rattle: boolean; typescript: boolean }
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
  const spent = { rattle: 0, typescript: 0 };
  const frames = { rattle: 0, typescript: 0 };
  const timed = (which: keyof Which, work: () => void) => {
    const start = performance.now();
    work();
    spent[which] += performance.now() - start;
    frames[which]++;
  };
  let last = inPoint;
  return {
    facts: { width, height, frameRate, inPoint, outPoint, leftOut } satisfies Facts,
    /** Draws the frame in the players that are asked for. The others do no work. */
    draw(frame: number, which: Which) {
      const size = [mine.clientWidth, mine.clientHeight].map((it) => Math.max(1, Math.round(it * devicePixelRatio)));
      const isResized = mine.width !== size[0] || mine.height !== size[1];
      if (isResized) [mine.width, mine.height] = size;
      if (which.rattle) last = frame;
      // A new size clears the canvas, so a paused picture is drawn again. The TypeScript player does that itself.
      if (which.rattle || isResized) timed('rattle', () => player.draw(last));
      if (which.typescript) timed('typescript', () => second.seek(frame));
    },
    /** The averages since the last call, without the players that drew nothing. */
    times(): Times {
      const average = (which: keyof Which) => (frames[which] ? spent[which] / frames[which] : undefined);
      const result = { rattle: average('rattle'), typescript: average('typescript') };
      spent.rattle = spent.typescript = frames.rattle = frames.typescript = 0;
      return result;
    },
    close() {
      player.close();
      second.destroy();
    },
  };
}

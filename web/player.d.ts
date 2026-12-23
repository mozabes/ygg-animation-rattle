export interface Player {
  width: number;
  height: number;
  frameRate: number;
  inPoint: number;
  outPoint: number;
  /** What the file has that this player doesn't draw yet. */
  leftOut: string[];
  draw(frame: number): void;
  evaluate(frame: number): number;
  plan(frame: number): number;
  finished(): Promise<undefined>;
  close(): void;
}
export function loadModule(url: string): Promise<WebAssembly.Module>;
export function createPlayer(canvas: HTMLCanvasElement, bytes: Uint8Array, module: Promise<WebAssembly.Module>): Promise<Player>;

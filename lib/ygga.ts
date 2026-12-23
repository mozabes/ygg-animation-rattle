/** .ygga text for the controller. The parser is only loaded if there is some. */
import { decode, type YggFile } from './player.js';

export async function parseYgga(text: string): Promise<YggFile> {
  const { toBytes } = await import('./ygga-bytes.js');
  return decode(toBytes(text));
}

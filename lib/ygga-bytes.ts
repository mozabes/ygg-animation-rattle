import { packAnimation } from '../../ygg-animation/src/convert/lottie-converter.js';
import { parseYgga } from '../../ygg-animation/src/ygga/index.js';

export const toBytes = (text: string): Uint8Array => packAnimation(parseYgga(text));

/**
 * sharp, the image library the design tools use. It arrives with wrangler (through miniflare), so nothing extra
 * is installed; SHARP_PATH points at another copy if that ever changes.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function loadSharp() {
  try {
    return require('sharp');
  } catch {
    return require(process.env.SHARP_PATH ?? 'sharp');
  }
}

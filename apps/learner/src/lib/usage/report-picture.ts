/**
 * The screenshot a learner attaches to a report (decision 0523). It is chosen from the phone's pictures, since an
 * installed web app cannot capture its own screen. It is shrunk and saved again as a JPEG here, so what is sent is a
 * small picture with none of the photo's location or camera data, and it goes nowhere until the learner sends the report.
 */
import { ISSUE_PICTURE_LIMIT } from '@fluent/shared/api';

/** The longest side of the sent picture, in pixels: a phone screenshot stays readable at half its size */
export const PICTURE_SIDE_PX = 1280;
const QUALITIES = [0.72, 0.6, 0.48, 0.36];

/** The size a picture of this size is drawn at: its longest side at most `limit`, never enlarged. */
export function fitSide(width: number, height: number, limit = PICTURE_SIDE_PX): { width: number; height: number } {
  const scale = Math.min(1, limit / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A JPEG picture as the base64 text the server takes (no `data:` prefix) */
export function pictureText(url: string): string {
  return url.slice(url.indexOf(',') + 1);
}

/**
 * Shrinks a chosen picture to a JPEG that fits the server's limit, as a data URL. Rejects when the file is not a readable
 * picture, or when even the lowest quality is too large.
 */
export async function shrinkScreenshot(file: Blob): Promise<string> {
  // Honour the phone's rotation so a portrait picture is not sent sideways.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = fitSide(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    // A transparent picture gets a plain background instead of black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    for (const quality of QUALITIES) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (!url.startsWith('data:image/jpeg')) throw new Error('no jpeg');
      if (pictureText(url).length <= ISSUE_PICTURE_LIMIT) return url;
    }
    throw new Error('picture too large');
  } finally {
    bitmap.close();
  }
}

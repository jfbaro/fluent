/**
 * The learner's own photo for the Settings account card (decision 0260). It is cut to a square, shrunk to
 * AVATAR_PX and kept as a small JPEG data URL in this phone's local database, never sent to the server.
 */

export const AVATAR_PX = 256;
export const AVATAR_QUALITY = 0.8;
/** Local database key, beside the initials (0152). Not part of settings, backup or progress sync. */
export const AVATAR_PHOTO_KEY = 'avatarPhoto';

/** The centred square taken from a picture of this size. */
export function squareCrop(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  return { x: Math.round((width - side) / 2), y: Math.round((height - side) / 2), side };
}

/** Shrink a chosen picture to a small square JPEG, as a data URL. Rejects when the file is not a readable picture. */
export async function shrinkPhoto(file: Blob): Promise<string> {
  // Honour the phone's rotation so a portrait photo is not stored sideways.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { x, y, side } = squareCrop(bitmap.width, bitmap.height);
    if (side < 1) throw new Error('empty picture');
    const size = Math.min(AVATAR_PX, side);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    // A transparent picture gets a plain background instead of black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, x, y, side, side, 0, 0, size, size);
    const url = canvas.toDataURL('image/jpeg', AVATAR_QUALITY);
    if (!url.startsWith('data:image/jpeg')) throw new Error('no jpeg');
    return url;
  } finally {
    bitmap.close();
  }
}

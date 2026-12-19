/**
 * What the lock screen and the phone's media controls show while Listen plays (decision 0102): the expression
 * playing, or "Listen" in the interface language before the first one, by Fluent, over the app icon drawn as a full
 * square. The phone rounds the picture's corners itself; the standard icon, rounded on a see-through square, showed
 * white corners there (R106).
 */
import artwork from '../../assets/icons/listen-artwork-1024.png';

/** The picture's size, as its file is drawn (tools/design/make-icons.mjs) */
const ARTWORK_PX = 1024;

export function nowPlaying(expression: string | undefined, listen: string, appName: string): MediaMetadataInit {
  return {
    title: expression || listen,
    artist: appName,
    album: listen,
    artwork: [{ src: artwork, sizes: `${ARTWORK_PX}x${ARTWORK_PX}`, type: 'image/png' }]
  };
}

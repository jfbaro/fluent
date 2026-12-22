/** Listen's player screen, loaded when first needed (0455). In the shared bundle: the launcher and Listen both use it. */
import { loadOnce } from '../load-once.ts';
import { DUR_SLOW_MS } from '../motion.ts';

export const listenPlayer = loadOnce(() => import('../../screens/ListenPlayer.svelte'));

/**
 * The player's code, waited for at most a sheet's opening time (R510). Play starts loading it at the tap and waits
 * here once the first sound is ready, so the player slides in with its screen, not a loading one. A file that is
 * late or does not come never holds Play: the player's route then says it is loading, or that it could not open (R93).
 */
export function playerCode(): Promise<void> {
  const code = listenPlayer().then(
    () => undefined,
    () => undefined
  );
  return Promise.race([code, new Promise<void>((done) => setTimeout(done, DUR_SLOW_MS))]);
}

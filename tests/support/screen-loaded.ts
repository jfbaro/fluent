/**
 * Waits until the open screen shows its content rather than a loading placeholder (R515). A learner screen whose code
 * is still on the way shows its title and a status (R506), Progress shows a status until the phone's history answers,
 * Listen while it prepares the audio, and Overview, Catalog and People in the admin console a panel of loading rows until
 * their read answers (R505). A wait for a screen or a panel is met by the placeholder too, so a test that then measures
 * or counts would read the placeholder, or one removed while it was being read: in Safari the admin edge test (R498)
 * read the Catalog's panel at 0 px after its placeholder had gone.
 */
import { expect, type Page } from '@playwright/test';
import { en } from '../../apps/learner/src/lib/i18n/strings.ts';
import es from '../../apps/learner/src/lib/i18n/strings-es.ts';
import fr from '../../apps/learner/src/lib/i18n/strings-fr.ts';
import ptBr from '../../apps/learner/src/lib/i18n/strings-pt-br.ts';

/** The learner's words for a screen waiting for its code, its history or its audio, in every interface language */
const WAITING = new RegExp(
  `^(${[en, es, fr, ptBr]
    .flatMap((words) => [words.loadingScreen, words.preparingAudio])
    .filter((text): text is string => !!text)
    .map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})$`
);

export async function screenLoaded(page: Page): Promise<void> {
  await page.locator('.screen, .main .panel').first().waitFor();
  const learner = page.locator('[role="status"]').filter({ hasText: WAITING });
  // The admin's loading rows (LoadingRows), which hold a panel's place until its read answers
  const admin = page.locator('.main [role="status"]:has(> .stack)');
  await expect(learner.or(admin)).toHaveCount(0);
}

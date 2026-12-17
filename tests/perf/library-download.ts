import type { Page } from '@playwright/test';

/** The end of the measured library download. The wording below the progress bar can change. */
export function completedLibrary(page: Page) {
  return page.getByRole('progressbar').and(page.locator('[aria-valuenow="100"]'));
}

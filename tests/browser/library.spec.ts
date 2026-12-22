/** Library and personal expressions: order, filters, search, an expression's page, hiding, adding, sharing. */
import type { Page } from '@playwright/test';
import {
  accountRecords,
  coverCatalog,
  addExpression,
  cardAtRest,
  codeCount,
  fadesAtEnd,
  LANGUAGES,
  footShowsEdge,
  nextCode,
  offlineReady,
  openTab,
  planOnly,
  screenSettled,
  settingsSaved,
  settled,
  showMeaning,
  signOutInApp,
  toCodeSignIn,
  toFirstCard,
  turnOnTranslationAssistance,
  uniqueEmail,
  useInterface,
  wait,
  latestSubmissions,
  waitingSubmissionRow
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const terms = async (page: Page) => (await page.locator('.entry .term').allTextContents()).map((t) => t.trim());
const filter = (page: Page, name: 'All' | 'Mine' | 'Hidden') => page.getByRole('radio', { name, exact: true }).click();

async function openLibrary(page: Page): Promise<void> {
  await openTab(page, 'Library');
  await expect(page.locator('.entry').first()).toBeVisible();
}

async function expectNoUndo(page: Page) {
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.locator('dialog[open]').getByRole('button', { name: 'Undo' })).toBeDisabled();
}

/** Names and meanings on screen that are cut: ended with an ellipsis, or running past their own box or their row's */
const cutRows = (page: Page) =>
  page
    .locator('.vlist li')
    .evaluateAll((rows) =>
      rows.flatMap((row) =>
        [...row.querySelectorAll<HTMLElement>('.term, .meaning')]
          .filter(
            (el) =>
              getComputedStyle(el).textOverflow === 'ellipsis' ||
              el.scrollWidth > el.clientWidth + 1 ||
              el.scrollHeight > el.clientHeight + 1 ||
              el.getBoundingClientRect().bottom > row.getBoundingClientRect().bottom + 1
          )
          .map((el) => el.textContent!.trim())
      )
    );

/** Whether the drawn rows lie one right under the other, none on top of another and no gap between them */
const rowsStack = (page: Page) =>
  page.locator('.vlist li').evaluateAll((rows) => {
    const boxes = rows.map((r) => r.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return boxes.every((box, i) => i === 0 || Math.abs(box.top - boxes[i - 1]!.bottom) < 1);
  });

/** The first row whose top is in view, and where its top is */
const rowInView = (page: Page) =>
  page.locator('.list').evaluate((list) => {
    const top = list.getBoundingClientRect().top;
    const row = [...list.querySelectorAll<HTMLElement>('.vlist li')]
      .map((li) => ({ id: li.dataset.id!, top: li.getBoundingClientRect().top - top }))
      .sort((a, b) => a.top - b.top)
      .find((r) => r.top >= 0)!;
    return { id: row.id, top: Math.round(row.top) };
  });

test('the list is alphabetical, ignoring accents, case and a leading “a”, “an” or “the”', async ({
  learner: { page }
}) => {
  await openLibrary(page);
  const visible = await terms(page);
  expect(visible.length).toBeGreaterThan(5);
  const key = (t: string) =>
    t
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/^(a|an|the)\s+/, '');
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  expect([...visible].sort((a, b) => collator.compare(key(a), key(b)))).toEqual(visible);
});

test('search puts exact terms first, then terms that start with the query, then meanings', async ({
  learner: { page }
}) => {
  await openLibrary(page);
  await page.fill('input[type=search]', 'circle back');
  await expect(page.locator('.entry .term').first()).toHaveText('circle back');
  await page.fill('input[type=search]', 'Circle Báck');
  await expect(page.locator('.entry .term').first()).toHaveText('circle back');
  await page.fill('input[type=search]', 'zzzz-no-such-expression');
  await expect(page.getByText('No expressions match', { exact: false })).toBeVisible();
});

test(
  'the English usage note keeps its language on a Portuguese phone (R444)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await useInterface(page, 'Português', 'pt-BR');
    await page.goto('/library/en-d11e4750b6ffe034');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    const usage = page.locator('.translation').filter({ has: page.getByText('Uso', { exact: true }) });
    const note = usage.getByText(/signals strong disagreement/);
    await expect(note).toBeVisible();
    expect(await note.evaluate((el) => el.closest('[lang]')?.getAttribute('lang'))).toBe('en');
  }
);

test('an expression’s page shows meaning, example, translation, category and review state @smoke', async ({
  learner: { page }
}) => {
  // In English the translation shows with Translation assistance on (decision 0118)
  await turnOnTranslationAssistance(page);
  await openLibrary(page);
  await page.fill('input[type=search]', 'circle back');
  await page.locator('.entry').first().click();
  await page.waitForURL(/\/library\/en-/);
  await expect(page.locator('h1.hero')).toHaveText('circle back');
  await expect(page.locator('.meaning').first()).not.toBeEmpty();
  const size = (selector: string) =>
    page
      .locator('.explanation ' + selector)
      .first()
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(await size('.meaning')).toBeGreaterThan(await size('.example'));
  await expect(page.locator('.example strong')).toHaveText(/circle back/i);
  await expect(page.locator('.translation .lang').first()).toHaveText('Português');
  await expect(page.locator('.meta')).toContainText(/·\s*(Not studied yet|Next review)/);
});

test('offline language changes keep the translation and emphasis with the same expression', async ({
  learner: { page },
  context
}) => {
  await offlineReady(page);
  await context.setOffline(true);
  await openLibrary(page);
  await page.fill('input[type=search]', 'on the dot');
  await page.locator('.entry').first().click();
  await page.waitForURL(/\/library\/en-/);
  const path = new URL(page.url()).pathname;
  for (const [name, code, meaning] of [
    ['Português', 'pt-BR', 'Em ponto.'],
    ['Español', 'es', 'En punto.'],
    ['Français', 'fr', 'Pile ; à l’heure pile.']
  ] as const) {
    await useInterface(page, name, code);
    expect((await page.goto(path))?.fromServiceWorker()).toBe(true);
    await expect(page.locator('h1.hero')).toHaveText('on the dot');
    await expect(page.locator('.example strong')).toHaveText('on the dot');
    await expect(page.locator(`.translation[lang="${code}"] .tr`).first()).toHaveText(meaning);
  }
});

/** Leave a meaning open in Study, then hide another expression in Library without a connection. */
async function hideWhileReading(page: Page, other: string) {
  await offlineReady(page);
  await planOnly(page, 'en-d11e4750b6ffe034', 'en-2368a068696d5d3c');
  await page.reload();
  await expect(page.locator('article.card .hero')).toHaveText('with the greatest respect');
  await expect(page.locator('button.count')).toHaveText('0 of 2 cards');
  await page.context().setOffline(true);
  await showMeaning(page);
  const meaning = await page.locator('article.card .meaning').innerText();
  await openLibrary(page);
  await page.fill('input[type=search]', other);
  await expect(page.locator('.entry .term').first()).toHaveText(other);
  await page.locator('.entry').first().click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.locator('dialog[open]').getByText('Hide from study').click();
  await expect(page.getByText('Hidden from study')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  return meaning;
}

test(
  'Undo in Library keeps the open meaning and leaves an unrelated card out of the daily plan offline (R431)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const meaning = await hideWhileReading(page, 'a right to win');
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Hidden from study')).toHaveCount(0);
    await openTab(page, 'Study');
    await expect(page.locator('article.card .meaning')).toHaveText(meaning);
    await expect(page.locator('button.count')).toHaveText('0 of 2 cards');
    expect(await accountRecords(page, 'reviews')).toEqual([]);
  }
);

test(
  'restoring a planned card in Library updates the totals and leaves no second Undo offline (R432)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const meaning = await hideWhileReading(page, 'tough comps');
    await page.getByRole('button', { name: 'Restore to study' }).click();
    await expect(page.getByText('Hidden from study')).toHaveCount(0);
    await openTab(page, 'Study');
    await expect(page.locator('article.card .meaning')).toHaveText(meaning);
    const count = page.locator('button.count');
    await expect(count).toHaveText('0 of 2 cards');
    await count.click();
    const sheet = page.getByRole('dialog', { name: 'Today’s plan' });
    await expect(sheet.locator('[data-kind=hide] .answer-count')).toHaveText('0');
    await sheet.getByRole('button', { name: 'Got it' }).click();
    await expect(sheet).toHaveCount(0);
    await expectNoUndo(page);
    expect(await accountRecords(page, 'reviews')).toEqual([]);
  }
);

test(
  'Z in Study undoes a Library hide without revealing the next answer (R435)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const meaning = await hideWhileReading(page, 'tough comps');
    await openTab(page, 'Study');
    const count = page.locator('button.count');
    await expect(count).toHaveText('0 of 1 card');
    await page.locator('.toast').waitFor({ state: 'hidden' });
    await page.keyboard.press('z');
    await expect(count).toHaveText('0 of 2 cards');
    await expect(page.locator('article.card .meaning')).toHaveText(meaning);
    await expect(page.locator('.toast')).toHaveText('Restored to study');
    await expectNoUndo(page);
  }
);

test('hiding from the expression page, the Hidden filter, and restoring', async ({ learner: { page } }) => {
  await openLibrary(page);
  await page.locator('.entry').first().click();
  await page.waitForURL(/\/library\/en-/);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.locator('dialog[open]').getByText('Hide from study').click();
  await expect(page.getByText('Hidden from study')).toBeVisible();
  await page.goto('/library');
  await filter(page, 'Hidden');
  await expect(page.locator('.entry')).toHaveCount(1);
  await page.locator('.entry').first().click();
  await page.getByRole('button', { name: 'Restore to study' }).click();
  await expect(page.getByText('Hidden from study')).toHaveCount(0);
  await page.goto('/library');
  await filter(page, 'Hidden');
  await expect(page.locator('.entry')).toHaveCount(0);
});

test('a hidden expression fades its words above Restore to study only when they run under it', async ({
  learner: { page }
}) => {
  // Tall enough for the whole page above the tab bar (decision 0084)
  await page.setViewportSize({ width: 430, height: 1100 });
  await openLibrary(page);
  await page.locator('.entry').first().click();
  await page.waitForURL(/\/library\/en-/);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.locator('dialog[open]').getByText('Hide from study').click();
  await expect(page.getByText('Hidden from study')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // Everything fits: nothing fades and the button's area shows no edge
  await expect.poll(() => fadesAtEnd(page)).toBe(false);
  await expect.poll(() => footShowsEdge(page)).toBe(false);
  // On a small phone the words run under the button: the last line fades and the edge shows
  await page.setViewportSize({ width: 320, height: 480 });
  await expect.poll(() => fadesAtEnd(page)).toBe(true);
  await expect.poll(() => footShowsEdge(page)).toBe(true);
});

test('adding a private expression: suggestions, Mine, a private note, studied first @smoke', async ({
  learner: { page }
}) => {
  await page.goto('/library/new');
  await page.fill('#term', 'circle back');
  await expect(page.getByText('Already in Fluent')).toBeVisible();
  await expect(page.locator('button.match').first()).toContainText('circle back');
  // Keep private starts off, and the line under it says it goes to the editor and may join Fluent (0117)
  await expect(page.getByRole('switch', { name: 'Keep private' })).not.toBeChecked();
  await expect(
    page.getByText(
      'When you save, the editor can review your expression for the catalog. If accepted, its page links to the official card. Your note stays private.'
    )
  ).toBeVisible();
  await page.getByRole('switch', { name: 'Keep private' }).click();
  await expect(page.getByText('Only you see it. It’s never sent to the editor.')).toBeVisible();
  await addExpression(page, 'off the cuff', 'Without preparation', { note: 'heard it at standup' });
  await expect(page.getByText('heard it at standup')).toBeVisible();
  await expect(page.locator('.meta')).toContainText('Private');
  await page.goto('/library');
  await filter(page, 'Mine');
  await expect(page.locator('.entry .term')).toHaveText(['off the cuff']);
  await expect(page.locator('.entry .status')).toHaveText('Private');
  // Personal expressions with a meaning come before catalog cards in the plan
  await page.goto('/');
  await expect(page.locator('article.card .hero')).toHaveText('off the cuff');
});

test(
  'looking at a suggested match and coming back keeps the draft (R20)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/library/new');
    await page.fill('#term', 'circle back');
    await page.getByText('Add a meaning').click();
    await expect(page.locator('textarea').first()).toBeFocused();
    await page.locator('textarea').first().fill('my own words');
    await page.locator('button.match').first().click();
    await page.waitForURL(/\/library\/en-/);
    await wait(450);
    await page.locator('button.back').click();
    await page.waitForURL('**/library/new');
    await expect(page.locator('#term')).toHaveValue('circle back');
    await expect(page.locator('textarea').first()).toHaveValue('my own words');
    // Confirming the discard drops it
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await page.goto('/library/new');
    await expect(page.locator('#term')).toHaveValue('');
  }
);

test('without a meaning, an expression is kept but not studied', async ({ learner: { page } }) => {
  await page.goto('/library/new');
  await page.fill('#term', 'up in the air');
  await page.getByRole('switch', { name: 'Keep private' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/\/library\/u-/);
  await expect(page.getByText('Add a meaning to study this expression.')).toBeVisible();
});

test(
  'a half-typed expression gets similar ones, and only the same expression is called already in Fluent (R152)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/library/new');
    await page.fill('#term', 'circle ba');
    await expect(page.getByText('Similar expressions')).toBeVisible();
    await expect(page.getByText('Already in Fluent')).toHaveCount(0);
    await expect(page.locator('button.match').first()).toContainText('circle back');
    await page.fill('#term', 'Circle back');
    await expect(page.getByText('Already in Fluent')).toBeVisible();
    await expect(page.locator('button.match')).toHaveText(['circle back']);
    await expect(page.getByText('You can still save your own version, with your own meaning.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  }
);

test(
  'an expression saved without a meaning gets one later on its page, keeps its note and is then studied (R153)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await addExpression(page, 'up in the air', '', { note: 'board meeting, Tuesday' });
    const url = page.url();
    await expect(page.getByText('Add a meaning to study this expression.')).toBeVisible();
    await page.goto('/');
    await expect(page.locator('article.card .hero')).not.toHaveText('up in the air');

    // Its page leads to the same form, with the words and the note as they were (decision 0189)
    await page.goto(url);
    await page.getByRole('button', { name: 'Add a meaning' }).click();
    await page.waitForURL(/\/library\/u-[\w-]+\/edit$/);
    await expect(page.getByRole('heading', { name: 'Edit expression' })).toBeVisible();
    await expect(page.locator('#term')).toHaveValue('up in the air');
    const [meaning, note] = [page.locator('textarea').first(), page.locator('textarea').last()];
    await expect(meaning).toBeFocused();
    await expect(note).toHaveValue('board meeting, Tuesday');
    await expect(page.getByRole('switch', { name: 'Keep private' }), 'it stays private').toHaveCount(0);
    await meaning.fill('Not yet decided');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForURL(url);
    await expect(page.locator('.meaning')).toHaveText('Not yet decided');
    await expect(page.getByText('board meeting, Tuesday')).toBeVisible();
    await expect(page.locator('.meta')).toContainText('Private');
    const saved = await accountRecords<{ term: string; meaning: string; note: string; private: boolean }>(
      page,
      'personal'
    );
    expect(saved).toEqual([
      expect.objectContaining({ term: 'up in the air', meaning: 'Not yet decided', note: 'board meeting, Tuesday' })
    ]);
    // Now it has a meaning, it is studied first, as a new personal expression is
    await page.goto('/');
    await expect(page.locator('article.card .hero')).toHaveText('up in the air');
  }
);

test('Edit in the menu changes an expression already sent, and says the editor keeps what was sent', async ({
  learner: { page }
}) => {
  await Promise.all([
    addExpression(page, 'move the needle', 'Make a real difference', { keepPrivate: false }),
    page.locator('dialog[open]').getByRole('button', { name: 'Send to the editor' }).click()
  ]);
  await expect(page.locator('.meta')).toContainText('With editor');
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Edit expression' }).click();
  await page.waitForURL(/\/edit$/);
  await expect(page.getByText('Your changes stay with you. The editor keeps the version you sent.')).toBeVisible();
  await page.locator('textarea').first().fill('Make a difference people notice');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.waitForURL(/\/library\/u-[\w-]+$/);
  await expect(page.locator('.meaning')).toHaveText('Make a difference people notice');
  await expect(page.locator('.meta')).toContainText('With editor');
});

test(
  'Save asks before an expression goes to the editor; Cancel sends nothing and Keep private keeps it (R139)',
  { tag: ['@regression', '@C-SYNC-09'] },
  async ({ learner: { page } }) => {
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v1/submissions') && r.method() === 'POST') sent.push(r.url());
    });
    await page.goto('/library/new');
    await page.fill('#term', 'hold the line');
    await page.getByText('Add a meaning').click();
    await page.locator('textarea').first().fill('Keep prices where they are');
    await page.getByRole('button', { name: 'Save' }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByRole('heading')).toHaveText('Share “hold the line” with the editor?');
    await expect(sheet).toContainText('Your private note stays with you.');
    // Cancel: still on the form, as it was, and nothing saved or sent
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/library\/new$/);
    await expect(page.locator('#term')).toHaveValue('hold the line');
    // Keep private: saved for the learner alone
    await page.getByRole('button', { name: 'Save' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Keep private' }).click();
    await page.waitForURL(/\/library\/u-/);
    await expect(page.locator('.meta')).toContainText('Private');
    await wait(1500);
    expect(sent).toEqual([]);
    // Don't ask me again, then the next shared one goes at once; Settings brings the question back
    await page.goto('/library/new');
    await page.fill('#term', 'touch base');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.locator('dialog[open]').getByRole('switch', { name: 'Don’t ask me again' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Send to the editor' }).click();
    await page.waitForURL(/\/library\/u-/);
    await settingsSaved(page, { confirmShare: false });
    await page.goto('/settings/study');
    await expect(page.getByRole('switch', { name: 'Confirm before sending to the editor' })).not.toBeChecked();
  }
);

test('sharing with the editor: queued, with editor, then the admin’s decision reaches the phone @C-SYNC-09', async ({
  learner: { page },
  admin
}) => {
  const term = `touch base ${Date.now()}`;
  await Promise.all([
    addExpression(page, term, 'Make brief contact', { keepPrivate: false, note: 'never leaves the phone' }),
    page.locator('dialog[open]').getByRole('button', { name: 'Send to the editor' }).click()
  ]);
  await expect(page.locator('.meta')).toContainText(/Queued|With editor/);
  await expect
    .poll(
      async () => {
        return (await latestSubmissions(admin.call)).some((s) => s.term === term);
      },
      { timeout: 20_000 }
    )
    .toBe(true);
  const list = await latestSubmissions(admin.call);
  const mine = list.find((s) => s.term === term)!;
  expect(mine.meaning).toBe('Make brief contact');
  expect(JSON.stringify(list)).not.toContain('never leaves the phone');
  await admin.page.goto('/admin/#submissions');
  await admin.page.reload();
  // A decision cannot be taken back, so it asks first and says accepting publishes nothing (0185)
  let question = '';
  admin.page.once('dialog', (d) => ((question = d.message()), void d.accept()));
  await (await waitingSubmissionRow(admin.page, term)).getByRole('button', { name: 'Accept' }).click();
  await expect(admin.page.getByText(`“${term}” marked accepted.`)).toBeVisible();
  expect(question).toContain(`Accept “${term}”?`);
  expect(question).toContain('publish a release');
  await page.reload();
  await page.waitForSelector('.meta');
  await expect(page.locator('.meta')).toContainText('Accepted', { timeout: 15_000 });
});

test('a shared expression that is now in the catalog points to the official card (0117)', async ({
  learner: { page }
}) => {
  await Promise.all([
    addExpression(page, 'Circle back', 'Talk about it again later', { keepPrivate: false }),
    page.locator('dialog[open]').getByRole('button', { name: 'Send to the editor' }).click()
  ]);
  await expect(page.getByText('Now in Fluent')).toBeVisible();
  await expect(page.getByText('You can delete yours and study that one.')).toBeVisible();
  await page.getByRole('button', { name: 'See the official card' }).click();
  await page.waitForURL(/\/library\/en-/);
  await expect(page.getByText('Now in Fluent')).toHaveCount(0);
  // A private expression stays the learner's own business: no pointer
  await addExpression(page, 'circle back', 'Talk about it again later', { keepPrivate: true });
  await expect(page.locator('.meta')).toContainText('Private');
  await expect(page.getByText('Now in Fluent')).toHaveCount(0);
});

test(
  'deleting a personal expression asks first, names it, and Cancel keeps it (R13)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await addExpression(page, 'ballpark figure', 'A rough estimate');
    const url = page.url();
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Delete expression').click();
    const sheet = page.getByRole('dialog', { name: 'Delete “ballpark figure”?' });
    await expect(sheet.getByRole('heading')).toHaveText('Delete “ballpark figure”?');
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await wait(400);
    expect(page.url()).toBe(url);
    await page.goto('/library');
    await filter(page, 'Mine');
    await expect(page.locator('.entry .term')).toHaveText(['ballpark figure']);
  }
);

async function deleteExpression(page: Page, term: string) {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.locator('dialog[open]').getByText('Delete expression').click();
  await page
    .getByRole('dialog', { name: `Delete “${term}”?` })
    .getByRole('button', { name: 'Delete expression' })
    .click();
  await page.waitForURL((u) => !/\/library\/u-/.test(u.pathname));
}

test('deleting a personal expression removes it everywhere', async ({ learner: { page } }) => {
  await addExpression(page, 'ballpark figure', 'A rough estimate');
  await deleteExpression(page, 'ballpark figure');
  await page.goto('/library');
  await filter(page, 'Mine');
  await expect(page.locator('.entry')).toHaveCount(0);
  // An empty Mine leads to adding one, as the plus above does (decision 0189)
  await expect(page.getByRole('heading', { name: 'Your expressions' })).toBeVisible();
  await expect(page.getByText('Save an expression with its meaning to study it.')).toBeVisible();
  await page.getByRole('button', { name: 'Add an expression' }).click();
  await page.waitForURL('**/library/new');
});

test(
  'Undo skips a personal expression that was rated and then deleted in Library (R433)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await addExpression(page, 'ballpark figure', 'A rough estimate');
    await openTab(page, 'Study');
    await expect(page.locator('article.card .hero')).toHaveText('ballpark figure');
    await cardAtRest(page);
    await page.keyboard.press('2');
    await expect(page.locator('.toast button')).toHaveText('Undo');
    await openLibrary(page);
    await filter(page, 'Mine');
    await page.locator('.entry').click();
    await deleteExpression(page, 'ballpark figure');
    await openTab(page, 'Study');
    await expect(page.locator('article.card .hero')).toBeVisible();
    await expectNoUndo(page);
  }
);

/** Sign out inside the app, with no reload, and sign in as someone else in the same tab. */
async function changeLearner(page: Page) {
  await signOutInApp(page);
  const other = uniqueEmail('library-second');
  await toCodeSignIn(page);
  await page.fill('#email', other);
  await expect(page.locator('#email')).toHaveValue(other);
  const seen = codeCount(other);
  await page.click('button[type=submit]');
  await page.waitForURL('**/sign-in/code');
  await page.locator('.hidden-input').fill(await nextCode(other, seen));
  await toFirstCard(page); // a new account answers Your way first
  await wait(400);
}

test(
  'Undo stays unavailable to the next learner until they rate or hide a card (R434)',
  { tag: ['@regression', '@C-SIGNIN-11'] },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    await page.keyboard.press('2');
    await expect(page.locator('.toast button')).toHaveText('Undo');
    await changeLearner(page);
    await expectNoUndo(page);
  }
);

test(
  'a search stays with its account: after sign-out the next learner sees an empty Library search (R12)',
  {
    tag: ['@regression', '@C-SIGNIN-11']
  },
  async ({ learner: { page } }) => {
    await openLibrary(page);
    await page.fill('input[type=search]', 'first learner query');
    await expect(page.getByText('No expressions match', { exact: false })).toBeVisible();
    await openTab(page, 'Study');
    await changeLearner(page);
    await openLibrary(page);
    await expect(page.locator('input[type=search]')).toHaveValue('');
    await expect(page.getByText('first learner query', { exact: false })).toHaveCount(0);
  }
);

test('a new search starts at the top of its results, and Clear search empties it', async ({ learner: { page } }) => {
  await openLibrary(page);
  await page.locator('.list').evaluate((el) => el.scrollTo({ top: 6000 }));
  await wait(200);
  await page.fill('input[type=search]', 'a');
  await expect.poll(() => page.locator('.list').evaluate((el) => el.scrollTop)).toBe(0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('input[type=search]')).toHaveValue('');
});

test(
  'Library rows touch even before their first height measurements arrive (R291)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    // Capture the first layout in the same turn that inserts the rows, before ResizeObserver can correct it.
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        const rows = document.querySelectorAll('.vlist li');
        if (rows.length < 2) return;
        observer.disconnect();
        const boxes = Array.from(rows, (row) => row.getBoundingClientRect());
        const gaps = boxes.slice(1).map((box, i) => box.top - boxes[i]!.bottom);
        document.body.dataset.firstRowGaps = JSON.stringify(gaps);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await openLibrary(page);
    const gaps: number[] = JSON.parse((await page.locator('body').getAttribute('data-first-row-gaps'))!);
    expect(gaps.length).toBeGreaterThan(0);
    for (const gap of gaps) expect(Math.abs(gap)).toBeLessThan(1);
  }
);

test(
  'names and meanings are whole on the smallest phone, never cut with an ellipsis, and rows keep their places (R105)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openLibrary(page);
    await expect.poll(() => cutRows(page)).toEqual([]);
    expect(await rowsStack(page)).toBe(true);
    // A row grows with its text: two lines of a name and three of a meaning are taller than one of each
    const heights = await page
      .locator('.vlist li')
      .evaluateAll((rows) => rows.map((r) => (r as HTMLElement).offsetHeight));
    expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights));

    // Far down the list, and back up to the top, rows are still whole and in order
    await page.locator('.list').evaluate((el) => el.scrollTo({ top: 8000 }));
    await wait(300);
    expect(await cutRows(page)).toEqual([]);
    expect(await rowsStack(page)).toBe(true);

    // Back from an expression puts the list where it was
    const before = await rowInView(page);
    await page.locator(`.vlist li[data-id="${before.id}"] .entry`).click();
    await page.waitForURL(/\/library\/en-/);
    await screenSettled(page);
    await page.goBack();
    await page.waitForURL('**/library');
    await screenSettled(page);
    await expect.poll(() => rowInView(page)).toEqual(before);
    expect(await rowsStack(page)).toBe(true);

    await page.locator('.list').evaluate((el) => el.scrollTo({ top: 0 }));
    await wait(300);
    expect(await cutRows(page)).toEqual([]);
    expect(await rowsStack(page)).toBe(true);
  }
);

test(
  'Cancel and Back keep a private draft until I discard it (R209)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openLibrary(page);
    await page.getByRole('button', { name: 'Add expression' }).click();
    await page.fill('#term', 'weigh the options');
    await page.getByRole('switch', { name: 'Keep private' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    const question = page.locator('dialog[open] .confirm .title');
    await expect(question).toBeVisible();
    expect(
      await question.evaluate((el) => {
        const text = el.firstChild!;
        const range = document.createRange();
        const at = text.textContent!.indexOf('expression');
        range.setStart(text, at);
        range.setEnd(text, at + 10);
        return range.getClientRects().length;
      })
    ).toBe(1);
    await page.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.locator('#term')).toHaveValue('weigh the options');
    await expect(page.getByRole('switch', { name: 'Keep private' })).toBeChecked();
    await page.goBack();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(page).toHaveURL(/\/library$/);
  }
);

test(
  'tapping Library again returns to the top of the filtered list (R210)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openLibrary(page);
    const list = page.locator('.list');
    const q = page.locator('input[type=search]');
    await q.fill('a');
    for (const reducedMotion of ['reduce', 'no-preference'] as const) {
      await page.emulateMedia({ reducedMotion });
      await list.evaluate((el) => (el.scrollTop = 1200));
      await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
      await page.locator('.tabs a[href="/library"]').click();
      await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(0);
      await expect(q).toHaveValue('a');
    }
  }
);

test(
  'Library filters and results stay within reach at triple text in every language (R323)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const [language, code] of LANGUAGES) {
      await useInterface(page, language, code);
      await page.goto('/library');
      const row = page.locator('.entry .term').first();
      await expect(row).toBeVisible();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '300%';
      });
      await settled(page);
      const scroll = page.locator('[data-tab-scroll]');
      await expect(scroll).toHaveCount(1);
      expect.soft(await scroll.evaluate((el) => el.clientHeight), language).toBeGreaterThan(200);
      const filters = page.getByRole('radio');
      await expect(filters).toHaveCount(3);
      // All three choices should be visible together, even before scrolling down to results.
      const room = await filters
        .last()
        .evaluate((el) => el.closest('.surface')!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom);
      expect.soft(room, language).toBeGreaterThanOrEqual(0);

      for (const item of [...(await filters.all()), row]) {
        await item.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await settled(page);
        const reachable = await item.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return !!document
            .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
            ?.closest('button')
            ?.contains(el);
        });
        expect.soft(reachable, language + ' ' + (await item.textContent())).toBe(true);
      }
      await page.locator('.tabs a[href="/library"]').click();
      await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBe(0);
      await expect(page.getByRole('searchbox')).toBeInViewport();
    }
  }
);

test(
  'measuring a new window of Library rows never starts a resize loop (R324)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    await openLibrary(page);
    await page.getByRole('searchbox').fill('a');
    // These jumps keep bringing rows with unknown heights into view. The console fixture catches
    // a second resize at the same depth in one frame. Also check what is actually under the finger.
    const gaps = await page.locator('.list').evaluate(async (list) => {
      const blank: number[] = [];
      const r = list.getBoundingClientRect();
      for (const offset of [8400, 16800, 25200, 0, 33600, 42000, 50400, 0]) {
        list.scrollTop = offset;
        for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame);
        if (!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.entry')) blank.push(offset);
      }
      return blank;
    });
    expect(gaps).toEqual([]);
    expect(await rowsStack(page)).toBe(true);
  }
);

test(
  'opening Library measures ordinary names and meanings together before paint (R338)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    // Count layout reads before the first paint of each line. A slow CPU must do
    // the same work as a fast one. A font or resize arriving later is a new frame.
    await page.evaluate(async () => {
      await document.fonts.ready;
      const proto = Element.prototype;
      const width = Object.getOwnPropertyDescriptor(proto, 'scrollWidth')!;
      const first = new Map<Element, number>();
      const measured = new WeakSet<Element>();
      let frame = 0;
      Object.defineProperty(proto, 'scrollWidth', {
        ...width,
        get(this: Element) {
          if (!measured.has(this) && this.matches('.entry .term, .entry .meaning')) {
            first.set(this, (first.get(this) ?? 0) + 1);
            if (!frame)
              frame = requestAnimationFrame(() => {
                frame = 0;
                for (const [el, n] of first) {
                  measured.add(el);
                  if (!el.hasAttribute('data-tight')) el.setAttribute('data-first-reads', String(n));
                }
                first.clear();
              });
          }
          return width.get!.call(this);
        }
      });
    });
    await openLibrary(page);
    await expect(page.locator('.entry .meaning[data-first-reads]').first()).toBeVisible();
    const counts = await page
      .locator('.entry [data-first-reads]')
      .evaluateAll((nodes) => nodes.map((n) => Number(n.getAttribute('data-first-reads'))));
    expect(counts.length).toBeGreaterThan(1);
    expect(Math.max(...counts)).toBe(1);
    expect(await cutRows(page)).toEqual([]);
    expect(await rowsStack(page)).toBe(true);
  }
);

test(
  'Mine shows how to make a private expression ready to study, even offline (R351)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    await addExpression(page, 'give it some thought');
    const url = page.url();
    await page.goto('/library');
    await filter(page, 'Mine');
    const row = page.locator('.entry').first();
    await expect(row.locator('.status')).toHaveText('Private');
    await expect(row).toContainText('Add a meaning to study this expression.');
    await context.setOffline(true);
    await row.click();
    await page.getByRole('button', { name: 'Add a meaning', exact: true }).click();
    await page.locator('textarea').first().fill('Consider it carefully.');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForURL(url);
    await page.goto('/library');
    await filter(page, 'Mine');
    await expect(row).toContainText('Consider it carefully.');
    await expect(row).not.toContainText('Add a meaning');
  }
);

test(
  'Search keeps its own name while a learner types, clears and tries again (R352)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await openLibrary(page);
    const input = page.getByRole('searchbox');
    await expect(input).toHaveAccessibleName('Search');
    await input.fill('zyx');
    await expect(page.locator('.list')).toContainText('No expressions match');
    await expect(input).toHaveAccessibleName('Search');
    const clear = page.locator('.search').getByRole('button', { name: 'Clear search' });
    await clear.focus();
    await page.keyboard.press('Enter');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('');
    await expect(page.locator('.entry').first()).toBeVisible();
  }
);

test(
  'if every card is hidden, All still leads to Restore offline (R353)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    await coverCatalog(page, 'hidden');
    await context.setOffline(true);
    await page.goto('/library');
    await expect(page.locator('.list .empty')).toBeAttached();
    const hidden = page.getByRole('button', { name: 'See hidden cards' });
    await expect(hidden).toBeVisible();
    await hidden.click();
    const row = page.locator('.entry').first();
    const term = await row.locator('.term').innerText();
    await row.click();
    await page.getByRole('button', { name: 'Restore to study' }).click();
    await expect(page.getByText('Hidden from study')).toHaveCount(0);
    await page.goto('/library');
    await filter(page, 'All');
    await expect(page.locator('.entry')).toHaveCount(1);
    await expect(row.locator('.term')).toHaveText(term);
  }
);

test(
  'a selected filter shows every letter even between two pixel widths (R354)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await useInterface(page, 'Français', 'fr');
    await page.goto('/library');
    await expect(page.locator('.entry').first()).toBeVisible();
    const mine = page.getByRole('radio', { name: 'Les miennes', exact: true });
    await mine.click();
    await expect(mine).toBeChecked();
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    for (const width of [320, 362, 368, 372, 390, 440]) {
      await page.setViewportSize({ width, height: 844 });
      await settled(page);
      for (const option of await page.getByRole('radio').all()) {
        await option.click();
        await expect(option).toBeChecked();
        const cut = await option.evaluate((button) => {
          const label = button.querySelector<HTMLElement>('.label')!;
          const range = document.createRange();
          range.selectNodeContents(label.firstChild!);
          // CSS rounds scrollWidth and clientWidth to whole pixels. WebKit can draw an ellipsis for a fraction.
          const box =
            getComputedStyle(label).overflowX === 'visible'
              ? button.getBoundingClientRect()
              : label.getBoundingClientRect();
          const text = range.getBoundingClientRect();
          return text.left < box.left - 0.02 || text.right > box.right + 0.02 ? label.innerText : null;
        });
        expect.soft(cut, 'visible labels at ' + width + ' pt').toBeNull();
      }
    }
  }
);

test(
  'a draft written offline explains the sharing choice without claiming it has been sent (R362)',
  { tag: '@regression' },
  async ({ learner: { page }, context }) => {
    await offlineReady(page);
    await context.setOffline(true);
    await page.goto('/library/new');
    const toggle = page.getByRole('switch', { name: 'Keep private' });
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await expect.soft(toggle).not.toHaveAccessibleDescription(/^Sent to the editor/);
    await page.fill('#term', 'under discussion');
    await expect.soft(toggle).toHaveAccessibleDescription(/save.*editor.*note.*private/i);
    await toggle.click();
    await expect(toggle).toHaveAccessibleDescription('Only you see it. It’s never sent to the editor.');
    await expect(toggle).toBeChecked();
    expect(await accountRecords(page, 'outbox')).toEqual([]);
  }
);

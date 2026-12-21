/**
 * First half of the update rehearsal (decision 0108): a learner installs a release that phones still run and studies
 * with it. tools/release/rehearse-upgrade.mjs copies this file into a checkout of that release's commit, as
 * tests/browser/upgrade-base.spec.ts, and runs it there with that commit's own Worker and sign-in helpers, so the
 * phone holds exactly what that release writes. It uses only helpers every release since generation 3 has.
 */
import { rmSync, writeFileSync } from 'node:fs';
import { test } from '@playwright/test';
import * as fluent from '../support/fluent.ts';
import { historyCount, onScreen, openPhone, phonePage, type BaseResult, type PhoneProject } from './phone.ts';

/** Helpers that only some releases have (quietPrompts and finishSession came with generation 4) */
type Helper = (...args: unknown[]) => Promise<unknown>;
const helpers = fluent as unknown as Record<string, Helper | undefined>;

test('update rehearsal: a learner installs the base release and studies', async ({}, testInfo) => {
  test.setTimeout(300_000);
  const profile = process.env.REHEARSAL_PROFILE;
  const resultFile = process.env.REHEARSAL_RESULT;
  if (!profile || !resultFile) throw new Error('run this through tools/release/rehearse-upgrade.mjs');
  // Every attempt starts on a new phone
  rmSync(profile, { recursive: true, force: true });
  const project = testInfo.project.name as PhoneProject;
  let phone = await openPhone(project, profile);
  try {
    await fluent.fakeHumanCheck(phone);
    await helpers.quietPrompts?.(phone);
    const page = await phonePage(phone);
    const email = `rehearsal-${Date.now().toString(36)}@example.com`;
    await test.step('Sign in on the old release', () => fluent.signIn(page, email));
    // finishSession navigates to Settings. Leave the first page intact while its worker takes control.
    let ready = page;
    try {
      await test.step('Wait for the first offline install', () => fluent.offlineReady(ready));
    } catch (error) {
      // Generation 4's first setup can stall for good (R54, fixed in generation 5) until the service worker restarts.
      // A learner on that release gets out by closing and opening the app, so the rehearsal does the same, once.
      if (!process.env.REHEARSAL_SETUP_CAN_STALL) throw error;
      testInfo.annotations.push({ type: 'R54', description: 'first setup stalled; the app was closed and opened' });
      await phone.close();
      phone = await openPhone(project, profile);
      await fluent.fakeHumanCheck(phone);
      await helpers.quietPrompts?.(phone);
      ready = await phonePage(phone);
      await ready.goto(`${fluent.BASE}/`);
      await fluent.offlineReady(ready);
    }
    if (helpers.finishSession) {
      await test.step('Study on the installed release', () => helpers.finishSession!(ready));
      await test.step('Confirm the studied phone is still ready offline', () => fluent.offlineReady(ready));
    }
    const result: BaseResult = { email, onScreen: await onScreen(ready), history: await historyCount(ready) };
    writeFileSync(resultFile, JSON.stringify(result, null, 2));
  } finally {
    await phone.close();
  }
});

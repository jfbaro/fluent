/**
 * Entry point of the learner: installs usage and fault handlers, applies the saved look, keeps Chrome's install
 * prompt, then mounts the app. Nothing here waits for the network (rule 26).
 */
import { watchWords } from '@fluent/shared/fit-text';
import { mount } from 'svelte';
import './styles/base.css';
import App from './App.svelte';
import { app } from './lib/app.svelte.ts';
import { applyStoredAppearance } from './lib/settings.svelte.ts';
import { usage } from './lib/usage/usage.ts';
import { homeScreen } from './lib/platform/home-screen.svelte.ts';
import { pageGeneration } from './lib/study/content.ts';
import { beginRun } from './lib/usage/last-run.ts';
import { platform } from './lib/platform/platform.ts';

usage.installGlobalHandlers();
// A crash, or a launch that never got to its first screen, is found here at the next launch (decision 0116). Phones
// only: a computer can show two Fluent windows at once, and the one still open would read as the other's crash.
const last = platform() === 'other' ? null : beginRun(pageGeneration());
if (last) usage.fault(last.kind, null, last.where, last.generation);
applyStoredAppearance();
// Chrome's install prompt fires early; it is kept for the Add to Home Screen note (decision 0024).
homeScreen.listen();
const target = document.getElementById('app');
if (target) {
  watchWords(target);
  mount(App, { target });
  void app.start();
}

import { mount } from 'svelte';
import './styles/base.css';
import App from './App.svelte';
import { app } from './lib/app.svelte.ts';
import { applyStoredAppearance } from './lib/settings.svelte.ts';
import { usage } from './lib/usage.ts';
import { homeScreen } from './lib/home-screen.svelte.ts';

usage.installGlobalHandlers();
applyStoredAppearance();
// Chrome's install prompt fires early; it is kept for the Add to Home Screen note (decision 0019).
homeScreen.listen();
const target = document.getElementById('app');
if (target) {
  mount(App, { target });
  void app.start();
}

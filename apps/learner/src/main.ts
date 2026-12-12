import { mount } from 'svelte';
import './styles/base.css';
import App from './App.svelte';
import { app } from './lib/app.svelte.ts';
import { applyStoredAppearance } from './lib/settings.svelte.ts';

applyStoredAppearance();
const target = document.getElementById('app');
if (target) {
  mount(App, { target });
  void app.start();
}

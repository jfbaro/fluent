/**
 * Entry point of the admin: mounts the app and starts the word watcher that keeps whole words together.
 */
import { watchWords } from '@fluent/shared/fit-text';
import { mount } from 'svelte';
import './styles/admin.css';
import App from './App.svelte';

const target = document.getElementById('app');
if (target) {
  watchWords(target);
  mount(App, { target });
}

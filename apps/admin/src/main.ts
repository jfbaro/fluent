import { watchWords } from '@fluent/shared/fit-text';
import { mount } from 'svelte';
import './styles/admin.css';
import App from './App.svelte';

const target = document.getElementById('app');
if (target) {
  watchWords(target);
  mount(App, { target });
}

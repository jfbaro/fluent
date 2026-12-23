/** Guard the learner’s shared text roles on every screen, including those loaded on demand (0271, 0313). */
import { globSync, readFileSync } from 'node:fs';
import { parse } from 'svelte/compiler';
import { expect, it } from 'vitest';

const roles = new Set(['group-title', 'caption', 'sheet-body', 'empty-title', 'field-label']);
const headings = new Set(['group-title', 'sheet-title', 'state-title', 'empty-title', 'hero']);
const typography = /^(font($|-)|letter-spacing|line-height|text-align|text-wrap|text-indent)/;

// A vertical gap is fine. Side margins and padding belong to the container.
function inset({ property, value }) {
  if (/^(margin|padding)-(inline|left|right)/.test(property)) return value !== '0';
  if (property !== 'margin' && property !== 'padding') return false;
  const [top, right = top, , left = right] = value.trim().split(/\s+/);
  return right !== '0' || left !== '0';
}

// Include a local name on the same element, such as .note on <p class="caption note">.
function violations(source) {
  const { fragment, css } = parse(source, { modern: true });
  const names = new Set(roles);
  const errors = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'RegularElement') {
      const value = node.attributes.find((a) => a.name === 'class')?.value;
      const classes = Array.isArray(value) ? value.flatMap((v) => (v.type === 'Text' ? v.data.split(/\s+/) : [])) : [];
      if (node.name === 'h2' && !classes.some((name) => headings.has(name))) errors.push('h2 without a shared role');
      if (classes.some((name) => roles.has(name))) classes.forEach((name) => names.add(name));
    }
    Object.values(node).forEach(visit);
  }
  visit(fragment);

  function check(rule) {
    if (!rule.block) return;
    rule.block.children.forEach(check);
    if (rule.type !== 'Rule') return;
    const protectedText = rule.prelude.children.some((selector) =>
      selector.children
        .at(-1)
        .selectors.some(
          (s) => (s.type === 'ClassSelector' && names.has(s.name)) || (s.type === 'TypeSelector' && s.name === 'h2')
        )
    );
    if (!protectedText) return;
    for (const d of rule.block.children) {
      if (d.type === 'Declaration' && (typography.test(d.property) || inset(d))) errors.push(d.property);
    }
  }
  css?.children.forEach(check);
  return errors;
}

it('new learner screens and components leave shared type to the base stylesheet', () => {
  const errors = [];
  for (const file of globSync('apps/learner/src/**/*.svelte')) {
    for (const error of violations(readFileSync(file, 'utf8'))) errors.push(file + ' ' + error);
  }
  expect(errors).toEqual([]);
});

it('checks headings and local names inside media queries but permits layout and child controls', () => {
  expect(
    violations(`<h2>Title</h2><p class="caption note">More</p>
    <style>
      @media (width < 360px) { .other, .group .note { margin-block: 0; line-height: 1 } }
      .caption { padding: 4px 0; margin: 10px 4px 0 }
      .caption button { font-weight: 500 }
    </style>`)
  ).toEqual(['h2 without a shared role', 'line-height', 'margin']);
});

function outsideScale(file, source) {
  const errors = [];
  const allowed = {
    'font-size': /^(?:100%|inherit|calc\(1em \* var\(--fit, 1\)\))$|var\(--fs-/,
    font: /^(?:inherit|-apple-system-body|500 var\(--fs-caption\).+'Google Sans'.+)$/s,
    'font-weight': /^(400|600|700|inherit)$/,
    'letter-spacing': /^(?:normal|inherit|var\(--track-\w+\))$/,
    'line-height': /^(?:1|1\.06|1\.1|1\.2|1\.35|1\.45|inherit)$/
  };
  function check(rule) {
    if (!rule.block || rule.name === 'font-face') return;
    rule.block.children.forEach(check);
    for (const { property, value } of rule.block.children) {
      if (!Object.hasOwn(allowed, property)) continue;
      // An invisible copy measures the selected width in Safari (0255).
      if (file.endsWith('/Segmented.svelte') && property === 'line-height' && value === '1px') continue;
      // The install drawing's labels are part of the picture and scale with it; the steps beside it carry the words (0361).
      if (file.endsWith('/InstallScene.svelte') && property === 'font-size' && /^\d+(?:\.\d+)?px$/.test(value))
        continue;
      if (!allowed[property].test(value) || (property === 'font-size' && /\d(?:px|pt|rem)\b/.test(value)))
        errors.push(property + ' ' + value);
    }
  }
  const component = file.endsWith('.css') ? '<style>' + source + '</style>' : source;
  parse(component, { modern: true }).css?.children.forEach(check);
  return errors;
}

it('keeps every learner style on a shared type size, weight, tracking and leading', () => {
  const errors = [];
  for (const file of globSync([
    'apps/learner/src/**/*.{svelte,css}',
    'packages/shared/src/components/*.svelte',
    'packages/shared/src/base.css'
  ])) {
    for (const error of outsideScale(file, readFileSync(file, 'utf8'))) errors.push(file + ' ' + error);
  }
  expect(errors).toEqual([]);
});

it('catches loose type even at a breakpoint or without a trailing semicolon', () => {
  expect(
    outsideScale(
      'Example.svelte',
      `<style lang="css">
    @media (width < 360px) { p { font-size: min(14px,var(--fs-row)); font-weight: 650 } }
    small { letter-spacing: -.01em; line-height: 1.37 }
  </style>`
    )
  ).toEqual(['font-size min(14px,var(--fs-row))', 'font-weight 650', 'letter-spacing -.01em', 'line-height 1.37']);
});

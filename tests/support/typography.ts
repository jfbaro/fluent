/** Check the learner's words, clipping and shared size roles in both phone engines (0060, 0317). */
import type { Page } from '@playwright/test';
/** A word the browser broke across two lines, and whether it would have fit on a line of its own */
interface BrokenWord {
  word: string;
  fits: boolean;
  where: string;
}

/**
 * How the browser broke the text inside `selector`, other than in the swipe labels that wait off the card: every word
 * (split at spaces) that it broke across two lines, and the text it is allowed to hyphenate.
 */
export async function lineBreaks(
  page: Page,
  selector: string
): Promise<{ broken: BrokenWord[]; hyphenated: string[] }> {
  return page.evaluate((sel) => {
    const broken: BrokenWord[] = [];
    const hyphenated = new Set<string>();
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${el.textContent?.trim().slice(0, 30)}"`;
    for (const root of document.querySelectorAll(sel)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement!;
        if (
          el.closest('.label[aria-hidden], .layer.under, [inert], .visually-hidden, .bold, .turn:not(:focus-visible)')
        )
          continue;
        const text = node.textContent ?? '';
        if (!text.trim()) continue;
        const style = getComputedStyle(el);
        if ((style.getPropertyValue('hyphens') || style.getPropertyValue('-webkit-hyphens')) === 'auto')
          hyphenated.add(describe(el));
        for (const m of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0);
          if (new Set(rects.map((r) => Math.round(r.top))).size < 2) continue;
          // The line is the content box of the nearest block around the text. A flex item squeezed narrower than its
          // words by its neighbours does not count: the line is then the whole row's. A grid track is a column the
          // layout chose (the top bar's title between its buttons), so it is the line. Zoom and scale included.
          const shrinks = (box: Element) => /^(inline-)?flex$/.test(getComputedStyle(box.parentElement!).display);
          let block = el;
          while (['inline', 'contents'].includes(getComputedStyle(block).display) && block.parentElement)
            block = block.parentElement;
          const where = describe(block);
          while (block.parentElement && shrinks(block)) block = block.parentElement;
          const box = getComputedStyle(block);
          const scale = block.getBoundingClientRect().width / (block.offsetWidth || 1);
          const line = (block.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight)) * scale;
          const width = rects.reduce((sum, r) => sum + r.width, 0);
          broken.push({ word: m[0], fits: width < line - 1, where });
        }
      }
    }
    return { broken, hyphenated: [...hyphenated] };
  }, selector);
}

/** Pieces of the text of `selector` (split at spaces) that the browser broke across two lines */
export async function splitWords(page: Page, selector: string): Promise<string[]> {
  return (await lineBreaks(page, selector)).broken.map((b) => b.word);
}

/**
 * Words on screen broken across two lines although they fit on a line of their own, and text that may be hyphenated
 * (decision 0060). Only a word wider than a whole line may break.
 */
export async function brokenWords(page: Page): Promise<string[]> {
  const { broken, hyphenated } = await lineBreaks(page, '.screen');
  return [
    ...broken.filter((b) => b.fits).map((b) => `"${b.word}" is broken in ${b.where}`),
    ...hyphenated.map((where) => `${where} may add hyphens`)
  ];
}

/** Measure the computed roles in this engine, with the active root text size. Check ink inside
 * each clipping boundary. A scrollable parent may hide rows vertically until they are scrolled. */
export async function textIssues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const issues = new Set<string>();
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;contain:strict';
    const root = getComputedStyle(document.documentElement);
    const tokens = Array.from(root).filter((name) => name.startsWith('--fs-'));
    for (const token of tokens) {
      const span = document.createElement('span');
      span.style.fontSize = 'var(' + token + ')';
      probe.append(span);
    }
    document.body.append(probe);
    const sizes = [...probe.children].map((child) => parseFloat(getComputedStyle(child).fontSize));
    probe.remove();
    if (!sizes.length) throw Error('Missing shared text roles');
    const roles: Record<string, string> = {
      'group-title': 'subhead',
      'sheet-title': 'heading',
      'state-title': 'title',
      'screen-title': 'screen',
      'screen-lead': 'reading',
      caption: 'subhead',
      'sheet-body': 'subhead',
      'empty-title': 'list-title',
      'field-label': 'subhead'
    };
    function textRole(el: HTMLElement) {
      if (el.matches('.welcome .expression')) return 'screen';
      if (el.matches('.bar h1.title, form.typing .screen-title')) return 'bar';
      if (el.matches('.definition .term')) return 'row';
      if (el.matches('.definition .meaning')) return 'subhead';
      return [...el.classList].map((name) => roles[name]).find(Boolean);
    }
    function sizeOf(role: string) {
      const size = sizes[tokens.indexOf('--fs-' + role)];
      if (!size) throw Error('Missing text role ' + role);
      return size;
    }
    // Inputs and tabs can live outside text nodes or the current screen.
    for (const [selector, role] of [
      ['.screen input[type=email]', 'row'],
      ['.screen input[type=search]', 'callout'],
      ['.screen #term', 'heading'],
      ['.screen textarea', 'callout'],
      ['.tabs .name', 'tab']
    ] as const) {
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        if (!el.getClientRects().length || el.closest('[inert]')) continue;
        const style = getComputedStyle(el);
        const fit = role === 'tab' ? parseFloat(style.getPropertyValue('--fit')) || 1 : 1;
        if (Math.abs(parseFloat(style.fontSize) - sizeOf(role) * fit) > 0.1)
          issues.add(selector + ' off its ' + role + ' role at ' + style.fontSize);
        if (role === 'tab' && el.scrollWidth > el.clientWidth + 1) issues.add(el.innerText + ' clipped in its tab');
      }
    }
    const walker = document.createTreeWalker(document.querySelector('.screen')!, NodeFilter.SHOW_TEXT);
    let count = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      const content = node.textContent!.trim();
      if (!content || el.closest('.label[aria-hidden], .visually-hidden, .bold, [inert], .turn:not(:focus-visible)'))
        continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || !el.getClientRects().length) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0);
      if (!lines.length) continue;
      count++;
      const tag = el.tagName + ' ' + content.slice(0, 36);
      const font = parseFloat(style.fontSize);
      const fit = parseFloat(style.getPropertyValue('--fit')) || 1;
      const role = textRole(el);
      const base = role ? [sizeOf(role)] : sizes;
      const allowed = [...base, ...base.map((size) => size * fit)];
      if (el.closest('[data-tight="fit"]')) allowed.push(parseFloat(style.getPropertyValue('--word-size')));
      if (el.closest('.brand')) allowed.push(parseFloat(style.getPropertyValue('--tap')));
      if (el.closest('.axis-tick')) allowed.push(innerWidth * 0.042);
      if (el.closest('.avatar,.preview') && style.getPropertyValue('--diameter'))
        allowed.push(parseFloat(style.getPropertyValue('--diameter')) * 0.38);
      if (!allowed.some((size) => Math.abs(font - size) < 0.1)) issues.add(tag + ' off scale at ' + style.fontSize);
      if (!['400', '600', '700'].includes(style.fontWeight) && !style.fontFamily.includes('Google Sans'))
        issues.add(tag + ' weight ' + style.fontWeight);
      for (let p: HTMLElement | null = el; p; p = p.parentElement) {
        const box = getComputedStyle(p);
        const rect = p.getBoundingClientRect();
        if (box.display === 'none' || box.opacity === '0') break;
        if (box.overflowX !== 'visible' && lines.some((r) => r.left < rect.left - 1 || r.right > rect.right + 1))
          issues.add(tag + ' clipped horizontally by ' + p.className);
        if (box.overflowY === 'auto' || box.overflowY === 'scroll') break;
        if (box.overflowY !== 'visible' && lines.some((r) => r.top < rect.top - 2 || r.bottom > rect.bottom + 2))
          issues.add(tag + ' clipped vertically by ' + p.className);
      }
      if (lines.some((r) => r.left < -1 || r.right > innerWidth + 1)) issues.add(tag + ' off screen');
    }
    if (!count) issues.add('Nothing to read');
    return [...issues];
  });
}

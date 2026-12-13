// Svelte 5 trims the whitespace at the start and end of a block ({#if}, {#each}, {:else} and the rest). Text that
// leans on that whitespace loses its space: "{#if a}{a} · {/if}{b}" shows "a ·b" and "{a}{#if b} · {b}{/if}" shows
// "a· b" (R30 found two on screen). This reads every template in the learner and the admin and lists each place
// where a space at a block's edge is what keeps its text apart from the text beside the block. Fix one by keeping
// the separator inside one expression, such as {' · '}, or by joining the parts in script.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** Every .svelte file under a folder */
function templates(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return templates(path);
    return entry.name.endsWith('.svelte') ? [path] : [];
  });
}

/** The fragments a block holds: an if's two branches, an each's body and fallback, an await's three states, a key's content */
function fragments(block) {
  return ['consequent', 'alternate', 'body', 'fallback', 'pending', 'then', 'catch', 'fragment']
    .map((key) => block[key])
    .filter((fragment) => fragment?.nodes);
}

const words = (node) => node?.type === 'Text' && node.data.trim() !== '';
/** Inline content that ends right where the block starts, or starts right where it ends */
const endsInline = (node) => node?.type === 'ExpressionTag' || (node?.type === 'Text' && /\S$/.test(node.data));
const startsInline = (node) => node?.type === 'ExpressionTag' || (node?.type === 'Text' && /^\S/.test(node.data));

/** The text nodes, at any depth, whose space at a block's edge Svelte drops between two pieces of text */
function droppedSpaces(nodes) {
  return nodes.flatMap((node, i) => {
    if (!node.type.endsWith('Block')) return node.fragment?.nodes ? droppedSpaces(node.fragment.nodes) : [];
    return fragments(node).flatMap(({ nodes: inside }) => {
      const first = inside[0];
      const last = inside[inside.length - 1];
      return [
        ...(words(first) && /^\s/.test(first.data) && endsInline(nodes[i - 1]) ? [first] : []),
        ...(words(last) && /\s$/.test(last.data) && startsInline(nodes[i + 1]) ? [last] : []),
        ...droppedSpaces(inside)
      ];
    });
  });
}

const parsed = (markup) => parse(markup, { modern: true }).fragment.nodes;

describe('templates keep the spaces between words', () => {
  it('no text relies on a space that Svelte drops at the edge of a block', () => {
    const files = ['apps/learner/src', 'apps/admin/src'].flatMap((dir) => templates(join(root, dir)));
    expect(files.length).toBeGreaterThan(20);
    const found = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      const line = (offset) => source.slice(0, offset).split('\n').length;
      return droppedSpaces(parsed(source)).map((text) => `${relative(root, file)}:${line(text.start)}`);
    });
    expect(found).toEqual([]);
  });

  it('finds the shapes that lost their space on screen, and passes the fix', () => {
    expect(droppedSpaces(parsed('<p>{#if a}{a} · {/if}{b}</p>'))).toHaveLength(1);
    expect(droppedSpaces(parsed('<p>{a}{#if b} · {b}{/if}</p>'))).toHaveLength(1);
    expect(droppedSpaces(parsed("<p>{#if a}{a}{' · '}{/if}{b}</p>"))).toHaveLength(0);
    expect(droppedSpaces(parsed('<p>{#if a}\n  {a}\n{/if}</p>'))).toHaveLength(0);
  });
});

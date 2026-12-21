import { describe, expect, it } from 'vitest';
import { checkContext, checkReport, cleanMessage, ownFrames } from './fault-reports.ts';

const ORIGIN = 'https://fluent.example';

describe('fault reports (decision 0481)', () => {
  it('leaves only the browser’s own wording in a message', () => {
    expect(cleanMessage("Cannot read properties of undefined (reading 'note')")).toBe(
      'Cannot read properties of undefined (reading <text>)'
    );
    expect(cleanMessage('Failed for jean@example.com at https://a.example/b?c=1 after 1500 ms')).toBe(
      'Failed for <email> at <link> after # ms'
    );
    expect(cleanMessage('“Olá” and «salut» and `x` and ‘y’')).toBe('<text> and <text> and <text> and <text>');
    expect(cleanMessage('Token a1b2c3d4e5f6a7b8c9d0e1f2a3 refused')).toBe('Token <id> refused');
    expect(cleanMessage('Ação não permitida')).toBe('A??o n?o permitida');
    expect(cleanMessage('ab '.repeat(200))).toHaveLength(200);
    expect(cleanMessage({ message: 'no' })).toBe('');
  });

  it('keeps every place in Fluent’s own scripts a Chrome or Safari stack names, and no other site', () => {
    const chrome = `TypeError: x\n    at f (${ORIGIN}/assets/index-a1.js:1:200)\n    at chrome-extension://abc/x.js:1:1\n    at g (${ORIGIN}/assets/vendor-b2.js:3:4)`;
    expect(ownFrames(chrome, ORIGIN)).toEqual(['index-a1.js:1:200', 'vendor-b2.js:3:4']);
    const safari = `f@${ORIGIN}/assets/index-a1.js:1:200\ng@https://other.example/assets/x.js:1:2\n@${ORIGIN}/sw.js:9:9`;
    expect(ownFrames(safari, ORIGIN)).toEqual(['index-a1.js:1:200', 'sw.js:9:9']);
    const deep = Array.from({ length: 40 }, (_, i) => `at f (${ORIGIN}/assets/a.js:${i + 1}:1)`).join('\n');
    expect(ownFrames(deep, ORIGIN)).toHaveLength(30);
    expect(ownFrames(undefined, ORIGIN)).toEqual([]);
  });

  it('checks a received report field by field and cleans its message again', () => {
    const report = {
      kind: 'promise',
      name: 'AbortError',
      where: 'save',
      generation: 3,
      at: 1000,
      message: 'Saved "my note"',
      frames: ['a.js:1:2', 'not a frame', 7],
      trail: [[5, 'screen.study'], [-1, 'rating.knew'], [2, 'Card 12'], 'x'],
      reported: true,
      extra: 'dropped'
    };
    expect(checkReport(report, 0, 2000)).toEqual({
      kind: 'promise',
      name: 'AbortError',
      where: 'save',
      generation: 3,
      at: 1000,
      message: 'Saved <text>',
      frames: ['a.js:1:2'],
      trail: [[5, 'screen.study']],
      reported: true
    });
    expect(checkReport({ ...report, at: 3000 }, 0, 2000)).toBeNull();
    expect(checkReport({ ...report, kind: 'other' }, 0, 2000)).toBeNull();
    expect(checkReport({ ...report, name: 'not a name' }, 0, 2000)).toBeNull();
    expect(checkContext({ release: '12·a1', platform: 'ios', interfaceLanguage: 'pt-BR', note: 'x' })).toEqual({
      release: '12·a1',
      platform: 'ios',
      interfaceLanguage: 'pt-BR'
    });
  });
});

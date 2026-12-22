// One job lost its whole hour installing its browser from a slow mirror (22 December 2026), and a re-run of one job
// does not count for Full. These run the installer with made-up commands, and keep every browser job on it.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';
import { installBrowsers } from './install-browsers.mjs';

/** An installer whose commands answer what `answer` says, and the commands it ran */
function install(answer) {
  const ran = [];
  const lines = [];
  const run = (command) => {
    const text = command.join(' ');
    ran.push(text);
    return answer(text, ran);
  };
  return { ran, lines, go: () => installBrowsers(['webkit'], { run, log: (line) => lines.push(line) }) };
}
const count = (ran, text) => ran.filter((command) => command.includes(text)).length;

describe('installing the browsers of a job', () => {
  it('installs once, with a time limit on each half, when nothing goes wrong', () => {
    const { ran, go } = install(() => true);
    go();
    expect(ran).toHaveLength(2);
    expect(ran[0]).toMatch(/^sudo timeout --kill-after=10s 3m .*cli\.js install-deps webkit$/);
    expect(ran[1]).toMatch(/^timeout --kill-after=10s 3m .*cli\.js install webkit$/);
  });

  it('tries the system packages again from another mirror after a try that ran out of time', () => {
    const { ran, lines, go } = install((text, all) => !text.includes('install-deps') || count(all, 'install-deps') > 1);
    go();
    expect(ran.map((text) => /install-deps|apt-mirrors|dpkg|install webkit/.exec(text)?.[0])).toEqual([
      'install-deps',
      'apt-mirrors',
      'dpkg',
      'install-deps',
      'install webkit'
    ]);
    expect(lines).toEqual(['System packages for webkit: try 1 of 3 failed or took more than 3m']);
  });

  it('fails after three tries and says what did not install', () => {
    const packages = install((text) => !text.includes('install-deps'));
    expect(packages.go).toThrow('System packages for webkit did not install in 3 tries');
    expect(count(packages.ran, 'install-deps')).toBe(3);
    expect(count(packages.ran, 'install webkit')).toBe(0);

    const browser = install((text) => !text.includes('install webkit'));
    expect(browser.go).toThrow("Playwright's webkit did not install in 3 tries");
    expect(count(browser.ran, 'install webkit')).toBe(3);
  });

  it('is how every job gets its browsers, except the publish, which runs older commits and has its own limit', () => {
    const dir = join(ROOT, '.github/workflows');
    const direct = readdirSync(dir).flatMap((file) =>
      readFileSync(join(dir, file), 'utf8')
        .split(/\n(?= {6}- )/)
        .filter((step) => step.includes('playwright install'))
        .map((step) => ({ file, limited: /^ {8}timeout-minutes: \d+$/m.test(step) }))
    );
    expect(direct).toEqual([{ file: 'promote.yml', limited: true }]);
  });
});

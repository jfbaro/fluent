import { describe, expect, it } from 'vitest';
import { gmailTestLinks, testReport } from './gmail-test-links.ts';

describe('the Gmail links tried on real devices', () => {
  const links = gmailTestLinks('jean@gmail.com', 'auth@fluent.barolab.dev');
  const url = (id: string) => links.find((l) => l.id === id)!.url;

  it('has the four forms asked for, with the sender searched the way Stripe’s link writes it', () => {
    expect(url('A')).toBe('https://mail.google.com/mail/u/0/#search/from%3Aauth%40fluent.barolab.dev');
    expect(url('B')).toBe('https://mail.google.com/mail/#search/from%3Aauth%40fluent.barolab.dev');
    expect(url('C')).toBe(
      'https://mail.google.com/mail/u/?authuser=jean%40gmail.com#search/from%3Aauth%40fluent.barolab.dev'
    );
    expect(url('D')).toBe('https://mail.google.com/mail/');
  });

  it('adds the authuser form on /mail/, and no link puts the address in the path', () => {
    expect(url('E')).toBe(
      'https://mail.google.com/mail/?authuser=jean%40gmail.com#search/from%3Aauth%40fluent.barolab.dev'
    );
    for (const l of links) expect(new URL(l.url).pathname, l.id).not.toMatch(/%40|@/);
  });

  it('reports what was tried and what was not, and where', () => {
    const report = testReport(
      links,
      { A: 'worked', C: 'error', E: 'no-search' },
      { standalone: true, userAgent: 'UA' }
    );
    expect(report.split('\n')).toEqual([
      'A /mail/u/0/#search/…: worked',
      'B /mail/#search/…: not tried',
      'C /mail/u/?authuser=<email>#search/…: error',
      'D /mail/ (plain inbox): not tried',
      'E /mail/?authuser=<email>#search/…: no-search',
      'Installed app: yes',
      'UA'
    ]);
  });
});

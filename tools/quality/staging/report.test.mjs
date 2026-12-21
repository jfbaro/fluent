import { expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { publish, zapFindings } from './report.mjs';

function fixture() {
  const learner = 'https://learner.invalid',
    admin = 'https://admin.invalid',
    control = 'https://control.invalid';
  return {
    insights: [learner, admin, control].map((site, i) => ({
      site,
      key: 'insight.endpoint.total',
      statistic: ['2', '3', '1'][i]
    })),
    site: [
      { '@name': learner, alerts: [{ riskcode: '2', alertRef: '10055-6', evidence: 'private' }] },
      { '@name': admin, alerts: [] },
      { '@name': control, alerts: [{ pluginid: '10038' }] }
    ]
  };
}

it('fails on missing coverage, a missing passive check or an unclassified result', () => {
  for (const change of [
    (r) => r.insights.pop(),
    (r) => r.site.shift(),
    (r) => (r.site[2].alerts = []),
    (r) => (r.insights[0].statistic = '1'),
    (r) => r.site.pop(),
    (r) => (r.site[0].alerts[0].riskcode = 'unknown'),
    (r) => (r.site[0].alerts[0].alertRef = '<script>')
  ]) {
    const report = fixture();
    change(report);
    expect(() => zapFindings(report)).toThrow();
  }
});
it('writes only rule IDs and severities in all four languages before blocking High', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-reports-'));
  try {
    const report = fixture();
    expect(publish(dir, '17', zapFindings(report))).toBe(false);
    report.site[1].alerts.push({ riskcode: '3', alertRef: '12345', evidence: 'sensitive' });
    expect(publish(dir, '17', zapFindings(report))).toBe(true);
    for (const lang of ['en', 'pt-BR', 'es', 'fr']) {
      const read = (role) => readFileSync(join(dir, lang, 'zap-' + role + '.html'), 'utf8');
      expect(read('admin')).toContain('12345');
      expect(read('learner')).toContain('10055-6');
      expect(read('learner')).not.toContain('12345');
      expect(read('learner') + read('admin')).not.toMatch(/private|sensitive|\.invalid/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('keeps rule labels as plain text in the staging HTML report (R257)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-reports-'));
  try {
    publish(dir, '17', { learner: [{ rule: '<test> & review', risk: 1 }], admin: [] });
    const html = readFileSync(join(dir, 'en', 'zap-learner.html'), 'utf8');
    expect(html).toContain('&lt;test&gt; &amp; review');
    expect(html).not.toContain('<test>');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('checks the five responses and the final control on one passive ZAP thread (R489)', () => {
  const report = fixture();
  // An unrelated alert on the control was present even when the missing policy went unnoticed.
  report.site[2].alerts = [{ pluginid: '10035' }];
  expect(() => zapFindings(report)).toThrow('ZAP missed the control response.');

  const workflow = readFileSync('.github/workflows/staging-security.yml', 'utf8');
  const step = workflow.split('id: zap')[1].split('id: nuclei')[0];
  const command = step
    .replace(/\\\n\s*/g, ' ')
    .split('\n')
    .find((line) => line.includes('offline.sh'));
  expect(command?.match(/-config\s+pscans\.threads=\S+/g)).toEqual(['-config pscans.threads=1']);
});

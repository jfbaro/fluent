import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { findings, reportMarkup } from './codeql-report.mjs';

const rule = (score) => ({ id: 'rule', properties: { 'security-severity': score } });
const report = (score, level = 'warning') => ({
  runs: [{ tool: { driver: {}, extensions: [{ rules: [rule(score)] }] }, results: [{ ruleId: 'rule', level }] }]
});
it('fails High and Critical even if the SARIF level says warning', () => {
  for (const score of ['7.0', '9.9']) expect(findings(report(score))[0].block).toBe(true);
  expect(findings(report('6.9'))[0].block).toBe(false);
  expect(findings(report(undefined, 'error'))[0].block).toBe(true);
});
it('does not treat missing or failed analysis as an empty result', () => {
  expect(() => findings({ runs: [] })).toThrow();
  const incomplete = report('1');
  incomplete.runs[0].invocations = [{ executionSuccessful: false }];
  expect(() => findings(incomplete)).toThrow();
});
it('quotes text from the report and leaves out snippets', () => {
  const data = report(9);
  data.runs[0].results = [{ ruleId: '<img>', message: { text: 'source' } }];
  const result = reportMarkup(findings(data));
  expect(result).toContain('&lt;img&gt;');
  expect(result).not.toContain('source');
});

it('does not try to upload the CodeQL database with the read-only workflow token', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/security.yml', import.meta.url), 'utf8');
  const analyze = workflow.split('      - uses: github/codeql-action/analyze@')[1]?.split('\n      - ')[0];
  expect(analyze).toContain('\n          upload: never\n');
  expect(analyze).toContain('\n          upload-database: false\n');
});

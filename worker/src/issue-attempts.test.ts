import { expect, it } from 'vitest';
import { issueDetails } from './issue-attempts.ts';

it('keeps only usage fields and safe fault names, respecting the diagnostics switch', () => {
  const fault = { kind: 'save', name: 'TypeError', where: 'rate', generation: 3, count: 1, message: 'private' };
  const input = {
    platform: 'ios',
    release: '3·deadbeef',
    interfaceLanguage: 'pt-BR',
    faults: [fault],
    note: 'private',
    planDone: 14
  };
  const result = issueDetails(input, '', true);
  expect(result.faults?.[0]?.name).toBe('TypeError');
  expect(result.interfaceLanguage).toBe('pt-BR');
  expect(JSON.stringify(result)).not.toMatch(/private|planDone/);
  expect(issueDetails(input, '', false).faults).toBeUndefined();
});

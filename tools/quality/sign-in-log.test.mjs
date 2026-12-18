import { expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

it('reads codes and languages for the exact address in the local log (R259)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-codes-'));
  const log = join(dir, 'dev.log');
  try {
    vi.stubEnv('WRANGLER_LOG', log);
    const { codeCount, codeLanguage, nextCode } = await import('../../tests/support/fluent.ts');
    const email = 'a|b+test@example.com';
    writeFileSync(
      log,
      [
        '[fluent dev] sign-in code for ' + email + ': 123456 (pt-BR)',
        '[fluent dev] sign-in code for alice@example.com: 234567 (en)',
        '[fluent dev] sign-in code for b+test@example.com: 345678 (es)'
      ].join('\n')
    );
    expect(codeCount(email)).toBe(1);
    expect(codeLanguage(email)).toBe('pt-BR');
    expect(await nextCode(email)).toBe('123456');
  } finally {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});

import { describe, expect, it } from 'vitest';
import { inviteQuestion, roleQuestion } from './roles.ts';

describe('the questions before a role changes (decision 0133)', () => {
  it('name the whole address, the role now, the role after and what it allows', () => {
    const up = roleQuestion('ana.souza@empresa.com.br', 'learner', 'admin');
    expect(up).toMatch(/^Make ana\.souza@empresa\.com\.br an administrator\?/);
    expect(up).toContain('Now: learner.');
    expect(up).toContain('block people');
    const down = roleQuestion('ana.souza@empresa.com.br', 'admin', 'learner');
    expect(down).toMatch(/^Make ana\.souza@empresa\.com\.br a learner\?/);
    expect(down).toContain('Now: administrator.');
    expect(down).toContain('lose access to the admin');
    expect(inviteQuestion('bo@example.com')).toMatch(/^Invite bo@example\.com as an administrator\?/);
  });
});

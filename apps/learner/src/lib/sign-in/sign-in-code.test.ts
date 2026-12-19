import { describe, expect, it } from 'vitest';
import { codeFrom } from './sign-in-code.ts';

describe('a sign-in code from pasted text', () => {
  it('reads the code however it was copied: the email’s two groups, a dash, a no-break space or a dot', () => {
    for (const copied of ['482916', '482 916', '482-916', '482 916', '482 916', '482.916', ' 482–916 '])
      expect(codeFrom(copied), copied).toBe('482916');
  });

  it('finds the code in a line of the email, past other numbers and words', () => {
    expect(codeFrom('Your verification code: 482916\n\nIt expires in 10 minutes and works once.')).toBe('482916');
    expect(codeFrom('Seu código de verificação: 482 916. Ele expira em 10 minutos.')).toBe('482916');
    expect(codeFrom('It expires in 10 minutes. 482-916')).toBe('482916');
  });

  it('keeps digits typed one by one, at most six, without a group to find', () => {
    expect(codeFrom('4')).toBe('4');
    expect(codeFrom('48291')).toBe('48291');
    expect(codeFrom('4 8 2 9 1 6')).toBe('482916');
    expect(codeFrom('4829163')).toBe('482916');
    expect(codeFrom('no digits here')).toBe('');
  });
});

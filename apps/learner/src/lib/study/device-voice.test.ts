/** Keep unrecorded words on the phone even when a better sounding remote voice appears first (0457). */
import { describe, expect, it } from 'vitest';
import { deviceVoice } from './device-voice.ts';

const local = { name: 'Alex', lang: 'en-US', localService: true };
const remote = { ...local, name: 'Remote Premium', localService: false };

describe('the phone’s own US English voice', () => {
  it('leaves speech off when the list is empty, remote or for another language', () => {
    expect(deviceVoice([])).toBeNull();
    expect(deviceVoice([remote, { ...local, lang: 'en-GB' }, { ...local, lang: 'es-US' }])).toBeNull();
  });

  it('keeps an installed voice ahead of a remote premium voice', () => {
    expect(deviceVoice([remote, local])).toBe(local);
  });

  it('prefers a higher quality installed voice, including a locale with an underscore', () => {
    const enhanced = { ...local, name: 'Samantha (Enhanced)', lang: 'en_US' };
    expect(deviceVoice([remote, local, enhanced])).toBe(enhanced);
  });
});

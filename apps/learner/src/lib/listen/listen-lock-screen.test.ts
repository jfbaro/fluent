import { describe, expect, it } from 'vitest';
import { nowPlaying } from './listen-lock-screen.ts';

describe('the lock screen while Listen plays (decision 0102)', () => {
  it('names the expression playing, by Fluent, in Listen', () => {
    const shown = nowPlaying('a ballpark figure', 'Ouvir', 'Fluent');
    expect(shown).toMatchObject({ title: 'a ballpark figure', artist: 'Fluent', album: 'Ouvir' });
  });

  it('says Listen before the first expression', () => {
    expect(nowPlaying(undefined, 'Escuchar', 'Fluent').title).toBe('Escuchar');
  });

  it('shows the square app icon, large enough for the biggest lock screen', () => {
    const [picture] = nowPlaying('x', 'Listen', 'Fluent').artwork!;
    expect(picture).toMatchObject({ sizes: '1024x1024', type: 'image/png' });
    expect(picture!.src).toMatch(/listen-artwork-1024\.png$/);
  });
});

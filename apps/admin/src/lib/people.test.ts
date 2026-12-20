import { describe, expect, it } from 'vitest';
import { peoplePath } from './people.ts';

describe('People asks the server for one page at a time (decision 0401)', () => {
  it('names the filter, the trimmed search and where the page starts', () => {
    expect(peoplePath('all', '')).toBe('/api/v1/admin/users?filter=all');
    expect(peoplePath('blocked', ' Bruno@ ', '1766000000000.abc')).toBe(
      '/api/v1/admin/users?filter=blocked&q=Bruno%40&before=1766000000000.abc'
    );
  });
});

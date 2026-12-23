import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './api.ts';
import { peoplePage, peoplePath } from './people.ts';

vi.mock('./api.ts', () => ({ api: vi.fn() }));

describe('People asks the server for one page at a time (decision 0401)', () => {
  it('names the filter, the trimmed search and where the page starts', () => {
    expect(peoplePath('all', '')).toBe('/api/v1/admin/users?filter=all');
    expect(peoplePath('blocked', ' Bruno@ ', '1766000000000.abc')).toBe(
      '/api/v1/admin/users?filter=blocked&q=Bruno%40&before=1766000000000.abc'
    );
  });
});

describe('a search of a very long list comes in parts (decision 0573)', () => {
  const page = (ids: string[], next: string | null) => ({ users: ids.map((id) => ({ id })), next, total: null });
  beforeEach(() => vi.mocked(api).mockReset());

  it('goes on past parts without a match until someone is found', async () => {
    vi.mocked(api)
      .mockResolvedValueOnce(page([], '3.c'))
      .mockResolvedValueOnce(page([], '2.b'))
      .mockResolvedValueOnce(page(['a'], '1.a'));
    expect(await peoplePage('all', 'ana', undefined, () => true)).toEqual(page(['a'], '1.a'));
    expect(vi.mocked(api).mock.calls.map(([path]) => new URLSearchParams(path.split('?')[1]).get('before'))).toEqual([
      null,
      '3.c',
      '2.b'
    ]);
  });

  it('ends with nobody when the list does, and stops once the screen asks for something else', async () => {
    vi.mocked(api).mockResolvedValueOnce(page([], '3.c')).mockResolvedValue(page([], null));
    expect(await peoplePage('all', 'ana', undefined, () => true)).toEqual(page([], null));
    vi.mocked(api).mockReset();
    let typing = false;
    vi.mocked(api).mockImplementation(async () => {
      typing = true;
      return page([], '3.c');
    });
    await peoplePage('all', 'ana', undefined, () => !typing);
    expect(api).toHaveBeenCalledOnce();
  });
});

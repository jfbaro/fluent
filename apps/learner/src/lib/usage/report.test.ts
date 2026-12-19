import { describe, expect, it, vi } from 'vitest';

vi.mock('../study/content.ts', () => ({ releaseName: () => '12 · a1b2c3d4' }));
const { issueUrl } = await import('./report.ts');

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

describe('report an issue', () => {
  it('opens the bug form on GitHub with the device field filled in', () => {
    const url = new URL(issueUrl({ platform: 'ios', installed: true, release: '12 · a1b2c3d4', userAgent: IPHONE }));
    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/jfbaro/fluent/issues/new');
    expect(url.searchParams.get('template')).toBe('bug.yml');
    expect(url.searchParams.get('where')).toBe(`iPhone, Home Screen app, release 12 · a1b2c3d4, ${IPHONE}`);
  });

  it('says when Fluent runs in a browser tab or has no release yet', () => {
    const url = new URL(issueUrl({ platform: 'android', installed: false, release: null, userAgent: 'UA' }));
    expect(url.searchParams.get('where')).toBe('Android, browser tab, release not loaded, UA');
  });

  it('carries nothing but the template and the device', () => {
    const url = new URL(issueUrl({ platform: 'other', installed: false, release: '1 · 00000000', userAgent: 'UA' }));
    expect([...url.searchParams.keys()]).toEqual(['template', 'where']);
  });
});

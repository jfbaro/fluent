import { describe, expect, it } from 'vitest';
import { homeScreenPath } from './platform.ts';

const SAFARI_26 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const SAFARI_26_2 = SAFARI_26.replace('Version/26.0', 'Version/26.2');
const SAFARI_18 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const SAFARI_16 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Mobile/15E148 Safari/604.1';
const CHROME_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.119 Mobile/15E148 Safari/604.1';
const FIREFOX_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/142.0 Mobile/15E148 Safari/605.1.15';
const EDGE_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 EdgiOS/141.0.3537.71 Mobile/15E148 Safari/605.1.15';
const DUCKDUCKGO_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15';
const INSTAGRAM_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 Instagram 385.0.0.25.84 (iPhone15,3; iOS 18_5; en_US; en; scale=3.00; 1290x2796)';
const FACEBOOK_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/530.0.0.41.106;FBBV/785321112;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.6;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

describe('how an iPhone browser adds Fluent to the Home Screen (decision 0074)', () => {
  it('starts at ⋯ at the bottom in Safari 26 and later, which reports iOS 18.6 whatever the system is', () => {
    expect(homeScreenPath(SAFARI_26)).toBe('more-menu');
    expect(homeScreenPath(SAFARI_26_2)).toBe('more-menu');
  });

  it('starts at Share in the toolbar at the bottom in earlier Safari', () => {
    expect(homeScreenPath(SAFARI_18)).toBe('toolbar');
    expect(homeScreenPath(SAFARI_16)).toBe('toolbar');
  });

  it('starts somewhere else in other iPhone browsers, on an iPad or on Android', () => {
    for (const ua of [CHROME_IPHONE, FIREFOX_IPHONE, EDGE_IPHONE, DUCKDUCKGO_IPHONE, IPAD, ANDROID])
      expect(homeScreenPath(ua), ua).toBe('other-browser');
  });

  it('needs Safari first when an app opened the page inside itself', () => {
    for (const ua of [INSTAGRAM_IPHONE, FACEBOOK_IPHONE]) expect(homeScreenPath(ua), ua).toBe('in-app');
  });
});

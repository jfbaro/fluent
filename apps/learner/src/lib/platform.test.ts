import { describe, expect, it } from 'vitest';
import { browserAndSystem, homeScreenPath } from './platform.ts';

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
const FIREFOX_ANDROID = 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0';
const SAMSUNG_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';
const INSTAGRAM_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 420dpi; 1080x2219; Google/google; Pixel 7; panther; panther; en_US; 674675155)';
const FACEBOOK_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S921B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/494.0.0.55.73;]';
const WEBVIEW_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36';

describe('how an iPhone browser adds Fluent to the Home Screen (decision 0074)', () => {
  it('starts at ⋯ at the bottom in Safari 26 and later, which reports iOS 18.6 whatever the system is', () => {
    expect(homeScreenPath(SAFARI_26)).toBe('more-menu');
    expect(homeScreenPath(SAFARI_26_2)).toBe('more-menu');
  });

  it('starts at Share in the toolbar at the bottom in earlier Safari', () => {
    expect(homeScreenPath(SAFARI_18)).toBe('toolbar');
    expect(homeScreenPath(SAFARI_16)).toBe('toolbar');
  });

  it('starts somewhere else in other iPhone browsers or on an iPad', () => {
    for (const ua of [CHROME_IPHONE, FIREFOX_IPHONE, EDGE_IPHONE, DUCKDUCKGO_IPHONE, IPAD])
      expect(homeScreenPath(ua), ua).toBe('other-browser');
  });

  it('needs Safari first when an app opened the page inside itself', () => {
    for (const ua of [INSTAGRAM_IPHONE, FACEBOOK_IPHONE]) expect(homeScreenPath(ua), ua).toBe('in-app');
  });
});

describe('how an Android phone adds Fluent to the Home Screen without a prompt (decision 0088)', () => {
  it('uses the browser’s own menu in Chrome, Firefox and Samsung Internet', () => {
    for (const ua of [ANDROID, FIREFOX_ANDROID, SAMSUNG_ANDROID]) expect(homeScreenPath(ua), ua).toBe('android-menu');
  });

  it('needs a browser first when an app opened the page inside itself', () => {
    for (const ua of [INSTAGRAM_ANDROID, FACEBOOK_ANDROID, WEBVIEW_ANDROID])
      expect(homeScreenPath(ua), ua).toBe('android-in-app');
  });
});

describe('browser and system in usage statistics (decision 0116)', () => {
  it('gives iOS’s version from Safari’s own, as Safari 26 reports iOS 18.6', () => {
    expect(browserAndSystem(SAFARI_26, false)).toEqual({ browser: 'safari 26', os: 'ios 26' });
    expect(browserAndSystem(SAFARI_18, false)).toEqual({ browser: 'safari 18', os: 'ios 18' });
    expect(browserAndSystem(IPAD, true)).toEqual({ browser: 'safari 26', os: 'ios 26' });
  });

  it('names other iPhone browsers and pages inside apps', () => {
    expect(browserAndSystem(CHROME_IPHONE, false)).toEqual({ browser: 'chrome 138', os: 'ios 26' });
    expect(browserAndSystem(FIREFOX_IPHONE, false)).toEqual({ browser: 'firefox 142', os: 'ios 26' });
    expect(browserAndSystem(EDGE_IPHONE, false)).toEqual({ browser: 'edge 141', os: 'ios 26' });
    expect(browserAndSystem(DUCKDUCKGO_IPHONE, false)).toEqual({ browser: 'duckduckgo 7', os: 'ios 26' });
    expect(browserAndSystem(INSTAGRAM_IPHONE, false)).toEqual({ browser: 'in-app', os: 'ios 18' });
    expect(browserAndSystem(FACEBOOK_IPHONE, false)).toEqual({ browser: 'in-app', os: 'ios 18' });
  });

  it('gives Android’s version only where the browser tells the real one', () => {
    expect(browserAndSystem(ANDROID, true)).toEqual({ browser: 'chrome 131', os: 'android 14' });
    const reduced =
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
    expect(browserAndSystem(reduced, true)).toEqual({ browser: 'chrome 143', os: 'android' });
    expect(browserAndSystem(FIREFOX_ANDROID, true)).toEqual({ browser: 'firefox 133', os: 'android 14' });
    expect(browserAndSystem(SAMSUNG_ANDROID, true)).toEqual({ browser: 'samsung 27', os: 'android 14' });
    expect(browserAndSystem(INSTAGRAM_ANDROID, true)).toEqual({ browser: 'in-app', os: 'android 14' });
    expect(browserAndSystem(WEBVIEW_ANDROID, true)).toEqual({ browser: 'in-app', os: 'android 14' });
  });

  it('names a computer’s system without a version', () => {
    const mac =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
    expect(browserAndSystem(mac, false)).toEqual({ browser: 'safari 26', os: 'mac' });
    const windows =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
    expect(browserAndSystem(windows, false)).toEqual({ browser: 'edge 143', os: 'windows' });
  });
});

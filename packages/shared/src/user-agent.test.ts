import { describe, expect, it } from 'vitest';
import { browserAndSystem } from './user-agent.ts';

const SAFARI_26 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const SAFARI_18 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
/** What an iPad sends when it asks for the desktop site, Safari's default there */
const IPAD_AS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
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
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const FIREFOX_ANDROID = 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0';
const SAMSUNG_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';
const INSTAGRAM_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 420dpi; 1080x2219; Google/google; Pixel 7; panther; panther; en_US; 674675155)';
const WEBVIEW_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36';

describe('browser and system in usage statistics, from the upload’s user agent (decision 0116)', () => {
  it('gives iOS’s version from Safari’s own, as Safari 26 reports iOS 18.6', () => {
    expect(browserAndSystem(SAFARI_26, 'ios')).toEqual({ browser: 'safari 26', os: 'ios 26' });
    expect(browserAndSystem(SAFARI_18, 'ios')).toEqual({ browser: 'safari 18', os: 'ios 18' });
    expect(browserAndSystem(IPAD, 'ios')).toEqual({ browser: 'safari 26', os: 'ios 26' });
  });

  it('reads an iPad that asks for the desktop site as iOS only when the phone itself said so', () => {
    expect(browserAndSystem(IPAD_AS_MAC, 'ios')).toEqual({ browser: 'safari 26', os: 'ios 26' });
    expect(browserAndSystem(IPAD_AS_MAC, 'other')).toEqual({ browser: 'safari 26', os: 'mac' });
    expect(browserAndSystem(IPAD_AS_MAC)).toEqual({ browser: 'safari 26', os: 'mac' });
  });

  it('names other iPhone browsers and pages inside apps', () => {
    expect(browserAndSystem(CHROME_IPHONE, 'ios')).toEqual({ browser: 'chrome 138', os: 'ios 26' });
    expect(browserAndSystem(FIREFOX_IPHONE, 'ios')).toEqual({ browser: 'firefox 142', os: 'ios 26' });
    expect(browserAndSystem(EDGE_IPHONE, 'ios')).toEqual({ browser: 'edge 141', os: 'ios 26' });
    expect(browserAndSystem(DUCKDUCKGO_IPHONE, 'ios')).toEqual({ browser: 'duckduckgo 7', os: 'ios 26' });
    expect(browserAndSystem(INSTAGRAM_IPHONE, 'ios')).toEqual({ browser: 'in-app', os: 'ios 18' });
    expect(browserAndSystem(FACEBOOK_IPHONE, 'ios')).toEqual({ browser: 'in-app', os: 'ios 18' });
  });

  it('gives Android’s version only where the browser tells the real one', () => {
    expect(browserAndSystem(ANDROID, 'android')).toEqual({ browser: 'chrome 131', os: 'android 14' });
    const reduced =
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
    expect(browserAndSystem(reduced, 'android')).toEqual({ browser: 'chrome 143', os: 'android' });
    expect(browserAndSystem(FIREFOX_ANDROID, 'android')).toEqual({ browser: 'firefox 133', os: 'android 14' });
    expect(browserAndSystem(SAMSUNG_ANDROID, 'android')).toEqual({ browser: 'samsung 27', os: 'android 14' });
    expect(browserAndSystem(INSTAGRAM_ANDROID, 'android')).toEqual({ browser: 'in-app', os: 'android 14' });
    expect(browserAndSystem(WEBVIEW_ANDROID, 'android')).toEqual({ browser: 'in-app', os: 'android 14' });
  });

  it('names a computer’s system without a version, and says other when there is no user agent', () => {
    const windows =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
    expect(browserAndSystem(windows, 'other')).toEqual({ browser: 'edge 143', os: 'windows' });
    expect(browserAndSystem('')).toEqual({ browser: 'other', os: 'other' });
  });
});

import { describe, expect, it } from 'vitest';
import { appleUnlock } from './apple-unlock.ts';
import { androidMenuBrowser, homeScreenPath, safariTab, type HomeScreenPath } from './platform.ts';

const SAFARI_26 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const SAFARI_26_2 = SAFARI_26.replace('Version/26.0', 'Version/26.2');
/** Safari 27 (iOS 27, September 2026) still reports iOS 18 */
const SAFARI_27 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
const SAFARI_27_1 = SAFARI_27.replace('Version/27.0', 'Version/27.1');
const SAFARI_28 = SAFARI_27.replace('Version/27.0', 'Version/28.0');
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

describe('how an iPhone browser adds Fluent to the Home Screen (decisions 0074, 0119)', () => {
  it('starts at the Page Menu, at the left of the address bar, in Safari 27 and later', () => {
    for (const ua of [SAFARI_27, SAFARI_27_1, SAFARI_28]) expect(homeScreenPath(ua), ua).toBe('page-menu');
  });

  it('starts at ⋯ at the bottom in Safari 26, which reports iOS 18.6 whatever the system is', () => {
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

  it('knows Safari itself by its paths, the only ones whose buttons sit right under the page', () => {
    const paths: HomeScreenPath[] = ['page-menu', 'more-menu', 'toolbar', 'other-browser', 'in-app', 'android-menu'];
    expect(paths.filter((path) => safariTab(path))).toEqual(['page-menu', 'more-menu', 'toolbar']);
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

describe('what an iPhone calls the check a passkey asks for (decision 0537)', () => {
  const size = (width: number, height: number) => ({ width, height }) as Screen;

  it('is Face ID on an iPhone at least twice as tall as wide, in any browser and with Display Zoom', () => {
    const tall = [size(375, 812), size(402, 874), size(440, 956), size(320, 693)];
    for (const ua of [SAFARI_27, CHROME_IPHONE, EDGE_IPHONE, FIREFOX_IPHONE])
      for (const screen of tall) expect(appleUnlock(ua, screen), `${ua} ${screen.height}`).toBe('Face ID');
  });

  it('is Touch ID on an iPhone SE and on an iPhone Duo, folded or open', () => {
    for (const screen of [size(375, 667), size(320, 568), size(466, 678), size(626, 890)])
      expect(appleUnlock(SAFARI_27, screen), String(screen.height)).toBe('Touch ID');
  });

  it('is not said on any other device, not even an iPad, which may have either', () => {
    expect(appleUnlock(IPAD, size(820, 1180))).toBeNull();
    expect(appleUnlock(ANDROID, size(412, 915))).toBeNull();
    expect(appleUnlock(SAMSUNG_ANDROID, size(360, 780))).toBeNull();
  });
});

describe('androidMenuBrowser', () => {
  it('names the Android browsers whose menu words the install step differently', () => {
    const android = 'Mozilla/5.0 (Linux; Android 16; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko)';
    expect(androidMenuBrowser(`${android} SamsungBrowser/29.0 Chrome/140.0.0.0 Mobile Safari/537.36`)).toBe('samsung');
    expect(androidMenuBrowser('Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0')).toBe('firefox');
    expect(androidMenuBrowser(`${android} Chrome/156.0.0.0 Mobile Safari/537.36`)).toBe('chrome');
    expect(androidMenuBrowser(`${android} Chrome/150.0.0.0 Mobile Safari/537.36`)).toBe('chrome');
    expect(androidMenuBrowser(`${android} Chrome/149.0.0.0 Mobile Safari/537.36`)).toBe('older-chrome');
    expect(androidMenuBrowser(`${android} Chrome/156.0.0.0 Mobile Safari/537.36 EdgA/156.0.0.0`)).toBe('other');
    expect(androidMenuBrowser(`${android} Chrome/156.0.0.0 Mobile Safari/537.36 OPR/95.0.0.0`)).toBe('other');
  });
});

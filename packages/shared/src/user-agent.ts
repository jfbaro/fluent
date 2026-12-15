/**
 * What a user agent string says about the browser and the system. The Worker names them from the header of a usage
 * upload (decision 0116), so phones carry no parser for them; the learner app uses `IN_APP` for its Home Screen steps
 * (decisions 0074, 0088).
 */
import type { Platform } from './usage.ts';

/** Apps that open links inside themselves and name themselves in the user agent */
export const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|TikTok|musical_ly|Snapchat|Line\//;

/** Browsers that name themselves before the Chrome, Safari or WebKit they are built on, in the order to look for them */
const BROWSERS: [RegExp, string][] = [
  [/(?:CriOS)\/(\d+)/, 'chrome'],
  [/(?:FxiOS|Firefox)\/(\d+)/, 'firefox'],
  [/(?:EdgiOS|EdgA|Edg)\/(\d+)/, 'edge'],
  [/(?:OPiOS|OPT|OPR)\/(\d+)/, 'opera'],
  [/SamsungBrowser\/(\d+)/, 'samsung'],
  [/DuckDuckGo\/(\d+)/, 'duckduckgo'],
  [/GSA\/(\d+)/, 'google'],
  [/Chrome\/(\d+)/, 'chrome'],
  [/Version\/(\d+)[\d.]* (?:Mobile\/\w+ )?Safari\//, 'safari']
];

/**
 * The browser and the system with their major versions, as usage statistics report them ("safari 26", "ios 26",
 * "chrome 143", "android 15"): enough to tell which release breaks where, never a model or a full version (decision
 * 0116). Safari 26 reports iOS 18.6 whatever the system is, and its `Version/` follows the system, so it gives iOS's
 * version; Chrome on Android reports Android 10 whatever the system is, so no version is given then. A page inside an
 * app (Instagram, Facebook, a WebView) is "in-app". An iPad asks for the desktop site and says Macintosh: `platform`
 * is what the phone itself found (platform.ts, by its touch screen), so an iPad still reads as iOS.
 */
export function browserAndSystem(ua: string, platform?: Platform): { browser: string; os: string } {
  const named = (name: string, version: string | undefined) => (version ? `${name} ${Number(version)}` : name);
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && platform === 'ios');
  let os = 'other';
  if (ios) os = named('ios', /Version\/(\d+)/.exec(ua)?.[1] ?? /OS (\d+)_/.exec(ua)?.[1]);
  else if (/Android/.test(ua))
    os = /Android 10; K\)/.test(ua) ? 'android' : named('android', /Android (\d+)/.exec(ua)?.[1]);
  else if (/CrOS/.test(ua)) os = 'chromeos';
  else if (/Windows/.test(ua)) os = 'windows';
  else if (/Macintosh/.test(ua)) os = 'mac';
  else if (/Linux/.test(ua)) os = 'linux';
  if (IN_APP.test(ua) || /; wv\)/.test(ua) || (ios && !/ Safari\//.test(ua))) return { browser: 'in-app', os };
  for (const [re, name] of BROWSERS) {
    const version = re.exec(ua)?.[1];
    if (version) return { browser: named(name, version), os };
  }
  return { browser: ios ? 'webkit' : 'other', os };
}

import { describe, expect, it } from 'vitest';
import { mailAppFor } from './mail-app.ts';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36';
const WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('mailAppFor', () => {
  it('names the app of each main provider, and its link is an intent that names the app', () => {
    expect(mailAppFor('ana@gmail.com', ANDROID)).toEqual({
      name: 'Gmail',
      href: 'intent://#Intent;scheme=googlegmail;package=com.google.android.gm;end'
    });
    expect(mailAppFor('ana@hotmail.com', ANDROID)?.name).toBe('Outlook');
    expect(mailAppFor('ana@yahoo.com', ANDROID)?.name).toBe('Yahoo Mail');
    expect(mailAppFor('ana@proton.me', ANDROID)?.name).toBe('Proton Mail');
    expect(mailAppFor('ana@outlook.com', ANDROID)?.href).toBe(
      'intent://emails#Intent;scheme=ms-outlook;package=com.microsoft.office.outlook;end'
    );
  });

  it('works in the other browsers on Android, and ignores case and spaces around the address', () => {
    expect(mailAppFor(' Ana@GMAIL.com ', SAMSUNG)?.name).toBe('Gmail');
  });

  it('never opens a website: every link is an intent, never http', () => {
    for (const address of ['a@gmail.com', 'a@live.com', 'a@ymail.com', 'a@pm.me']) {
      expect(mailAppFor(address, ANDROID)?.href).toMatch(
        /^intent:\/\/[a-z]*#Intent;scheme=[a-z-]+;package=[a-z.]+;end$/
      );
    }
  });

  it('shows nothing on an iPhone, a computer or a page inside another app', () => {
    expect(mailAppFor('ana@gmail.com', IPHONE)).toBeNull();
    expect(mailAppFor('ana@gmail.com', DESKTOP)).toBeNull();
    expect(mailAppFor('ana@gmail.com', WEBVIEW)).toBeNull();
  });

  it('shows nothing for iCloud, custom domains and look-alikes, and matches a domain whole', () => {
    expect(mailAppFor('ana@icloud.com', ANDROID)).toBeNull();
    expect(mailAppFor('ana@company.com', ANDROID)).toBeNull();
    expect(mailAppFor('ana@gmail.com.example', ANDROID)).toBeNull();
    expect(mailAppFor('ana@mail.gmail.com', ANDROID)).toBeNull();
    expect(mailAppFor('not an address', ANDROID)).toBeNull();
  });
});

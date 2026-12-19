/**
 * The language a request asks for: the app's own choice, else the browser's best supported match.
 */
import { INTERFACE_LANGUAGES, type InterfaceLanguage } from '@fluent/shared/api';

/** A supported explicit choice wins. Otherwise take the browser's best match, keeping its order for ties. */
export function requestLanguage(requested: unknown, acceptLanguage: string | null): InterfaceLanguage {
  if (typeof requested === 'string' && (INTERFACE_LANGUAGES as readonly string[]).includes(requested))
    return requested as InterfaceLanguage;
  let best: InterfaceLanguage = 'en';
  let weight = 0;
  for (const part of (acceptLanguage ?? '').split(',')) {
    const [tag, quality = '1'] = part
      .trim()
      .toLowerCase()
      .split(/\s*;\s*q=/);
    const q = Number(quality);
    if (!(q > weight && q <= 1)) continue;
    const code = tag!.split('-')[0];
    const language = INTERFACE_LANGUAGES.find((lang) => lang.split('-')[0] === code);
    if (language) {
      best = language;
      weight = q;
      if (q === 1) break;
    }
  }
  return best;
}

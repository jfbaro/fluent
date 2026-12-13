/** Splits an example around the expression so the view can emphasize it, tolerating simple inflections. */
export function highlight(example: string, term: string): { before: string; match: string; after: string } | null {
  if (!example || !term) return null;
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = term
    .replace(/\(.*?\)/g, ' ')
    .split(/[\s/]+/)
    .filter((w) => w && !/^(sb|sth|someone|something|one['\u2019]s)$/i.test(w));
  if (!words.length) return null;
  const pattern = words
    .map((w) => (w.length > 3 ? `${escape(w.replace(/e$/i, ''))}[\\w'\u2019]*` : `${escape(w)}`))
    .join('[\\s\\-]+(?:\\w+\\s+){0,2}?');
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp -- every word is escaped above
  const m = new RegExp(`\\b${pattern}`, 'i').exec(example);
  if (!m) return null;
  return { before: example.slice(0, m.index), match: m[0], after: example.slice(m.index + m[0].length) };
}

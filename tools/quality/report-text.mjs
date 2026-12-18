// Scanner output belongs in a text node. Never let it introduce HTML.
export function reportText(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

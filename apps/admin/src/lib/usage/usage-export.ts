/**
 * The usage export in pages (decision 0400): the Worker answers a page at a time, so no request grows with the
 * number of learners, and the admin joins the pages into the same JSON file as before.
 */
import type { UsageExportPage } from '@fluent/shared/api';
import { api } from '../api.ts';

/** Every page for the period, as one JSON array named as before; `progress` hears the rows read so far */
export async function exportUsage(
  days: number,
  progress: (rows: number) => void = () => {}
): Promise<{ file: Blob; name: string }> {
  const parts: string[] = [];
  let after: string | null = '';
  let rows = 0;
  let from = '';
  while (after !== null) {
    const query: string = after ? `&after=${encodeURIComponent(after)}` : '';
    const page: UsageExportPage = await api<UsageExportPage>(`/api/v1/admin/usage/export?days=${days}${query}`);
    for (const row of page.rows) parts.push(JSON.stringify(row));
    rows += page.rows.length;
    from ||= page.from;
    progress(rows);
    after = page.next;
  }
  return {
    file: new Blob(['[', parts.join(','), ']'], { type: 'application/json' }),
    name: `fluent-usage-${from}-${days}d.json`
  };
}

/** Saves a file the admin made, under `name` */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

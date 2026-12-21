/**
 * Turns CodeQL's SARIF output into the short HTML summary Full publishes (decision 0205): rule ids and counts only,
 * never source snippets.
 */
import { reportText } from './report-text.mjs';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Summarise rule IDs only. Keep source snippets out of the HTML. */
export function findings(report) {
  if (!report.runs?.length) throw Error('Missing CodeQL runs');
  return report.runs.flatMap((run) => {
    if (!Array.isArray(run.results) || run.invocations?.some((call) => call.executionSuccessful === false))
      throw Error('Incomplete CodeQL analysis');
    const sources = [run.tool.driver, ...(run.tool.extensions ?? [])];
    const rules = new Map(sources.flatMap((tool) => (tool.rules ?? []).map((rule) => [rule.id, rule])));
    return run.results.map((item) => {
      const id = item.ruleId ?? item.rule?.id;
      const rule = rules.get(id);
      const score = Number(item.properties?.['security-severity'] ?? rule?.properties?.['security-severity']);
      const level = item.level ?? rule?.defaultConfiguration?.level;
      return {
        id: id ?? 'unclassified',
        score: Number.isFinite(score) ? score : 'unrated',
        block: !rule || score >= 7 || (!Number.isFinite(score) && level === 'error')
      };
    });
  });
}
export function reportMarkup(rows) {
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>Fluent CodeQL</title><h1>Fluent CodeQL</h1><p>' +
    rows.length +
    ' findings. ' +
    rows.filter((row) => row.block).length +
    ' block publication.</p><table><tr><th>Rule</th><th>Score</th><th>Decision</th></tr>' +
    rows
      .map(
        (row) =>
          '<tr><td>' +
          reportText(row.id) +
          '</td><td>' +
          reportText(row.score) +
          '</td><td>' +
          (row.block ? 'Block' : 'Review') +
          '</td></tr>'
      )
      .join('') +
    '</table></html>'
  );
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dir = process.argv[2];
  const files = readdirSync(dir).filter((f) => f.endsWith('.sarif'));
  if (!files.length) throw Error('Missing CodeQL report');
  const rows = files.flatMap((file) => findings(JSON.parse(readFileSync(join(dir, file), 'utf8'))));
  writeFileSync(join(dir, 'index.html'), reportMarkup(rows));
  const blocked = rows.filter((r) => r.block);
  console.log(rows.length, 'findings,', blocked.length, 'blocking');
  if (blocked.length) process.exitCode = 1;
}

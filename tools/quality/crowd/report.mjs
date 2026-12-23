// The crowd test's Markdown report (decision 0263): what was checked, what must be zero, and the timings.
const n = (v) => (typeof v === 'number' ? v.toLocaleString('en-US') : String(v ?? '–'));
const row = (cells) => '| ' + cells.join(' | ') + ' |';

function routeTable(routes) {
  const lines = [
    row(['Route', 'Requests', 'p50 ms', 'p95 ms', 'p99 ms', 'Max ms', 'Answers']),
    row(Array(7).fill('---'))
  ];
  for (const [route, t] of Object.entries(routes ?? {}))
    lines.push(
      row([
        route,
        n(t.count),
        n(t.p50),
        n(t.p95),
        n(t.p99),
        n(t.max),
        Object.entries(t.statuses)
          .map(([s, c]) => `${s === '0' ? 'no answer' : s}: ${n(c)}`)
          .join(', ')
      ])
    );
  return lines.join('\n');
}

export function markdown(r, previous, raw) {
  const zero = (label, value) => row([label, n(value), value === 0 ? 'yes' : '**NO**']);
  const s = r.store;
  const mail = r.mail;
  const signIns = Object.entries(mail.signIns)
    .map(([kind, x]) =>
      row([
        kind,
        n(x.count),
        n(x.signedIn),
        n(x.queued),
        n(x.sentBeforeAnswer),
        `${n(x.emailMs.p50)} / ${n(x.emailMs.p95)} / ${n(x.emailMs.p99)}`,
        n(x.codeUsedTwice)
      ])
    )
    .join('\n');
  return `# Crowd test, ${r.size} learners

[Decision 0263](../../decisions/0263-crowd-test.md) · [How to run it](../../operations/load-test.md#check-many-learners-at-once) · Raw: [${raw}](${raw})

**${r.passed ? 'Passed' : 'FAILED'}.** ${r.at}, commit \`${r.commit.slice(0, 7)}\`, seed ${r.seed}, ${r.minutes} minutes on
${r.machine.cpu} (${r.machine.cores} cores), ${r.machine.os}, Node ${r.machine.node}. Local workerd on loopback:
the timings compare code on one machine and are not Cloudflare's.${previous ? ` Previous run: ${previous.at}, ${previous.passed ? 'passed' : 'failed'}.` : ''}

## Who took part

${n(r.learners.total)} learners on ${n(r.learners.phones)} phones: ${n(r.learners.existing)} with accounts from before,
${n(r.learners.signUp)} signing up during the run, ${n(r.learners.legacy)} with a history in the old D1 table and old
cookies (${n(r.learners.dormant)} of them never came back). ${n(r.learners.restoredMidway)} phones signed in and restored
while the learner's other phones kept saving.

## Must be zero

${row(['Check', 'Found', 'Zero'])}
${row(['---', '---', '---'])}
${zero('Differences between a phone and what its learner did (' + n(r.correctness.checks) + ' comparisons)', r.correctness.mismatches)}
${zero('Failed requests not caused by a planned restart', r.failures.unexpected)}
${zero('Gaps in an account’s batch numbers', s.gaps)}
${zero('Batches in an account that its phones never sent', s.foreign)}
${zero('Confirmed batches missing or renumbered', s.lostConfirmed)}
${zero('Usage uploads not stored as last accepted', r.usage.mismatches)}
${zero('Days or people with wrong usage totals', r.usage.totalMismatches)}
${zero('Usage reports over a month old left in D1', r.usage.rawLeft)}
${zero('Old D1 progress rows left 30 days after each verified copy', r.retire.after)}
${zero('Emails sent twice for one code', mail.duplicateEmails)}
${zero('Requests Resend refused for pace', mail.refusedByResendPace)}
${zero('Requests to any host but Resend', mail.otherHosts)}

${r.correctness.examples.length ? 'First differences:\n\n' + r.correctness.examples.map((e) => '- ' + e).join('\n') + '\n\n' : ''}${
    r.failures.unexpected ? 'Unexpected answers: ' + JSON.stringify(r.failures.kinds) + '\n\n' : ''
  }## Learner stores

${n(s.accounts)} accounts checked. ${n(s.withCheckpoint)} folded old answers into a checkpoint during the run
(${n(r.chaos.checkpoints)} proposals sent, ${n(r.chaos.foldedPages)} checkpoint pages read). ${n(s.legacyCopied)} of
${n(r.learners.legacy)} legacy histories were copied and verified, ${n(r.retire.before)} old D1 rows before retirement.
${n(r.chaos.storeRestarts)} store restarts, ${n(r.chaos.tallyRestarts)} restarts of the usage tally and
${n(r.chaos.workerRestarts)} of the whole Worker during study gave ${n(r.failures.deliberate)} failed requests, all retried.
Maintenance ran ${n(r.chaos.maintenance)} times during traffic. ${n(r.usage.uploads)} phones' usage days were checked
(${n(r.usage.resent ?? 0)} sent again after an upload got no answer), ${n(r.usage.moved)} older reports had moved from D1 into
their stores, and the totals of ${n(r.usage.days)} days were added up again.

## Sign-in codes

Busiest second at Resend: ${n(mail.busiestSecond)} requests (at most 7). ${n(mail.requests)} requests carried
${n(mail.emails)} emails in ${n(mail.batches)} batches. On purpose, ${n(mail.failedOnPurpose)} attempts failed and
${n(mail.repliesLostOnPurpose)} replies were lost after Resend took the email; ${n(mail.repeatsAnsweredOnce)} repeats were
answered without a second email.

${row(['When', 'Codes', 'Signed in', 'Waited in line', 'Email before the answer', 'Email p50 / p95 / p99 ms', 'Code used twice'])}
${row(Array(7).fill('---'))}
${signIns}

## Requests

${n(r.requests.total)} requests. Phases in seconds: ${Object.entries(r.phases)
    .map(([k, v]) => k + ' ' + n(v))
    .join(', ')}.

${routeTable(r.requests.routes)}

While the sign-up burst lasted:

${routeTable(r.requests.duringBurst)}

When everyone came back online at once:

${routeTable(r.requests.herd)}
`;
}

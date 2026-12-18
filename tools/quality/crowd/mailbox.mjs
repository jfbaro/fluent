// A stand-in for Resend on the test's side of the Worker's outbound fetch (decision 0263). It keeps Resend's own
// rules that matter here: ten requests a second per team, a batch of up to 100 emails, and one delivery per
// Idempotency-Key, whose answer comes back again on a repeat. It can refuse or lose a reply on purpose. Any other
// host is refused and counted: the test reaches nothing outside the machine.
const RESEND = 'api.resend.com';
const TEAM_PER_SECOND = 10;
const CODE = /\n\n(\d{6})\n\n/;

/** The most requests that started within any one second, from sorted start times in milliseconds */
export function busiestSecond(times) {
  let most = 0;
  for (let i = 0, j = 0; j < times.length; j++) {
    while (times[j] - times[i] >= 1000) i++;
    most = Math.max(most, j - i + 1);
  }
  return most;
}

export function mailbox({ random, failRate = 0, lostRate = 0, latencyMs = [60, 160] }) {
  const requests = [];
  const answers = new Map();
  const inbox = new Map();
  const deliveries = [];
  const waiting = new Map();
  let refusedHosts = 0;

  /** Resolves with the newest code emailed to this address since `after`, or the next one to arrive */
  function nextCode(to, after = 0) {
    const ready = (inbox.get(to) ?? []).findLast((m) => m.at >= after);
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve) => waiting.set(to, { after, resolve }));
  }

  async function outbound(request) {
    if (new URL(request.url).hostname !== RESEND) {
      refusedHosts++;
      return new Response(null, { status: 403 });
    }
    const at = Date.now();
    const key = request.headers.get('Idempotency-Key');
    const body = await request.json();
    const emails = Array.isArray(body) ? body : [body];
    const entry = { at, key, emails: emails.length, status: 0 };
    requests.push(entry);
    const team = requests.filter((r) => r.at > at - 1000).length;
    const [low, high] = latencyMs;
    await new Promise((done) => setTimeout(done, low + random.int(high - low)));
    if (team > TEAM_PER_SECOND) {
      entry.status = 429;
      return Response.json({ name: 'rate_limit_exceeded' }, { status: 429 });
    }
    if (answers.has(key)) {
      entry.status = 200;
      entry.repeat = true;
      return Response.json(answers.get(key));
    }
    if (random.next() < failRate) {
      entry.status = 500;
      return Response.json({ name: 'application_error' }, { status: 500 });
    }
    const now = Date.now();
    for (const email of emails) {
      const code = CODE.exec(email.text)?.[1];
      const message = {
        to: email.to,
        code,
        at: now,
        key,
        emails: emails.length,
        tries: requests.filter((r) => r.key === key).length
      };
      deliveries.push(message);
      inbox.set(email.to, [...(inbox.get(email.to) ?? []), message]);
      const listener = waiting.get(email.to);
      if (listener && now >= listener.after) {
        waiting.delete(email.to);
        listener.resolve(message);
      }
    }
    const answer = emails.length > 1 ? { data: emails.map((_, i) => ({ id: key + '/' + i })) } : { id: key };
    answers.set(key, answer);
    entry.status = 200;
    // Resend took the email, but its answer never reaches the Worker. The Worker must not send it twice.
    if (random.next() < lostRate) {
      entry.lost = true;
      throw new Error('Reply lost on the way back');
    }
    return Response.json(answer);
  }

  function summary() {
    const times = requests.map((r) => r.at).sort((a, b) => a - b);
    const perAddress = new Map();
    for (const d of deliveries) perAddress.set(d.to + ' ' + d.code, (perAddress.get(d.to + ' ' + d.code) ?? 0) + 1);
    return {
      requests: requests.length,
      batches: requests.filter((r) => r.emails > 1).length,
      busiestSecond: busiestSecond(times),
      refusedByResendPace: requests.filter((r) => r.status === 429).length,
      failedOnPurpose: requests.filter((r) => r.status === 500).length,
      repliesLostOnPurpose: requests.filter((r) => r.lost).length,
      repeatsAnsweredOnce: requests.filter((r) => r.repeat).length,
      emails: deliveries.length,
      duplicateEmails: [...perAddress.values()].filter((n) => n > 1).length,
      // For each email sent twice: the size of each request that carried it and whether its key had been sent before
      duplicates: [...perAddress]
        .filter(([, n]) => n > 1)
        .map(([pair]) =>
          deliveries
            .filter((d) => d.to + ' ' + d.code === pair)
            .map((d) => ({ emails: d.emails, keyTries: d.tries, at: d.at - (requests[0]?.at ?? 0) }))
        ),
      otherHosts: refusedHosts
    };
  }

  return { outbound, nextCode, summary, deliveries };
}

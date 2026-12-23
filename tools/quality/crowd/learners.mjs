// The crowd's learners (decision 0263). Each learner is one account with one to three phones that run the learner
// app's own progress code. The phones of one learner study one at a time, as one person does, but save to the
// account whenever they like, so two or three of them often sync at the same moment. A World remembers everything
// the learner did, so the end state of every phone and of the account's store can be checked exactly.
import { randomUUID } from 'node:crypto';
import { emptyDay } from '@fluent/shared/usage';
import { utcDay } from '@fluent/shared/time';
import { CARDS as PHONE_TEST_CARDS, DAY, MINUTE, Failure, Phone, World, random } from '../support/phones.mjs';

const CARDS = [...PHONE_TEST_CARDS, 'f.6', 'g.8'];
const SIZES = { 50: 50, 200: 200, '1k': 1000, '3k': 3000 };

/** How many learners take part: one of the listed sizes and nothing else, so no argument can name a destination */
export function population(args) {
  if (args.length !== 1 || !Object.hasOwn(SIZES, args[0]))
    throw Error('Usage: npm run test:crowd -- ' + Object.keys(SIZES).join('|'));
  return SIZES[args[0]];
}
const FAULTS = ['answer lost', 'sent twice', 'request lost'];

/** What happens to a learner during the run, drawn from the run's seed so a failure can be repeated */
export function plan(n, r) {
  const roll = r.next();
  const kind = roll < 0.1 ? 'legacy' : roll < 0.3 ? 'signUp' : 'existing';
  const devices = kind === 'signUp' ? 1 + r.int(2) : 1 + Math.min(2, r.int(4));
  const days = 18 + r.int(8);
  return {
    n,
    kind,
    devices,
    days,
    // Some learners take a new phone halfway: it restores while the others keep saving
    newPhoneDay: r.next() < 0.12 ? 4 + r.int(days - 8) : -1,
    // Some legacy learners never come back: only the nightly copy moves their history
    dormant: kind === 'legacy' && r.next() < 0.2,
    seed: r.int(2 ** 31)
  };
}

export class Learner {
  sent = new Set();
  stored = new Map();
  legacy = new Set();
  added = [];
  phones = [];
  /** The last accepted report of each phone and day */
  usage = new Map();
  lock = Promise.resolve();

  constructor(plan, { client, tally, start, stats }) {
    Object.assign(this, plan);
    this.email = `learner${plan.n}@crowd-check.net`;
    this.client = client;
    this.stats = stats;
    this.r = random(plan.seed);
    this.world = new World({
      account: null,
      start,
      post: (request, phone) => this.post(request, phone),
      check: (actual, expected, label) => tally.check(actual, expected, `learner ${plan.n}: ${label}`)
    });
  }

  /** A phone of this learner, with its own browser, network and installation */
  async addPhone(cookie) {
    const phone = await Phone.open(this.world, `phone ${this.phones.length + 1}`, this.r.int(5 * MINUTE) - 2 * MINUTE);
    phone.cookies = new Map();
    if (cookie) {
      const [name, value] = [cookie.slice(0, cookie.indexOf('=')), cookie.slice(cookie.indexOf('=') + 1)];
      phone.cookies.set(name, value);
    }
    const id = this.n * 4 + this.phones.length;
    phone.network = `10.${(id >> 16) & 255}.${(id >> 8) & 255}.${id & 255}`;
    phone.install = randomUUID();
    phone.ratings = 0;
    phone.revision = 0;
    phone.unsent = new Map();
    this.phones.push(phone);
    return phone;
  }

  /** A phone that signs in after the run to restore what the account holds */
  async checkPhone(origin, run) {
    const res = await fetch(origin + '/crowd/session?id=' + encodeURIComponent(this.world.account), {
      method: 'POST',
      headers: { 'X-Run': run }
    });
    if (!res.ok) throw Error('No session for a new phone: ' + res.status);
    const phone = await this.addPhone((await res.json()).cookie);
    this.phones.pop();
    return phone;
  }

  /** One sync request. Checks that every batch that comes back is one this account's phones sent. */
  async post(request, phone) {
    for (const b of request.push ?? []) this.sent.add(b.id);
    const res = await this.client.request('sync', '/api/v1/progress/sync', { phone, body: request });
    if (res.status !== 200) throw new Failure(res.status);
    const answer = res.body;
    for (const s of answer.stored ?? []) {
      const before = this.stored.get(s.id);
      this.world.check(before === undefined || before === s.seq, true, `batch ${s.id} kept one number`);
      this.world.check(this.sent.has(s.id), true, 'only batches this account sent are confirmed');
      this.stored.set(s.id, s.seq);
    }
    for (const b of answer.pull ?? [])
      this.world.check(this.sent.has(b.id) || this.legacy.has(b.id), true, 'every batch read belongs to this account');
    if (request.checkpoint) this.stats.checkpoints++;
    if (answer.folded) this.stats.foldedPages++;
    return answer;
  }

  /** One study action at a time for the person, whichever phone they hold */
  act(fn) {
    const next = this.lock.then(fn);
    this.lock = next.catch(() => undefined);
    return next;
  }

  /** What one study action does, with the odds of the phone tests (progress-sync-devices.test.mjs) */
  async step(phone) {
    const { r, world } = this;
    world.time += MINUTE + r.int(14 * MINUTE);
    const roll = r.next();
    const own = [`u-${this.n}-a`, `u-${this.n}-b`];
    if (roll < 0.55) {
      if (await phone.rate(r.pick([...CARDS, ...own]), r.pick([1, 3, 3, 4]))) phone.ratings++;
    } else if (roll < 0.61) await phone.undo();
    else if (roll < 0.68) await phone.setHidden(r.pick(CARDS), r.next() < 0.6);
    else if (roll < 0.76) await phone.savePersonal(r.pick(own), { note: `note ${world.time}` });
    else if (roll < 0.78) await phone.deletePersonal(r.pick(own));
    else if (roll < 0.83) await phone.setSetting('newPerDay', r.pick([5, 10, 15, 20]));
    else if (roll < 0.86) await phone.setSetting('topics', r.pick([['general'], ['general', 'legal']]));
    else if (roll < 0.9) await phone.snapshot(r.int(100) / 10);
  }

  /** One save, as the app's engine starts it. A lost or refused round is simply tried again later. */
  async syncOnce(phone) {
    const fault = this.r.next() < 0.1 ? this.r.pick(FAULTS) : 'none';
    try {
      return await phone.sync(fault);
    } catch (err) {
      if (!(err instanceof Failure)) throw err;
      return { again: true, failed: err.status };
    }
  }

  /** Saves until nothing is left either way, waiting a moment after a failure as the app does */
  async settle(phone, rounds = 60) {
    for (let i = 0; i < rounds; i++) {
      const round = await this.syncOnce(phone);
      if (!round.again) return true;
      if (round.failed !== undefined) await new Promise((done) => setTimeout(done, 150 + this.r.int(400)));
    }
    return false;
  }

  /** One phone's study session on one day: a few actions with saves in between, then a final save */
  async session(phone, online) {
    const actions = 3 + this.r.int(7);
    for (let i = 0; i < actions; i++) {
      await this.act(() => this.step(phone));
      if (online && this.r.next() < 0.35) await this.syncOnce(phone);
      await new Promise((done) => setImmediate(done));
    }
    if (online) await this.settle(phone);
    if (online && (this.r.next() < 0.3 || phone.unsent.size)) await this.uploadUsage(phone);
  }

  /**
   * The day's usage statistics, as the app sends them: a higher revision of the same day replaces the last, and every
   * day without an answer, which may or may not have landed, goes again with the next upload. The store sees days pass
   * as the phone does, so a report can also outlive its month there.
   */
  async uploadUsage(phone) {
    const day = utcDay(this.world.time);
    const data = emptyDay(day);
    phone.revision++;
    data.context = { ...data.context, platform: this.n % 2 ? 'ios' : 'android', viewport: 390 };
    data.counters = { 'launch.count': phone.revision, 'session.count': phone.revision, 'rate.knew': phone.ratings };
    phone.unsent.set(day, { day, revision: phone.revision, data });
    return this.sendUsage(phone);
  }

  /** Sends every day that has no answer yet. False while one is still without. */
  async sendUsage(phone) {
    const days = [...phone.unsent.values()];
    const res = await this.client.request('usage', '/api/v1/usage', {
      phone,
      body: { accountId: this.world.account, installId: phone.install, days }
    });
    const accepted = res.status === 200 ? (res.body.accepted ?? []) : [];
    for (const report of days) {
      if (!accepted.some((a) => a.day === report.day && a.revision === report.revision)) continue;
      this.usage.set(phone.install + report.day, report);
      phone.unsent.delete(report.day);
    }
    return phone.unsent.size === 0;
  }

  /** The days of the run: a day's gap, then the phones that study that day study at once */
  async live({ offlineFrom, onDay, newPhone }) {
    const { r, world } = this;
    for (let d = 0; d < this.days; d++) {
      world.time += DAY / 2 + r.int(3 * DAY);
      if (d === this.newPhoneDay) await newPhone(this);
      const today = this.phones.filter((p, i) => i === 0 || r.next() < 0.7);
      await Promise.all(today.map((p) => this.session(p, d < offlineFrom(this))));
      onDay(this, d);
    }
  }
}

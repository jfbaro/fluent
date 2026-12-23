// How the service worker spends the connection (0073, 0303, 0306, 0350, 0351): what goes out at once, what waits, what
// is never asked twice. The browser tests prove that a phone installs, updates and opens offline.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { libraryPacks } from '../../packages/shared/src/library-packs.ts';
import { openPhone, Site, tick, until } from './support/service-worker.mjs';

let site;
let phone;
beforeEach(() => (site = new Site()));
afterEach(async () => {
  vi.useRealTimers();
  await phone.close();
});

const isAsset = (path) => path.startsWith('/assets/');
const isAudio = (path) => path.startsWith('/audio/');
/** Lets the worker's own steps run while every answer is held */
const settle = () => tick(30);
/** What is out once at least `count` requests are, and after a moment in which one too many would have left as well */
async function out(count, which = () => true) {
  const now = () => site.out().filter(which);
  await until(() => now().length >= count, `${count} requests`);
  await settle();
  return now();
}

async function installed(options) {
  const release = site.publish(options);
  phone = await openPhone(site);
  await phone.send({ type: 'setup' });
  expect((await phone.status()).offlineReady).toBe(true);
  return release;
}

describe('one queue for every download (0073)', () => {
  it('takes a release four files at a time and keeps two places for the card on screen', async () => {
    const release = await installed({ cards: 6 });
    site.publish({ assets: 12, cards: 6, mark: 'b' });
    site.holds = (path) => isAsset(path) || isAudio(path);
    const update = phone.send({ type: 'check-update' });
    expect(await out(4, isAsset)).toHaveLength(4);

    // Three recordings of the card on screen: two go at once beside the update, the third waits for a place.
    const [first, second, third] = release.clips;
    await phone.send({ type: 'want', priority: 0, items: [first, second, third] });
    expect(await out(2, isAudio)).toEqual([first.url, second.url]);
    // The place an update file leaves goes to the card before the update's next file.
    site.answer(site.out().find(isAsset));
    expect(await out(3, isAudio)).toEqual([first.url, second.url, third.url]);
    expect(await out(3, isAsset)).toHaveLength(3);
    site.answerAll();
    await update;
    expect((await phone.status()).updateReady).toBe(true);
  });

  it('sends the card on screen first and the update last (RFC 9218)', async () => {
    const release = await installed();
    const hint = (path) => site.asked.find((request) => request.path === path).priority;
    expect(site.asked.filter(({ path }) => isAsset(path)).map(({ priority }) => priority)).toEqual([
      'low',
      'low',
      'low'
    ]);
    const [now, next] = release.clips;
    await phone.send({ type: 'want', priority: 0, items: [now] });
    await phone.send({ type: 'want', priority: 1, items: [next] });
    await until(() => site.timesAsked(next.url), 'the next card');
    expect([hint(now.url), hint(next.url)]).toEqual(['high', 'auto']);
  });

  it('asks for a file once, however many ask for it, and never again once it is on the phone', async () => {
    const release = await installed();
    const [clip] = release.clips;
    site.holds = isAudio;
    await phone.send({ type: 'want', priority: 1, items: [clip] });
    await phone.send({ type: 'want', priority: 0, items: [clip] });
    await until(() => site.waiting.length, 'the recording');
    site.answerAll();
    await until(async () => (await phone.status()).verifiedBytes >= clip.bytes);
    await settle();
    await phone.send({ type: 'want', priority: 0, items: [clip] });
    await settle();
    expect(site.timesAsked(clip.url)).toBe(1);
  });

  it('gives a background place back when the card on screen asks for a file already on its way', async () => {
    await installed({ cards: 6 });
    const next = site.publish({ assets: 12, cards: 6, mark: 'b' });
    site.holds = isAsset;
    const update = phone.send({ type: 'check-update' });
    const early = await out(4);
    for (const path of early)
      await phone.send({ type: 'want', priority: 0, items: [next.assets.find(({ url }) => url === path)] });
    for (const path of early) site.answer(path);
    expect(await out(4)).toHaveLength(4);
    site.answerAll();
    await update;
  });
});

describe('what the browser already holds is not asked again (0306)', () => {
  it('uses a held copy of an app file, and keeps no second copy of a recording', async () => {
    const release = await installed();
    await phone.send({ type: 'want', priority: 0, items: release.clips.slice(0, 1) });
    await until(() => site.timesAsked(release.clips[0].url), 'the recording');
    const modes = (wanted) => new Set(site.asked.filter(({ path }) => wanted(path)).map(({ cache }) => cache));
    expect(modes(isAsset)).toEqual(new Set(['default']));
    expect(modes(isAudio)).toEqual(new Set(['no-store']));
  });
});

describe('a look for a new release (0106)', () => {
  it('asks the site at most once a minute, however often the app comes back', async () => {
    await installed();
    const looks = () => site.timesAsked('/');
    const before = looks();
    for (let i = 0; i < 3; i++) await phone.send({ type: 'discover' });
    expect(looks()).toBe(before);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 61_000 });
    for (let i = 0; i < 3; i++) await phone.send({ type: 'discover' });
    expect(looks()).toBe(before + 1);
  });
});

describe('a download that goes silent (0592)', () => {
  const CATALOG = '/content/catalog-b.json';
  /** How long a download that nobody waits for may be silent, and one that someone waits for */
  const MINUTE = 60_000;
  const WAITED = 15_000;
  const indexOf = (release) => release.assets.find(({ kind }) => kind === 'index').url;

  it('is asked again after a minute without a byte, while the release in use keeps opening', async () => {
    const first = await installed();
    const second = site.publish({ mark: 'b' });
    site.holds = (path) => path === CATALOG;
    const update = phone.send({ type: 'check-update' });
    await out(1);
    expect(await phone.launch()).toBe(first.generation);

    phone.silence(MINUTE);
    await until(() => site.out().length === 0, 'the silent request to end');
    phone.skipPauses();
    await until(() => site.timesAsked(CATALOG) === 2, 'the second try');
    site.answerAll();
    await update;
    expect((await phone.status()).updateReady).toBe(true);
    expect(await phone.launch()).toBe(second.generation);
  });

  it('gives up after four tries, keeps the release in use, and the next look finishes the update', async () => {
    const first = await installed();
    const second = site.publish({ mark: 'b' });
    site.holds = (path) => path === CATALOG;
    const update = phone.send({ type: 'check-update' });
    for (let attempt = 1; attempt <= 4; attempt++) {
      await until(() => site.timesAsked(CATALOG) === attempt && site.out().length === 1, `try ${attempt}`);
      phone.silence(MINUTE);
      await until(() => site.out().length === 0, 'the silent request to end');
      await settle();
      phone.skipPauses();
    }
    await update;
    expect((await phone.status()).updateReady).toBe(false);
    expect(await phone.launch()).toBe(first.generation);
    expect(await phone.cached()).toEqual(expect.arrayContaining(first.assets.map(({ url }) => url)));

    site.answerAll();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60_000);
    await phone.send({ type: 'check-update' });
    expect((await phone.status()).updateReady).toBe(true);
    expect(await phone.launch()).toBe(second.generation);
  });

  it('answers a first page within one silence, and a new try starts at once', async () => {
    const release = site.publish();
    const catalog = release.assets.find(({ kind }) => kind === 'text').url;
    phone = await openPhone(site);
    site.holds = (path) => path === catalog;
    const waiting = phone.read(catalog).then(
      () => 'answered',
      () => 'failed'
    );
    await out(1);
    phone.silence(WAITED);
    expect(await waiting).toBe('failed');
    expect(site.timesAsked(catalog)).toBe(1);

    site.holds = () => false;
    expect(await (await phone.read(catalog)).text()).toBe('{"catalog":"a"}');
  });

  it('leaves an update alone for a minute, as it may only be behind the card on screen', async () => {
    await installed();
    const next = site.publish({ mark: 'b' });
    for (const path of ['/', indexOf(next), CATALOG]) {
      const before = site.timesAsked(path);
      site.holds = (asked) => asked === path;
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * MINUTE);
      const update = phone.send({ type: 'check-update' });
      await out(1);
      phone.silence(WAITED);
      await settle();
      expect(site.out(), `${path} is still on its way`).toEqual([path]);
      phone.silence(MINUTE - WAITED);
      await until(() => site.out().length === 0, `${path} to end`);
      site.holds = () => false;
      phone.skipPauses();
      await update;
      expect(site.timesAsked(path)).toBeGreaterThan(before);
    }
    expect((await phone.status()).updateReady).toBe(true);
  });

  it('gives up on the page of a first installation after fifteen seconds, as someone is waiting', async () => {
    const release = site.publish();
    phone = await openPhone(site);
    site.holds = (path) => path === '/';
    const setup = phone.send({ type: 'setup' });
    await out(1);
    phone.silence(WAITED);
    await setup;
    expect(site.out()).toEqual([]);

    site.holds = (path) => path === indexOf(release);
    const again = phone.send({ type: 'setup' });
    await out(1);
    phone.silence(WAITED);
    await again;
    expect(site.out()).toEqual([]);

    site.holds = () => false;
    await phone.send({ type: 'setup' });
    expect((await phone.status()).offlineReady).toBe(true);
  });

  it('does not keep someone waiting through four tries for a file they opened', async () => {
    const release = await installed();
    const [clip] = release.clips;
    site.holds = isAudio;
    await phone.send({ type: 'want', priority: 0, items: [clip] });
    await out(1);
    phone.silence(WAITED);
    await until(() => site.out().length === 0, 'the silent request to end');
    phone.skipPauses();
    await settle();
    expect(site.timesAsked(clip.url)).toBe(1);
  });
});

describe('Download library', () => {
  it('asks for sixteen packs at once and leaves the study places free (0303, 0351)', async () => {
    const release = await installed({ cards: 60, packs: true });
    const packs = await libraryPacks(release.clips);
    expect(packs.length).toBeGreaterThan(20);
    for (const pack of packs)
      site.files.set(pack.url, Buffer.concat(pack.clips.map((clip) => site.files.get(`/audio/${clip.sha256}.mp3`))));
    site.holds = isAudio;
    const download = phone.send({ type: 'bulk', action: 'start', allowCellular: false });
    await until(() => site.waiting.length, 'the first packs');
    // The window opens as answers come: four, then eight, then sixteen, and no wider.
    let widest = 0;
    for (let answers = 0; answers < 60; answers++) {
      const asked = site.asked.length;
      site.answer(site.out()[0]);
      await until(() => site.asked.length > asked, 'the next pack');
      await tick(2);
      widest = Math.max(widest, site.waiting.length);
    }
    expect(widest).toBe(16);
    // Recordings of packs still to come, asked for by the card on screen: all six shared places are free for them.
    const later = packs.filter(({ url }) => !site.timesAsked(url)).flatMap(({ clips }) => clips);
    const wanted = release.clips.filter(({ sha256 }) => later.some((clip) => clip.sha256 === sha256)).slice(0, 7);
    await phone.send({ type: 'want', priority: 0, items: wanted });
    expect(await out(6, (path) => path.endsWith('.mp3'))).toHaveLength(6);
    site.answerAll();
    await download;
    expect((await phone.status()).bulk).toBe('complete');
  });

  it('leaves the study places free when recordings come one by one, as from a release without packs (0303)', async () => {
    const release = await installed({ cards: 60 });
    site.holds = isAudio;
    const download = phone.send({ type: 'bulk', action: 'start', allowCellular: false });
    const library = (await out(4)).length;
    await phone.send({ type: 'want', priority: 0, items: release.clips.slice(-7) });
    expect(await out(library + 6)).toHaveLength(library + 6);
    site.answerAll();
    await download;
  });

  it('starts beside an update that has the background places, instead of waiting for it (0303)', async () => {
    await installed({ cards: 60 });
    site.publish({ mark: 'b', assets: 12, cards: 60 });
    site.holds = (path) => isAsset(path) || isAudio(path);
    const update = phone.send({ type: 'check-update' });
    expect(await out(4, isAsset)).toHaveLength(4);
    const download = phone.send({ type: 'bulk', action: 'start', allowCellular: false });
    expect(await out(4, isAudio)).toHaveLength(4);
    site.answerAll();
    await Promise.all([update, download]);
  });

  it('asks the site when the learner taps it, whatever the browser says of the connection (0594)', async () => {
    await installed({ cards: 8 });
    phone.navigator.onLine = false;
    await phone.send({ type: 'bulk', action: 'start', allowCellular: false });
    expect((await phone.status()).bulk).toBe('complete');
  });

  it('says there is no connection when the site does not answer that tap, and goes on when it is back', async () => {
    await installed({ cards: 8 });
    phone.navigator.onLine = false;
    site.offline = true;
    await phone.send({ type: 'bulk', action: 'start', allowCellular: false });
    expect((await phone.status()).bulk).toBe('offline');
    phone.navigator.onLine = true;
    site.offline = false;
    await phone.send({ type: 'status' });
    await until(async () => (await phone.status()).bulk === 'complete', 'the library');
  });

  it('tells the page how far it is a few times a second, not once a file', async () => {
    await installed({ cards: 60 });
    phone.page.messages.length = 0;
    const started = Date.now();
    await phone.send({ type: 'bulk', action: 'start', allowCellular: false });
    expect((await phone.status()).bulk).toBe('complete');
    // 180 recordings: one message when it starts, one when it ends, and one each 700 ms between
    expect(phone.page.messages.length).toBeLessThanOrEqual(3 + (Date.now() - started) / 700);
  });
});

describe('the cleanup after a new release starts', () => {
  /** A day later, a new release opens in a page with this id and proves itself, which leaves the cleanup for later */
  async function start(mark, id) {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 25 * 3_600_000 });
    const release = site.publish({ mark });
    await phone.send({ type: 'check-update' });
    expect(await phone.launch(id)).toBe(release.generation);
    await phone.send({ type: 'booted' });
    return release;
  }

  it('keeps a release found while it runs, which then opens without a connection (R581)', async () => {
    await installed();
    await start('b', 'page-2');
    const next = site.publish({ mark: 'c' });
    let listed;
    phone.files.busy = new Promise((resolve) => (listed = resolve));
    phone.elapse(10_000);
    await settle();
    const look = phone.send({ type: 'check-update' });
    await settle();
    listed();
    await look;
    await settle();
    const files = await phone.cached();
    expect(next.assets.filter(({ url }) => !files.includes(url))).toEqual([]);
    site.files.clear();
    expect(await phone.launch('page-3')).toBe(next.generation);
  });

  it('forgets the pages closed over a day ago, and keeps the release of one still open', async () => {
    const first = await installed();
    for (const id of ['closed-1', 'closed-2']) await phone.launch(id);
    const second = await start('b', 'left-open');
    phone.pages.push({ id: 'left-open', postMessage: () => undefined });
    phone.elapse(10_000);
    await settle();
    await start('c', 'closed-3');
    await start('d', 'today');
    phone.elapse(10_000);
    const kept = async (release) => (await phone.cached()).filter((path) => release.assets.some((a) => a.url === path));
    await until(async () => (await kept(first)).length === 0, 'the files of the first release to go');
    expect((await kept(second)).length).toBe(second.assets.length);
    await until(async () => (await phone.rows('pins')).length === 2, 'the pages closed long ago to go');
    expect(await phone.rows('pins')).toEqual(['left-open', 'today']);
  });
});

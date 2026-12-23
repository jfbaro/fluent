import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connected, api } from '../api.ts';
import { connection } from './connection.ts';

const win = new EventTarget();
const nav = { onLine: true };
const answer = () => Response.json({});
const fetchFn = vi.fn<typeof fetch>();
let heard: boolean[];
let unfollow: () => unknown;

/** The browser reports a change, as it does when the phone loses its network or finds one */
function reports(online: boolean): void {
  nav.onLine = online;
  win.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

beforeEach(() => {
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('fetch', fetchFn);
  fetchFn.mockReset().mockImplementation(async () => answer());
  connection.watch();
  reports(true);
  heard = [];
  unfollow = connection.follow((online) => heard.push(online));
});

afterEach(() => {
  unfollow();
  vi.unstubAllGlobals();
});

describe('whether there is a connection (0594)', () => {
  it('is what the browser says, and asks the server nothing, while the browser says online', async () => {
    expect(connection.online).toBe(true);
    expect(await connected()).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
    reports(false);
    expect(connection.online).toBe(false);
    reports(true);
    expect(heard).toEqual([false, true]);
  });

  it('is there once the server answers, even with a refusal, whatever the browser says', async () => {
    nav.onLine = false;
    expect(connection.online).toBe(false);
    fetchFn.mockResolvedValueOnce(Response.json({ error: 'SIGN_IN' }, { status: 401 }));
    await expect(api('/api/v1/me')).rejects.toMatchObject({ status: 401 });
    expect(connection.online).toBe(true);
    await api('/api/v1/me');
    expect(heard, 'said once').toEqual([true]);
  });

  it('is gone again when a request gets no answer or the browser reports a change', async () => {
    nav.onLine = false;
    await api('/api/v1/me');
    fetchFn.mockRejectedValueOnce(new TypeError('Load failed'));
    await expect(api('/api/v1/me')).rejects.toMatchObject({ status: 0 });
    expect(connection.online).toBe(false);
    await api('/api/v1/me');
    reports(false);
    expect(connection.online).toBe(false);
    expect(heard).toEqual([true, false, true, false]);
  });

  it('is not proven by an answer to a request from before the browser reported a change', async () => {
    let arrive!: (answer: Response) => void;
    fetchFn.mockImplementationOnce(() => new Promise((resolve) => (arrive = resolve)));
    const last = api('/api/v1/me');
    reports(false);
    arrive(answer());
    await last;
    expect(connection.online).toBe(false);
    expect(heard).toEqual([false]);
  });

  it('is asked of the server for something the learner wants while the browser says offline', async () => {
    nav.onLine = false;
    fetchFn.mockRejectedValueOnce(new TypeError('Load failed'));
    expect(await connected()).toBe(false);
    expect(await connected()).toBe(true);
    expect(await connected()).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('stays when a request fails while the browser says online: that is the server, not the connection', async () => {
    fetchFn.mockRejectedValueOnce(new TypeError('Load failed'));
    await expect(api('/api/v1/me')).rejects.toMatchObject({ status: 0 });
    expect(connection.online).toBe(true);
    expect(heard).toEqual([]);
  });
});

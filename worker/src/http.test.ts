import { describe, expect, it } from 'vitest';
import type { Env } from './env.ts';
import { receiveKofi } from './support.ts';
import { readJson, edgePolicy, afterAnswer } from './http.ts';

const request = (body: string) => new Request('https://fluent.example/api/v1/test', { method: 'POST', body });

describe('bounded JSON bodies', () => {
  it('accepts exactly the byte limit and handles multibyte UTF-8', async () => {
    const body = JSON.stringify({ value: 'ação 日本語' });
    const bytes = new TextEncoder().encode(body).byteLength;
    expect(await readJson(request(body), bytes)).toEqual({ value: 'ação 日本語' });
    await expect(readJson(request(body), bytes - 1)).rejects.toMatchObject({ status: 413, code: 'BODY_TOO_LARGE' });
  });

  it('stops an oversized streamed request instead of buffering the remaining body (R65)', async () => {
    let pulls = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulls++;
          controller.enqueue(new Uint8Array(8));
          if (pulls === 100) controller.close();
        },
        cancel() {
          cancelled = true;
        }
      },
      { highWaterMark: 0 }
    );
    const req = new Request('https://fluent.example/api/v1/test', {
      method: 'POST',
      body: stream,
      duplex: 'half'
    } as RequestInit);
    await expect(readJson(req, 12)).rejects.toMatchObject({ status: 413, code: 'BODY_TOO_LARGE' });
    expect(pulls).toBe(2);
    expect(cancelled).toBe(true);
  });

  it('keeps rejecting non-object and malformed JSON', async () => {
    for (const body of ['', 'null', '[]', '42', '{']) {
      await expect(readJson(request(body))).rejects.toMatchObject({ status: 400, code: 'INVALID_JSON' });
    }
  });

  it('decodes a UTF-8 sequence divided between chunks', async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ value: 'é' }));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      }
    });
    const req = new Request('https://fluent.example/api/v1/test', {
      method: 'POST',
      body: stream,
      duplex: 'half'
    } as RequestInit);
    expect(await readJson(req, bytes.byteLength)).toEqual({ value: 'é' });
  });
});

it('counts bytes in a webhook even without a declared length (R66)', async () => {
  const env = { KOFI_VERIFICATION_TOKEN: 'fixture' } as Env;
  const form = (data: string) =>
    new Request('https://fluent.example/api/v1/webhooks/ko-fi', {
      method: 'POST',
      body: new URLSearchParams({ data })
    });
  await expect(receiveKofi(form('x'.repeat(65532)), env)).rejects.toMatchObject({ status: 413 });
  await expect(receiveKofi(form('x'.repeat(65531)), env)).rejects.toMatchObject({ status: 400 });
  await expect(receiveKofi(form('null'), env)).rejects.toMatchObject({ status: 400 });
});
it('rejects bad UTF-8 inside JSON strings and an absent body', async () => {
  const bad = new Request('https://fluent.example', {
    method: 'POST',
    body: Uint8Array.of(123, 34, 97, 34, 58, 34, 255, 34, 125)
  });
  for (const req of [bad, new Request('https://fluent.example', { method: 'POST' })])
    await expect(readJson(req)).rejects.toMatchObject({ status: 400, code: 'INVALID_JSON' });
});

it('preserves 413 on cancellation errors and releases the stream lock', async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(20));
    },
    cancel() {
      throw new Error('already closed');
    }
  });
  const req = new Request('https://fluent.example/', {
    method: 'POST',
    body: stream,
    duplex: 'half',
    headers: { 'Content-Length': '1' }
  } as RequestInit);
  await expect(readJson(req, 19)).rejects.toMatchObject({ status: 413 });
  expect(req.body?.locked).toBe(false);
});

it('only public immutable files may bypass the Worker on a second request', () => {
  const value = 'public, max-age=31536000, immutable';
  const policy = (path: string, status = 200, extra: Record<string, string> = {}) => {
    const headers = edgePolicy(
      path,
      new Response(null, {
        status,
        headers: {
          'Cache-Control': value,
          'CDN-Cache-Control': 'public',
          'Cloudflare-CDN-Cache-Control': 'public',
          ...extra
        }
      })
    ).headers;
    expect(headers.has('CDN-Cache-Control') || headers.has('Cloudflare-CDN-Cache-Control')).toBe(false);
    return headers.get('Cache-Control');
  };
  for (const path of ['/', '/admin/', '/privacy', '/sw.js', '/api/v1/profile.js', '/audio/test.mp3'])
    expect(policy(path)).toContain('private');
  for (const path of ['/content/text', '/assets/app.js', '/releases/v.json', '/admin/assets/app.js']) {
    expect(policy(path)).toBe(value);
    expect(policy(path, 404)).toContain('no-store');
    expect(policy(path, 200, { 'Set-Cookie': 'x=y' })).toContain('no-store');
  }
});

it('keeps a revalidated file revalidatable, so an unchanged one answers 304 instead of its bytes (0306)', () => {
  const policy = (status: number, headers: Record<string, string>) =>
    edgePolicy('/robots.txt', new Response(status === 304 ? null : 'x', { status, headers })).headers.get(
      'Cache-Control'
    );
  const staticAsset = { 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"abc"' };
  expect(policy(200, staticAsset)).toBe('private, no-cache, max-age=0, must-revalidate');
  expect(policy(304, staticAsset)).toBe('private, no-cache, max-age=0, must-revalidate');
  expect(policy(200, { 'Cache-Control': 'public, max-age=0, must-revalidate' })).toBe('private, no-store');
  expect(policy(404, staticAsset)).toBe('private, no-store');
  expect(policy(200, { 'Cache-Control': 'public, max-age=3600', ETag: '"abc"' })).toBe('private, no-store');
});

describe('work after the answer', () => {
  it('hands the work to waitUntil and keeps its failure from the person', async () => {
    const kept: Promise<unknown>[] = [];
    afterAnswer({ waitUntil: (p) => kept.push(p) }, Promise.reject(new Error('counter down')));
    expect(kept).toHaveLength(1);
    await expect(kept[0]).resolves.toBeUndefined();
  });

  it('still runs, quietly, where there is no waitUntil', async () => {
    let ran = false;
    afterAnswer(
      undefined,
      Promise.resolve().then(() => (ran = true))
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(ran).toBe(true);
  });
});

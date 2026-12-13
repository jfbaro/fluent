import { describe, expect, it } from 'vitest';
import { readJson } from './http.ts';

const request = (body: string) => new Request('https://fluent.example/api/v1/test', { method: 'POST', body });

describe('bounded JSON bodies', () => {
  it('accepts exactly the byte limit and handles multibyte UTF-8', async () => {
    const body = JSON.stringify({ value: 'ação 日本語' });
    const bytes = new TextEncoder().encode(body).byteLength;
    expect(await readJson(request(body), bytes)).toEqual({ value: 'ação 日本語' });
    await expect(readJson(request(body), bytes - 1)).rejects.toMatchObject({ status: 413, code: 'BODY_TOO_LARGE' });
  });

  it('stops an oversized streamed request instead of buffering the remaining body', async () => {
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

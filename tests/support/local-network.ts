import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { BASE } from './fluent.ts';

/** A disposable phone origin. Service worker fetches reach this server even in WebKit. */
export async function localNetwork() {
  const worker = new URL(BASE);
  if (worker.protocol !== 'http:' || worker.hostname !== '127.0.0.1') throw new Error('Needs a local Worker');
  const network = {
    origin: '',
    /** HTTP status, -1 for a broken stream, -2 for a short but readable body, or 0 to pass through. */
    interrupt: (_path: string, _library: boolean, _range?: string): number | Promise<number> => 0,
    close() {
      server.close();
      server.closeAllConnections();
      for (const req of active) req.destroy();
    }
  };
  const active = new Set<ReturnType<typeof request>>();
  const server = createServer(async (req, res) => {
    const path = req.url ?? '/';
    if ('http://' + req.headers.host !== network.origin || !path.startsWith('/') || path.startsWith('//')) {
      res.writeHead(400).end();
      return;
    }
    const status = await network.interrupt(path, req.headers['x-fluent-download'] === 'library', req.headers.range);
    if (res.destroyed) return;
    if (status < 0) {
      // The same byte, either cut off midstream or delivered as a short response (0428, 0431).
      res.writeHead(200, { 'cache-control': 'no-store', 'content-length': status === -1 ? 2 : 1, connection: 'close' });
      res.end(Buffer.from([0]));
      return;
    }
    if (status) {
      res.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: status === 401 ? 'SIGNED_OUT' : 'UNAVAILABLE' } }));
      return;
    }
    const headers = { ...req.headers, host: worker.host };
    if (headers.origin === network.origin) headers.origin = worker.origin;
    const upstream = request(
      { hostname: worker.hostname, port: worker.port, path, method: req.method, headers },
      (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.on('error', () => res.destroy()).pipe(res);
      }
    );
    active.add(upstream);
    upstream.on('close', () => active.delete(upstream));
    upstream.on('error', () => res.destroy());
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No local test origin');
  network.origin = 'http://127.0.0.1:' + address.port;
  return network;
}

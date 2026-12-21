/** Match the public page to its immutable manifest. Never accept a release change during a check (0432). */
import { createHash } from 'node:crypto';

export function isGeneration(value) {
  return typeof value === 'string' && /^[1-9]\d{0,14}$/.test(value);
}

export async function readPublication(base, get = fetch) {
  const read = async (path) => {
    const res = await get(base + path, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (res.status !== 200) throw Error('Missing release response.');
    return res;
  };
  const page = await read('/');
  const generation = page.headers.get('x-fluent-publication');
  const html = await page.text();
  const manifestKey = /name="fluent-release-manifest"\s+content="\/(releases\/manifest\.[0-9a-f]{32}\.json)"/.exec(
    html
  )?.[1];
  const manifestSha = /name="fluent-release-manifest-sha256"\s+content="([0-9a-f]{64})"/.exec(html)?.[1];
  if (
    !isGeneration(generation) ||
    !manifestSha ||
    manifestKey !== 'releases/manifest.' + manifestSha.slice(0, 32) + '.json'
  )
    throw Error('Missing or inconsistent publication metadata.');
  const bytes = Buffer.from(await (await read('/' + manifestKey)).arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== manifestSha) throw Error('Wrong manifest digest.');
  let releaseId;
  try {
    releaseId = JSON.parse(bytes.toString()).releaseId;
  } catch {
    throw Error('Unreadable release manifest.');
  }
  if (typeof releaseId !== 'string' || !/^[0-9a-f]{16}$/.test(releaseId)) throw Error('Invalid release ID.');
  return { generation: Number(generation), releaseId, manifestKey, manifestSha };
}

export function requirePublication(expected, served) {
  for (const key of ['generation', 'releaseId', 'manifestKey', 'manifestSha']) {
    if (!expected?.[key] || expected[key] !== served?.[key])
      throw Error('The served release changed or does not match the build.');
  }
}

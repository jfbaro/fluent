/**
 * The public privacy policy at `/privacy` (decision 0028), in the reader's language. It works before installation and
 * sign-in. Its pages are files the build wrote from privacy-policy.ts (decision 0584).
 */
import type { Env } from './env.ts';
import { requestLanguage } from './sign-in/request-language.ts';

export async function privacyPage(request: Request, env: Pick<Env, 'ASSETS'>): Promise<Response> {
  const { origin, searchParams } = new URL(request.url);
  // One of the four languages, whatever the address asks for: nothing else enters the path.
  const language = requestLanguage(searchParams.get('lang'), request.headers.get('Accept-Language'));
  const page = await env.ASSETS.fetch(new Request(new URL(`/privacy/${language}`, origin), request));
  const res = new Response(page.body, page);
  res.headers.set('Content-Language', language);
  res.headers.set('Vary', 'Accept-Language');
  return res;
}

/**
 * The human check on the sign-in screens (Cloudflare Turnstile, decision 0014), shared by the learner and
 * admin apps. The widget runs as soon as the screen opens and stays invisible unless Cloudflare wants one
 * interaction; then a checkbox appears in the given container. Each code request spends one token, and the
 * widget fetches a fresh one straight away for the next request (Resend code).
 */
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const WAIT_MS = 30_000;

interface TurnstileApi {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile did not start')));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('Turnstile could not be loaded'));
    };
    document.head.append(script);
  });
  return loading;
}

export interface HumanCheck {
  /** A fresh token, or null when the check could not run (offline, blocked script, failed challenge) */
  token(): Promise<string | null>;
  dispose(): void;
}

export function humanCheck(
  container: HTMLElement,
  siteKey: string,
  options: { theme?: 'light' | 'dark' | 'auto'; language?: string } = {}
): HumanCheck {
  let api: TurnstileApi | null = null;
  let widgetId: string | null = null;
  let ready: string | null = null;
  let waiting: ((token: string | null) => void)[] = [];
  let disposed = false;

  const hand = (token: string | null) => {
    const list = waiting;
    waiting = [];
    for (const resolve of list) resolve(token);
  };
  const renew = () => {
    if (api && widgetId !== null && !disposed) api.reset(widgetId);
  };

  const started = loadScript()
    .then((loaded) => {
      if (disposed) return;
      api = loaded;
      widgetId = loaded.render(container, {
        sitekey: siteKey,
        action: 'sign-in',
        appearance: 'interaction-only',
        execution: 'render',
        size: 'flexible',
        theme: options.theme ?? 'auto',
        language: options.language ?? 'auto',
        callback: (token: string) => {
          if (waiting.length) {
            hand(token);
            renew();
          } else ready = token;
        },
        'expired-callback': () => {
          ready = null;
        },
        'error-callback': () => {
          ready = null;
          hand(null);
          // Handled here: Turnstile retries on its own.
          return true;
        }
      });
    })
    .catch(() => hand(null));

  return {
    async token() {
      await started;
      if (!api || widgetId === null) return null;
      if (ready) {
        const token = ready;
        ready = null;
        renew();
        return token;
      }
      return new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => {
          waiting = waiting.filter((w) => w !== settle);
          resolve(null);
        }, WAIT_MS);
        const settle = (token: string | null) => {
          clearTimeout(timer);
          resolve(token);
        };
        waiting.push(settle);
      });
    },
    dispose() {
      disposed = true;
      hand(null);
      if (api && widgetId !== null) api.remove(widgetId);
    }
  };
}

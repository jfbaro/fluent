/** A site for the passkey tests (0534 and 0535): the Worker's router over an in-memory database, asked as phones ask it */
import worker from '../../../worker/src/index.ts';
import { openSession } from '../../../worker/src/sign-in/auth.ts';
import { d1, migratedDatabase } from './d1-sqlite.mjs';
import { learnerStores } from './learner-store.mjs';

/** One site: its own address, database and secrets, two learners and an administrator */
export function site(origin) {
  const db = migratedDatabase(['ana', 'ben', 'owner']);
  db.exec("UPDATE users SET role='admin' WHERE id='owner'");
  const env = {
    DB: d1(db),
    OTP_DELIVERY: 'dev-log',
    OTP_PEPPER: 'synthetic'.repeat(5),
    SESSION_PEPPER: 'test-only'.repeat(5),
    PUBLIC_ORIGIN: origin
  };
  env.LEARNERS = learnerStores(env);
  const api = async (path, { cookie = '', method = 'POST', body, from = origin, headers } = {}) => {
    const request = new Request(`${from}/api/v1/${path}`, {
      method,
      headers: { origin: from, cookie, ...headers },
      body: body && JSON.stringify(body)
    });
    const response = await worker.fetch(request, env);
    return {
      status: response.status,
      body: await response.json(),
      cookie: response.headers.get('Set-Cookie')?.split(';')[0]
    };
  };
  /** What a person does with the keys of one app: `keys` is where they are listed, `auth` where they sign in */
  const app = (keys, auth) => ({
    async make(cookie, key, over) {
      const { body: options } = await api(`${keys}/options`, { cookie });
      return api(keys, { cookie, body: { answer: await key.create(options, over) } });
    },
    async signIn(key, over) {
      const { body: options } = await api(`${auth}/options`);
      return api(auth, { body: { answer: await key.sign(options, over) } });
    },
    list: (cookie) => api(keys, { cookie, method: 'GET' }),
    remove: (cookie, id) => api(`${keys}/${id}`, { cookie, method: 'DELETE' })
  });
  return {
    db,
    env,
    api,
    phone: async (id, method = 'google') => (await openSession(env, id, Date.now(), method)).split(';')[0],
    ...app('passkeys', 'auth/passkey'),
    admin: app('admin/passkeys', 'auth/admin-passkey'),
    /** The owner opens the emergency window for an hour (`npm run admin:break-glass`) */
    breakGlass: () =>
      db
        .prepare("INSERT OR REPLACE INTO app_settings(key,value,updated_at) VALUES('adminCodesUntil',?,0)")
        .run(String(Date.now() + 3_600_000)),
    close() {
      env.LEARNERS.close();
      db.close();
    }
  };
}

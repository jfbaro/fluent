/**
 * The staging test learner (tools/release/sites.mjs) signs in at every staging deploy (tools/release/check-site.mjs),
 * as a phone that has never seen the account, and the check starts that learner afresh in two ways.
 *
 * Its codes: one address may ask for 10 codes a day (CODE_LIMITS in worker/src/sign-in/auth.ts). On 13 December a day of ten
 * deploys used them up, so the next check could not sign in (R81). Before it asks, the check clears that learner's own
 * per-address code counters, found through the codes it was sent (each challenge keeps the address's key until a day
 * after it expires, longer than any counter's window). Every other address, network and browser keeps its limits.
 *
 * Its progress: the check saves the learner's answers to its account (decision 0114), and a phone with nothing on it
 * takes them back right after sign-in. Two answers a deploy fill the day's ten new cards after five deploys, and the
 * check then finds no card to study (R162). Before it signs in, the check forgets what the learner saved.
 *
 * @param {(sql: string) => unknown} run runs SQL on the site's database
 * @param {string} email the test learner's address
 */
export function clearCodeLimits(run, email) {
  const address = email.replace(/'/g, "''");
  run(
    `DELETE FROM rate_limits WHERE bucket IN (
       SELECT 'code-address-' || span.name || ':' || otp.email_mac
         FROM otp_challenges otp JOIN users ON users.id = otp.user_id
         CROSS JOIN (SELECT 'minute' AS name UNION ALL SELECT 'hour' UNION ALL SELECT 'day') span
        WHERE users.email = '${address}')`
  );
}

/**
 * Forgets every batch of answers the test learner saved to its account, so the next check is a new phone on an
 * account with nothing saved. The batches go for this one learner only, the way they go with an account (0114); the
 * learner stays, and every other account keeps its progress.
 *
 * @param {(sql: string) => unknown} run runs SQL on the site's database
 * @param {string} email the test learner's address
 */
export function clearSavedProgress(run, email) {
  const address = email.replace(/'/g, "''");
  run(`DELETE FROM progress_batches WHERE user_id = (SELECT id FROM users WHERE email = '${address}')`);
}

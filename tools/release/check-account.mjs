/**
 * The staging test learner (tools/release/sites.mjs) signs in with an email code at every staging deploy
 * (tools/release/check-site.mjs), and one address may ask for 10 codes a day (CODE_LIMITS in worker/src/auth.ts).
 * On 13 December a day of ten deploys used them up, so the next check could not sign in (R81).
 *
 * Before it asks, the check clears that learner's own per-address code counters, found through the codes it was
 * sent (each challenge keeps the address's key until a day after it expires, longer than any counter's window).
 * Every other address, network and browser keeps its limits.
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

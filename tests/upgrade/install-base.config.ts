/**
 * Copied beside the old release’s browser config for the first half of an update rehearsal (0433).
 * The sign-in API answers while the first page still returns 503. Use the learner page as the
 * readiness probe, with the old release’s own server, browser projects and time limits.
 */
import release from './playwright.config.ts';
import { BASE } from '../support/fluent.ts';

const server = release.webServer;
if (!server || Array.isArray(server)) throw new Error('The old release needs one local Worker');
export default { ...release, webServer: { ...server, url: BASE } };

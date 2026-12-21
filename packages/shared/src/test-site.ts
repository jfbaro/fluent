/**
 * The sites where people test: staging, and a Worker on this computer. Only there can an administrator make an account
 * start as new (decision 0402). The Worker asks before it erases, and the phone asks again, so production does neither.
 */
const STAGING = ['staging.fluent.barolab.dev', 'fluent-staging.jfbaro.workers.dev'];
const LOCAL = ['127.0.0.1', 'localhost'];

export const isStaging = (hostname: string): boolean => STAGING.includes(hostname);

export const isTestSite = (hostname: string): boolean => isStaging(hostname) || LOCAL.includes(hostname);

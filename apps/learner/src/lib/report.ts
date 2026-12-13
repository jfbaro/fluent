/**
 * Report an issue (docs/decisions/0044-share-fluent.md): Settings › About opens a new issue on Fluent's public GitHub
 * repository with the bug form's device field already filled in. Only the kind of phone, whether Fluent runs from
 * the Home Screen, the release and the browser go into the link; never cards, progress, notes or the account.
 */
import type { Platform } from '@fluent/shared/usage';
import { releaseName } from './content.ts';
import { platform, standalone } from './platform.ts';

/** Fluent's public source code */
export const REPOSITORY_URL = 'https://github.com/jfbaro/fluent';

const PHONES: Record<Platform, string> = { ios: 'iPhone', android: 'Android', other: 'Other device' };

export interface DeviceFacts {
  platform: Platform;
  installed: boolean;
  release: string | null;
  userAgent: string;
}

/** A new issue from the repository's bug form (.github/ISSUE_TEMPLATE/bug.yml), its device field filled in */
export function issueUrl(device: DeviceFacts): string {
  const where = [
    PHONES[device.platform],
    device.installed ? 'Home Screen app' : 'browser tab',
    `release ${device.release ?? 'not loaded'}`,
    device.userAgent
  ].join(', ');
  return `${REPOSITORY_URL}/issues/new?${new URLSearchParams({ template: 'bug.yml', where })}`;
}

/** The issue link for this phone */
export function reportIssueUrl(): string {
  return issueUrl({
    platform: platform(),
    installed: standalone(),
    release: releaseName(),
    userAgent: navigator.userAgent
  });
}

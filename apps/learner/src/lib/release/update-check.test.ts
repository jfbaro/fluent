import { describe, expect, it } from 'vitest';
import type { SwStatus, UpdateWait } from './sw-protocol.ts';
import { updateCheckAnswer } from './update-check.ts';

const status = (updateReady: boolean, updateWaitsFor?: UpdateWait | null): SwStatus => ({
  protocol: 1,
  activeGeneration: 3,
  updateReady,
  updateWaitsFor,
  offlineReady: true,
  verifiedBytes: 0,
  totalBytes: 0,
  bulk: 'idle'
});

describe('Check for updates', () => {
  it('says up to date only when no newer release was found', () => {
    expect(updateCheckAnswer(status(false, null))).toBe('upToDate');
    // A worker from before decision 0106 does not say what a release waits for
    expect(updateCheckAnswer(status(false))).toBe('upToDate');
  });

  it('says why a newer release has not arrived, instead of up to date (R109)', () => {
    expect(updateCheckAnswer(status(false, 'sign-in'))).toBe('updateNeedsSignIn');
    expect(updateCheckAnswer(status(false, 'space'))).toBe('updateNeedsSpace');
    expect(updateCheckAnswer(status(false, 'download'))).toBe('updateDownloading');
  });

  it('says a ready release applies at the next launch, and that no answer came', () => {
    expect(updateCheckAnswer(status(true, null))).toBe('updateReady');
    expect(updateCheckAnswer(null)).toBe('updateCheckFailed');
  });
});

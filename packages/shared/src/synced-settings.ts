/**
 * The settings that follow the learner to every phone (decisions 0114 and 0550). A module of its own, so the learner's
 * first screen reads this list without loading the format and its checks (progress-sync.ts), which only the Worker
 * and the sync code loaded after the first card use.
 */
import type { TopicChoice } from './catalog.ts';

/**
 * The study settings that shape every phone's plan and schedule, and whether Hide card asks first. The rest stay on
 * each phone.
 */
export interface SyncedSettings {
  newPerDay: number;
  topics: TopicChoice[];
  retention: number;
  maxInterval: number;
  confirmHide: boolean;
}
export type SyncedSetting = keyof SyncedSettings;
export const SYNCED_SETTINGS: readonly SyncedSetting[] = [
  'newPerDay',
  'topics',
  'retention',
  'maxInterval',
  'confirmHide'
];

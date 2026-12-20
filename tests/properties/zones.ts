/**
 * Time zones for the properties of the learner's own calendar (decision 0015: only the learner app uses local time).
 * Each case runs in one zone. They include half and quarter hour offsets, a 30 minute summer time (Lord Howe), the
 * southern summer, and São Paulo, whose summer time began at midnight until 2019, so that day had no 00:00.
 */
import * as fc from 'fast-check';

export const ZONES = [
  'UTC',
  'America/Sao_Paulo',
  'America/New_York',
  'America/Santiago',
  'America/St_Johns',
  'Europe/London',
  'Asia/Kolkata',
  'Asia/Tehran',
  'Australia/Lord_Howe',
  'Pacific/Chatham',
  'Pacific/Kiritimati',
  'Pacific/Pago_Pago'
] as const;

export const zone = fc.constantFrom(...ZONES);

/** Runs `work` with the process in `name`, then puts the zone back. Node reads TZ again whenever it changes. */
export async function inZone<T>(name: string, work: () => T | Promise<T>): Promise<T> {
  const was = process.env.TZ;
  process.env.TZ = name;
  try {
    return await work();
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
}

/** A day from 2017 to 2034 and a minute from `fromHour` to `toHour` o'clock: `localTime` places it in the case's zone */
export const localMoment = (fromHour: number, toHour: number) =>
  fc.record({
    day: fc.integer({ min: 0, max: 18 * 366 }),
    minute: fc.integer({ min: fromHour * 60, max: toHour * 60 - 1 })
  });

/** The time of a `localMoment` in the zone the code runs in now */
export const localTime = ({ day, minute }: { day: number; minute: number }) =>
  new Date(2017, 0, 1 + day, 0, minute).getTime();

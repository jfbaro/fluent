import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { UserDb, type CardState } from './db.ts';

it('loads the study state and saved plan in one readonly transaction', async () => {
  const db = await UserDb.open('study-snapshot');
  try {
    const card: CardState = { id: 'a', memory: null, hidden: true, updatedAt: 1 };
    const plan = { day: '2026-12-13', ids: ['a'] };
    await db.put('cards', card);
    await db.setMeta('plan', plan);
    const transaction = vi.spyOn(db, 'tx');
    try {
      expect(await db.studySnapshot<typeof plan>()).toEqual({ states: [card], plan });
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(transaction).toHaveBeenCalledWith(['cards', 'meta']);
    } finally {
      transaction.mockRestore();
    }
  } finally {
    db.close();
  }
});

it('returns an empty snapshot for a new account', async () => {
  const db = await UserDb.open('study-snapshot-empty');
  try {
    expect(await db.studySnapshot()).toEqual({ states: [], plan: undefined });
  } finally {
    db.close();
  }
});

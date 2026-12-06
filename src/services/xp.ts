import { subDays } from 'date-fns';
import { db } from '@/db/db';
import { repos } from '@/db/repo';
import { XP_ACTIONS, type XPAction } from '@/db/schema';
import { SETTINGS_ID } from '@/db/seed';
import { dayKey } from '@/lib/utils';
import { useUI } from '@/stores/ui';

/** Cumulative XP needed to reach `level` (level 1 = 0 XP). */
export const xpForLevel = (level: number) => Math.round(100 * Math.pow(Math.max(0, level - 1), 1.5));

export function levelFromXP(total: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= total) level++;
  const floor = xpForLevel(level);
  const ceil = xpForLevel(level + 1);
  return { level, total, intoLevel: total - floor, levelSize: ceil - floor, progress: (total - floor) / (ceil - floor), toNext: ceil - total };
}

export async function xpValue(action: XPAction) {
  const s = await db.settings.get(SETTINGS_ID);
  return s?.xpValues?.[action] ?? XP_ACTIONS[action].default;
}

async function totalXP() {
  let sum = 0;
  await db.xp.each((e) => {
    if (!e.deletedAt) sum += e.amount;
  });
  return sum;
}

/**
 * Award XP once per (action, refId). Idempotent: completing, un-completing
 * and re-completing the same item never farms XP.
 */
export async function award(action: XPAction, refId: string, label: string, amountOverride?: number) {
  const existing = await db.xp.where('[source+refId]').equals([action, refId]).first();
  if (existing) return null;
  const before = levelFromXP(await totalXP()).level;
  const amount = amountOverride ?? (await xpValue(action));
  const now = Date.now();
  const ev = await repos.xp.create({ source: action, refId, amount, label, at: now, day: dayKey() });
  const after = levelFromXP(await totalXP()).level;
  if (after > before) useUI.getState().fireLevelUp(after);
  return ev;
}

export async function revoke(action: XPAction, refId: string) {
  await db.xp.where('[source+refId]').equals([action, refId]).delete();
}

/** Consecutive active days ending today (or yesterday, so the streak survives until midnight). */
export function computeStreak(days: Set<string>, today = new Date()) {
  let cursor = today;
  if (!days.has(dayKey(cursor))) cursor = subDays(cursor, 1);
  let n = 0;
  while (days.has(dayKey(cursor))) {
    n++;
    cursor = subDays(cursor, 1);
  }
  return n;
}

export function longestStreak(days: Set<string>) {
  const sorted = [...days].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    if (prev && dayKey(subDays(new Date(d + 'T12:00:00'), 1)) === prev) run++;
    else run = 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

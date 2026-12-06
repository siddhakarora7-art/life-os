import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { SETTINGS_ID } from '@/db/seed';
import { repos } from '@/db/repo';
import { SettingsSchema, type Settings } from '@/db/schema';
import { computeStreak, levelFromXP } from '@/services/xp';
import { dayKey } from '@/lib/utils';
import { occursOn } from '@/services/actions';
import { getDay } from 'date-fns';

/** Settings, always normalised through the schema so fields added in later versions get their defaults. */
export function useSettings() {
  return useLiveQuery(async () => {
    const s = await db.settings.get(SETTINGS_ID);
    if (!s) return undefined;
    const r = SettingsSchema.safeParse(s);
    return r.success ? r.data : s;
  }, []);
}

export const saveSettings = (patch: Partial<Settings>) => repos.settings.update(SETTINGS_ID, patch);

/** Ticking clock. `interval` in ms. */
export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}

/** Current day key that rolls over at midnight. */
export function useToday() {
  const now = useNow(30_000);
  return dayKey(now);
}

/** Apply theme / accent / motion settings to <html>. */
export function useApplyTheme(s?: Settings) {
  useEffect(() => {
    if (!s) return;
    const r = document.documentElement;
    r.dataset.theme = s.theme;
    r.dataset.reduceMotion = String(s.reduceMotion);
    r.style.setProperty('--accent', s.accent);
    r.style.setProperty('--accent-2', s.accent2);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.theme === 'light' ? '#f6f7f9' : '#07080b');
  }, [s]);
}

export function useHotkey(combo: string, handler: (e: KeyboardEvent) => void, deps: unknown[] = []) {
  useEffect(() => {
    const parts = combo.toLowerCase().split('+');
    const key = parts.pop()!;
    const mod = parts.includes('mod');
    const shift = parts.includes('shift');
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (!mod && typing) return;
      if (mod !== (e.metaKey || e.ctrlKey)) return;
      if (shift !== e.shiftKey) return;
      if (e.key.toLowerCase() !== key) return;
      e.preventDefault();
      handler(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combo, ...deps]);
}

/** XP totals, level and streak — derived from the XP ledger (no stored counters to drift). */
export function useProgression() {
  const xp = useLiveQuery(() => db.xp.toArray(), []);
  return useMemo(() => {
    if (!xp) return undefined;
    const live = xp.filter((e) => !e.deletedAt);
    const total = live.reduce((s, e) => s + e.amount, 0);
    const days = new Set(live.map((e) => e.day));
    const today = dayKey();
    const todayXP = live.filter((e) => e.day === today).reduce((s, e) => s + e.amount, 0);
    return { ...levelFromXP(total), streak: computeStreak(days), activeDays: days, todayXP, events: live };
  }, [xp]);
}

/** Everything that makes up "today": tasks, habits, priorities → completion %. */
export function useTodayStats(date: string) {
  return useLiveQuery(async () => {
    const [tasks, habits, logs, plan] = await Promise.all([
      db.tasks.filter((t) => !t.deletedAt && t.status !== 'cancelled' && (t.plannedFor === date || t.dueDate === date)).toArray(),
      db.habits.filter((h) => !h.deletedAt && !h.archived).toArray(),
      db.habitLogs.where('date').equals(date).toArray(),
      db.dayPlans.get(date),
    ]);
    const dow = getDay(new Date(date + 'T12:00:00'));
    const todaysHabits = habits.filter((h) => h.days.includes(dow));
    const doneHabitIds = new Set(logs.map((l) => l.habitId));
    const priorities = plan?.priorities ?? [];
    const total = tasks.length + todaysHabits.length + priorities.length;
    const done = tasks.filter((t) => t.status === 'done').length + todaysHabits.filter((h) => doneHabitIds.has(h.id)).length + priorities.filter((p) => p.done).length;
    return { tasks, habits: todaysHabits, doneHabitIds, plan, total, done, pct: total ? Math.round((done / total) * 100) : 0 };
  }, [date]);
}

/** Events (including recurring ones) occurring on each day of a range. */
export function useEventsInRange(from: string, to: string) {
  return useLiveQuery(async () => {
    const all = await db.events.filter((e) => !e.deletedAt).toArray();
    return all.filter((e) => (e.recurrence === 'none' ? e.date >= from && e.date <= to : e.date <= to));
  }, [from, to]);
}
export const eventOccursOn = (e: { date: string; recurrence: Parameters<typeof occursOn>[1] }, day: string) => occursOn(e.date, e.recurrence, day);

import { getDay, startOfMonth, startOfWeek, subDays } from 'date-fns';
import { db } from '@/db/db';
import { alive } from '@/db/repo';
import { SETTINGS_ID } from '@/db/seed';
import { dayKey } from '@/lib/utils';

export interface QuestProgress {
  id: string; // stable per period, e.g. daily:tasks3:2026-12-06
  title: string;
  hint: string;
  current: number;
  target: number;
  done: boolean;
  reward: number;
  period: 'daily' | 'weekly';
}
export interface Stat { key: string; label: string; value: number; formula: string }

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/**
 * Quests are generated from the modules you actually use — no "log a workout" quest if you've never
 * set up fitness. Progress is always computed from stored data, so quests can't be faked or farmed.
 */
export async function computeQuests(now = new Date()) {
  const today = dayKey(now);
  const weekStart = dayKey(startOfWeek(now, { weekStartsOn: 1 }));
  const [settings, tasks, habits, logs, journal, workouts, routines, study, practice, courses, plans, lifestyle] = await Promise.all([
    db.settings.get(SETTINGS_ID), db.tasks.toArray(), db.habits.toArray(), db.habitLogs.toArray(), db.journal.toArray(), db.workouts.toArray(), db.routines.toArray(),
    db.studySessions.toArray(), db.practice.toArray(), db.courses.toArray(), db.dayPlans.toArray(), db.lifestyle.toArray(),
  ]);
  const qx = settings?.questXP ?? { daily: 25, weekly: 100 };
  const doneOn = (d: (x: string) => boolean) => alive(tasks).filter((t) => t.status === 'done' && t.completedAt && d(dayKey(new Date(t.completedAt)))).length;
  const activeHabits = alive(habits).filter((h) => !h.archived);
  const todaysHabits = activeHabits.filter((h) => h.days.includes(getDay(now)));
  const habitDone = new Set(logs.filter((l) => l.date === today).map((l) => l.habitId));
  const usesFitness = alive(routines).length > 0 || alive(workouts).some((w) => w.date >= dayKey(subDays(now, 21)));
  const usesStudy = alive(courses).length > 0 || alive(study).length > 0;
  const studyMin = (from: string) => alive(study).filter((s) => s.date >= from).reduce((a, s) => a + s.minutes, 0) + alive(practice).filter((p) => p.date >= from).reduce((a, p) => a + p.minutes, 0);
  const plan = plans.find((p) => p.id === today);

  const daily: Omit<QuestProgress, 'id' | 'reward' | 'period' | 'done'>[] = [
    { title: 'Ship three things', hint: 'Complete 3 tasks today', current: doneOn((d) => d === today), target: 3 },
  ];
  if (plan?.priorities.length) daily.push({ title: 'First things first', hint: "Finish today's top priority", current: plan.priorities[0].done ? 1 : 0, target: 1 });
  if (todaysHabits.length) daily.push({ title: 'Keep the chain', hint: "Complete all of today's habits", current: todaysHabits.filter((h) => habitDone.has(h.id)).length, target: todaysHabits.length });
  daily.push({ title: 'Reflect', hint: 'Write a journal entry today', current: alive(journal).some((j) => j.date === today) ? 1 : 0, target: 1 });
  if (usesFitness) daily.push({ title: 'Train', hint: 'Log a workout today', current: alive(workouts).some((w) => w.completed && w.date === today) ? 1 : 0, target: 1 });
  if (usesStudy) daily.push({ title: 'Deep work', hint: 'Study or practise for 45 minutes', current: Math.min(45, studyMin(today)), target: 45 });
  daily.push({ title: 'Close the day', hint: 'Complete the nightly review', current: plan?.reviewedAt ? 1 : 0, target: 1 });

  const weekly: Omit<QuestProgress, 'id' | 'reward' | 'period' | 'done'>[] = [
    { title: 'Momentum', hint: 'Complete 15 tasks this week', current: doneOn((d) => d >= weekStart), target: 15 },
    { title: 'Inner voice', hint: 'Journal on 3 days this week', current: new Set(alive(journal).filter((j) => j.date >= weekStart).map((j) => j.date)).size, target: 3 },
  ];
  if (usesFitness) weekly.push({ title: 'Iron week', hint: `Complete ${settings?.fitness?.weeklyWorkoutTarget ?? 4} workouts`, current: alive(workouts).filter((w) => w.completed && w.date >= weekStart).length, target: settings?.fitness?.weeklyWorkoutTarget || 4 });
  if (usesStudy) weekly.push({ title: 'Scholar', hint: 'Study or practise 5 hours', current: Math.round(studyMin(weekStart) / 6) / 10, target: 5 });
  weekly.push({ title: 'Self-aware', hint: 'Check in on your health 5 days', current: alive(lifestyle).filter((l) => l.id >= weekStart).length, target: 5 });
  if (activeHabits.length) weekly.push({ title: 'Rituals', hint: 'Log habits on 5 different days', current: new Set(logs.filter((l) => l.date >= weekStart).map((l) => l.date)).size, target: 5 });

  const mk = (list: typeof daily, period: 'daily' | 'weekly', key: string, reward: number): QuestProgress[] =>
    list.slice(0, period === 'daily' ? 5 : 4).map((q) => ({ ...q, id: `${period}:${q.title}:${key}`, period, reward, done: q.current >= q.target }));
  return { daily: mk(daily, 'daily', today, qx.daily), weekly: mk(weekly, 'weekly', weekStart, qx.weekly) };
}

/** Character attributes: 0–100, last 30 days, each with its formula shown in the UI. */
export async function computeStats(now = new Date()): Promise<Stat[]> {
  const since = dayKey(subDays(now, 29));
  const [settings, workouts, study, practice, habits, logs, journal, plans, tasks, entries, notes, lifestyle] = await Promise.all([
    db.settings.get(SETTINGS_ID), db.workouts.toArray(), db.studySessions.toArray(), db.practice.toArray(), db.habits.toArray(), db.habitLogs.toArray(), db.journal.toArray(),
    db.dayPlans.toArray(), db.tasks.toArray(), db.projectEntries.toArray(), db.notes.toArray(), db.lifestyle.toArray(),
  ]);
  const target = (settings?.fitness?.weeklyWorkoutTarget || 4) * 30 / 7;
  const wk = alive(workouts).filter((w) => w.completed && w.date >= since).length;
  const mins = alive(study).filter((s) => s.date >= since).reduce((a, s) => a + s.minutes, 0) + alive(practice).filter((p) => p.date >= since).reduce((a, p) => a + p.minutes, 0);
  let scheduled = 0;
  const hs = alive(habits).filter((h) => !h.archived);
  for (let i = 0; i < 30; i++) { const d = subDays(now, i); if (dayKey(d) >= since) scheduled += hs.filter((h) => h.days.includes(getDay(d)) && dayKey(new Date(h.createdAt)) <= dayKey(d)).length; }
  const hDone = logs.filter((l) => l.date >= since).length;
  const reviews = plans.filter((p) => p.reviewedAt && p.id >= since).length;
  const jDays = new Set(alive(journal).filter((j) => j.date >= since).map((j) => j.date)).size;
  const projTasks = alive(tasks).filter((t) => t.projectId && t.status === 'done' && (t.completedAt ?? 0) >= subDays(now, 30).getTime()).length;
  const projEntries = alive(entries).filter((e) => e.date >= since).length;
  const notesTouched = alive(notes).filter((n) => n.updatedAt >= subDays(now, 30).getTime()).length;
  const checkins = alive(lifestyle).filter((l) => l.id >= since).length;
  return [
    { key: 'str', label: 'Strength', value: clamp((wk / target) * 100), formula: `${wk} workouts vs ${Math.round(target)} target (30 days)` },
    { key: 'int', label: 'Intellect', value: clamp((mins / (30 * 60)) * 100), formula: `${Math.round(mins / 60)}h study + practice vs 30h` },
    { key: 'dis', label: 'Discipline', value: clamp((scheduled ? (hDone / scheduled) * 70 : 0) + (reviews / 30) * 30), formula: `${hDone}/${scheduled} habits · ${reviews} reviews` },
    { key: 'wis', label: 'Wisdom', value: clamp((jDays / 20) * 100), formula: `Journaled on ${jDays} of 20 target days` },
    { key: 'cra', label: 'Craft', value: clamp(((projTasks + projEntries) / 20) * 70 + (notesTouched / 10) * 30), formula: `${projTasks} project tasks · ${projEntries} logs · ${notesTouched} notes` },
    { key: 'vit', label: 'Vitality', value: clamp((checkins / 30) * 100), formula: `${checkins} health check-ins in 30 days` },
  ];
}

export const monthKeyOf = (d = new Date()) => dayKey(startOfMonth(d)).slice(0, 7);

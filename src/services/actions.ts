import { addDays, addMonths, addWeeks, addYears, getDay, parseISO } from 'date-fns';
import { db } from '@/db/db';
import { repos } from '@/db/repo';
import type { Goal, Task, DayPlan } from '@/db/schema';
import { dayKey, uid } from '@/lib/utils';
import { award, revoke } from './xp';
import { useUI } from '@/stores/ui';

/* ───────── Recurrence ───────── */
export function nextOccurrence(date: string, rule: Task['recurrence']): string | null {
  const d = parseISO(date);
  switch (rule) {
    case 'daily':
      return dayKey(addDays(d, 1));
    case 'weekdays': {
      let n = addDays(d, 1);
      while ([0, 6].includes(getDay(n))) n = addDays(n, 1);
      return dayKey(n);
    }
    case 'weekly':
      return dayKey(addWeeks(d, 1));
    case 'monthly':
      return dayKey(addMonths(d, 1));
    case 'yearly':
      return dayKey(addYears(d, 1));
    default:
      return null;
  }
}

/** Does a recurring item that starts on `start` occur on `day`? */
export function occursOn(start: string, rule: Task['recurrence'], day: string) {
  if (day < start) return false;
  if (rule === 'none') return day === start;
  const s = parseISO(start);
  const d = parseISO(day);
  switch (rule) {
    case 'daily':
      return true;
    case 'weekdays':
      return ![0, 6].includes(getDay(d));
    case 'weekly':
      return getDay(s) === getDay(d);
    case 'monthly':
      return s.getDate() === d.getDate();
    case 'yearly':
      return s.getDate() === d.getDate() && s.getMonth() === d.getMonth();
    default:
      return false;
  }
}

/* ───────── Tasks ───────── */
export async function setTaskDone(task: Task, done: boolean) {
  if (done) {
    const updated = await repos.tasks.update(task.id, { status: 'done', completedAt: Date.now() });
    const high = task.priority === 'high' || task.priority === 'urgent';
    await award(high ? 'taskHigh' : 'task', task.id, task.title);
    // spawn next occurrence for recurring tasks (once)
    const anchor = task.dueDate ?? task.plannedFor;
    if (task.recurrence !== 'none' && anchor) {
      const next = nextOccurrence(anchor, task.recurrence);
      if (next) {
        const dup = await db.tasks
          .filter((t) => !t.deletedAt && t.title === task.title && (t.dueDate ?? t.plannedFor) === next && t.status !== 'done')
          .first();
        if (!dup)
          await repos.tasks.create({
            ...stripBase(task),
            status: 'todo',
            completedAt: null,
            actualMin: null,
            subtasks: task.subtasks.map((s) => ({ ...s, done: false })),
            dueDate: task.dueDate ? next : null,
            plannedFor: task.plannedFor ? next : null,
          });
      }
    }
    if (task.goalId) await refreshGoalProgress(task.goalId);
    return updated;
  }
  const updated = await repos.tasks.update(task.id, { status: 'todo', completedAt: null });
  await revoke('task', task.id);
  await revoke('taskHigh', task.id);
  if (task.goalId) await refreshGoalProgress(task.goalId);
  return updated;
}

function stripBase<T extends { id: string; createdAt: number; updatedAt: number }>(r: T) {
  const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = r;
  return rest;
}

/** Move unfinished tasks planned for earlier days onto today. */
export async function carryForward(today = dayKey()) {
  const stale = await db.tasks
    .filter((t) => !t.deletedAt && !!t.plannedFor && t.plannedFor < today && !['done', 'cancelled'].includes(t.status))
    .toArray();
  for (const t of stale) await repos.tasks.update(t.id, { plannedFor: today, blockStart: null, deferrals: (t.deferrals ?? 0) + 1 });
  return stale.length;
}

/* ───────── Habits ───────── */
export async function toggleHabit(habitId: string, date: string, name: string) {
  const existing = await db.habitLogs.where('[habitId+date]').equals([habitId, date]).first();
  const ref = `${habitId}:${date}`;
  if (existing) {
    await db.habitLogs.delete(existing.id);
    await revoke('habit', ref);
    return false;
  }
  await repos.habitLogs.create({ habitId, date });
  await award('habit', ref, name);
  return true;
}

/* ───────── Day plans ───────── */
export async function getOrCreateDayPlan(date: string): Promise<DayPlan> {
  const cur = await db.dayPlans.get(date);
  if (cur) return cur;
  return repos.dayPlans.put({ id: date, createdAt: Date.now(), updatedAt: Date.now() });
}

export async function updateDayPlan(date: string, patch: Partial<DayPlan>) {
  await getOrCreateDayPlan(date);
  return repos.dayPlans.update(date, patch);
}

export async function addPriority(date: string, text: string) {
  const plan = await getOrCreateDayPlan(date);
  return updateDayPlan(date, { priorities: [...plan.priorities, { id: uid(), text, done: false }] });
}

export async function togglePriority(date: string, id: string) {
  const plan = await getOrCreateDayPlan(date);
  const p = plan.priorities.find((x) => x.id === id);
  if (!p) return;
  const done = !p.done;
  await updateDayPlan(date, { priorities: plan.priorities.map((x) => (x.id === id ? { ...x, done } : x)) });
  if (done) await award('priority', `${date}:${id}`, p.text);
  else await revoke('priority', `${date}:${id}`);
}

export async function saveReview(date: string, review: NonNullable<DayPlan['review']>) {
  await updateDayPlan(date, { review, reviewedAt: Date.now() });
  await award('review', date, `Daily review ${date}`);
}

/* ───────── Goals ───────── */
export async function computeGoalProgress(goal: Goal): Promise<number> {
  if (goal.status === 'completed') return 100;
  if (goal.progressMode === 'manual') return goal.progress;
  if (goal.progressMode === 'milestones') {
    if (!goal.milestones.length) return goal.progress;
    return Math.round((goal.milestones.filter((m) => m.done).length / goal.milestones.length) * 100);
  }
  const tasks = await db.tasks.where('goalId').equals(goal.id).filter((t) => !t.deletedAt && t.status !== 'cancelled').toArray();
  if (!tasks.length) return 0;
  return Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100);
}

export async function refreshGoalProgress(goalId: string) {
  const g = await db.goals.get(goalId);
  if (!g) return;
  const progress = await computeGoalProgress(g);
  if (progress !== g.progress) await repos.goals.update(goalId, { progress });
}

export async function toggleMilestone(goal: Goal, milestoneId: string) {
  const milestones = goal.milestones.map((m) => (m.id === milestoneId ? { ...m, done: !m.done, doneAt: !m.done ? Date.now() : null } : m));
  const m = milestones.find((x) => x.id === milestoneId)!;
  const updated = await repos.goals.update(goal.id, { milestones });
  if (m.done) await award('milestone', `${goal.id}:${m.id}`, m.title);
  else await revoke('milestone', `${goal.id}:${m.id}`);
  await refreshGoalProgress(goal.id);
  return updated;
}

/** Completing a goal awards XP, celebrates, and writes it into the Life Timeline (Past). */
export async function setGoalCompleted(goal: Goal, completed: boolean) {
  const action = goal.horizon === 'week' ? 'weeklyGoal' : 'goal';
  if (completed) {
    await repos.goals.update(goal.id, { status: 'completed', completedAt: Date.now(), progress: 100 });
    await award(action, goal.id, goal.title);
    const src = `goal:${goal.id}`;
    const exists = await db.timeline.where('source').equals(src).first();
    if (!exists && goal.horizon !== 'week')
      await repos.timeline.create({
        title: `Achieved: ${goal.title}`,
        date: dayKey(),
        category: 'Achievement',
        description: goal.description,
        goalId: goal.id,
        source: src,
      });
    useUI.getState().fireConfetti();
  } else {
    await repos.goals.update(goal.id, { status: 'active', completedAt: null });
    await revoke(action, goal.id);
    const src = `goal:${goal.id}`;
    await db.timeline.where('source').equals(src).delete();
    await refreshGoalProgress(goal.id);
  }
}

/* ───────── Projects → Timeline ───────── */
/** Marking a project "launched" records a Business launch in the Life Timeline (once). Reverting to a pre-launch stage removes that auto-entry. */
export async function syncProjectLaunch(projectId: string) {
  const p = await db.projects.get(projectId);
  if (!p) return;
  const src = `project:${projectId}:launch`;
  const existing = await db.timeline.where('source').equals(src).first();
  if (p.status === 'launched' && !existing) {
    await repos.timeline.create({ title: `Launched ${p.name}`, date: p.launchDate && p.launchDate <= dayKey() ? p.launchDate : dayKey(), category: 'Business launch', description: p.tagline, projectId, source: src });
    await award('goal', `launch:${projectId}`, `Launched ${p.name}`);
    useUI.getState().fireConfetti();
  } else if (existing && ['idea', 'research', 'planning', 'building', 'testing'].includes(p.status)) {
    await db.timeline.delete(existing.id);
    await revoke('goal', `launch:${projectId}`);
  }
}

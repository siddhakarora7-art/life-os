import { addDays, addMonths, addQuarters, addWeeks, addYears, differenceInCalendarDays, eachDayOfInterval, endOfMonth, endOfQuarter, endOfWeek, endOfYear, format, getDay, getHours, parseISO, startOfMonth, startOfQuarter, startOfWeek, startOfYear } from 'date-fns';
import { db } from '@/db/db';
import { alive } from '@/db/repo';
import { dayKey } from '@/lib/utils';
import { budgetStatus, monthKey, monthSummary } from './finance';

export type Period = 'day' | 'week' | 'month' | 'quarter' | 'year';
export function periodRange(p: Period, anchor: Date) {
  const s = p === 'day' ? anchor : p === 'week' ? startOfWeek(anchor, { weekStartsOn: 1 }) : p === 'month' ? startOfMonth(anchor) : p === 'quarter' ? startOfQuarter(anchor) : startOfYear(anchor);
  const e = p === 'day' ? anchor : p === 'week' ? endOfWeek(anchor, { weekStartsOn: 1 }) : p === 'month' ? endOfMonth(anchor) : p === 'quarter' ? endOfQuarter(anchor) : endOfYear(anchor);
  const label = p === 'day' ? format(s, 'EEEE d MMMM yyyy') : p === 'week' ? `Week of ${format(s, 'd MMM yyyy')}` : p === 'month' ? format(s, 'MMMM yyyy') : p === 'quarter' ? `Q${Math.floor(s.getMonth() / 3) + 1} ${s.getFullYear()}` : format(s, 'yyyy');
  return { from: dayKey(s), to: dayKey(e), start: s, end: e, label };
}
export const shiftPeriod = (p: Period, d: Date, n: number) => (p === 'day' ? addDays(d, n) : p === 'week' ? addWeeks(d, n) : p === 'month' ? addMonths(d, n) : p === 'quarter' ? addQuarters(d, n) : addYears(d, n));

export interface Observation { text: string; href: string; kind: 'postponed' | 'stale' | 'overrun' | 'habit' | 'attention' | 'goal' | 'money' | 'academic' | 'info' }

/** Everything below is counted from stored records. Observations state facts; they never claim causes. */
export async function buildReport(p: Period, anchor: Date) {
  const r = periodRange(p, anchor);
  const today = dayKey();
  const end = r.to > today ? today : r.to;
  const inR = (d?: string | null) => !!d && d >= r.from && d <= r.to;
  const inRms = (ms?: number | null) => !!ms && inR(dayKey(new Date(ms)));
  const [tasks, journal, habits, logs, goals, projects, xp, workouts, study, practice, skills, life, tx, budgets, assess, entries, notes, memories] = await Promise.all([
    db.tasks.toArray(), db.journal.toArray(), db.habits.toArray(), db.habitLogs.toArray(), db.goals.toArray(), db.projects.toArray(), db.xp.toArray(), db.workouts.toArray(), db.studySessions.toArray(),
    db.practice.toArray(), db.skills.toArray(), db.lifestyle.toArray(), db.transactions.toArray(), db.budgets.toArray(), db.assignments.toArray(), db.projectEntries.toArray(), db.notes.toArray(), db.memories.toArray(),
  ]).then((all) => all.map((rows) => alive(rows as { deletedAt?: number | null }[]))) as unknown as [
    import('@/db/schema').Task[], import('@/db/schema').JournalEntry[], import('@/db/schema').Habit[], import('@/db/schema').HabitLog[], import('@/db/schema').Goal[], import('@/db/schema').Project[], import('@/db/schema').XPEvent[],
    import('@/db/schema').Workout[], import('@/db/schema').StudySession[], import('@/db/schema').Practice[], import('@/db/schema').Skill[], import('@/db/schema').Lifestyle[], import('@/db/schema').Transaction[], import('@/db/schema').Budget[],
    import('@/db/schema').Assignment[], import('@/db/schema').ProjectEntry[], import('@/db/schema').Note[], import('@/db/schema').Memory[],
  ];

  const done = tasks.filter((t) => t.status === 'done' && inRms(t.completedAt));
  const due = tasks.filter((t) => inR(t.dueDate) && t.status !== 'cancelled');
  const wk = workouts.filter((w) => w.completed && inR(w.date));
  const studyMin = study.filter((s) => inR(s.date)).reduce((a, s) => a + s.minutes, 0);
  const practiceMin = practice.filter((s) => inR(s.date)).reduce((a, s) => a + s.minutes, 0);
  const sleep = life.filter((l) => inR(l.id) && l.sleepHours != null);
  const months = [...new Set(eachDayOfInterval({ start: r.start, end: r.end }).map((d) => monthKey(d)))];
  const money = months.reduce((acc, m) => { const s = monthSummary(tx.filter((t) => inR(t.date)), m); return { income: acc.income + s.income, expenses: acc.expenses + s.expenses }; }, { income: 0, expenses: 0 });

  // Time allocation (minutes): task actual (or estimate) by category + study + practice by skill category + workouts
  const alloc: Record<string, number> = {};
  const add = (k: string, m: number) => { if (m > 0) alloc[k] = (alloc[k] ?? 0) + m; };
  for (const t of done) add(t.category || (t.projectId ? projects.find((p) => p.id === t.projectId)?.name ?? 'Projects' : 'Tasks (uncategorised)'), t.actualMin ?? t.estimateMin ?? 0);
  add('Study', studyMin);
  const skillCat = Object.fromEntries(skills.map((s) => [s.id, s.category]));
  for (const pr of practice.filter((x) => inR(x.date))) add(`Practice · ${skillCat[pr.skillId] ?? 'Skills'}`, pr.minutes);
  add('Training', wk.reduce((a, w) => a + (w.durationMin ?? 0), 0));
  const allocation = Object.entries(alloc).sort((a, b) => b[1] - a[1]).map(([name, minutes]) => ({ name, minutes }));

  // Productivity heatmap: weekday × hour from task completions + XP events
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const t of done) { const d = new Date(t.completedAt!); heat[(getDay(d) + 6) % 7][getHours(d)]++; }
  for (const e of xp.filter((x) => inR(x.day) && x.source !== 'task' && x.source !== 'taskHigh' && x.source !== 'quest')) { const d = new Date(e.at); heat[(getDay(d) + 6) % 7][getHours(d)]++; }

  // Series per day (or per month for quarter/year)
  const byMonth = p === 'quarter' || p === 'year';
  const series: Record<string, { label: string; tasks: number; xp: number; minutes: number }> = {};
  for (const d of eachDayOfInterval({ start: r.start, end: r.end })) { const k = byMonth ? monthKey(d) : dayKey(d); series[k] ??= { label: byMonth ? format(d, 'MMM') : format(d, p === 'month' ? 'd' : 'EEE d'), tasks: 0, xp: 0, minutes: 0 }; }
  const key = (d: string) => (byMonth ? d.slice(0, 7) : d);
  for (const t of done) { const k = key(dayKey(new Date(t.completedAt!))); if (series[k]) series[k].tasks++; }
  for (const e of xp.filter((x) => inR(x.day))) if (series[key(e.day)]) series[key(e.day)].xp += e.amount;
  for (const s of study.filter((x) => inR(x.date))) if (series[key(s.date)]) series[key(s.date)].minutes += s.minutes;

  // ── Observations ──
  const obs: Observation[] = [];
  const postponed = tasks.filter((t) => !['done', 'cancelled'].includes(t.status) && (t.deferrals ?? 0) >= 2).sort((a, b) => (b.deferrals ?? 0) - (a.deferrals ?? 0));
  for (const t of postponed.slice(0, 4)) obs.push({ kind: 'postponed', text: `"${t.title}" has been carried forward ${t.deferrals} times.`, href: `/tasks?open=${t.id}` });
  const overrun = done.filter((t) => t.estimateMin && t.actualMin && t.actualMin > t.estimateMin * 1.5);
  if (overrun.length) obs.push({ kind: 'overrun', text: `${overrun.length} completed task${overrun.length > 1 ? 's' : ''} took 50%+ longer than estimated (e.g. "${overrun[0].title}": ${overrun[0].estimateMin}m planned, ${overrun[0].actualMin}m actual).`, href: '/tasks' });
  for (const pj of projects.filter((x) => ['research', 'planning', 'building', 'testing'].includes(x.status))) {
    const last = Math.max(pj.updatedAt, ...tasks.filter((t) => t.projectId === pj.id).map((t) => t.updatedAt), ...entries.filter((e) => e.projectId === pj.id).map((e) => e.updatedAt));
    const d = differenceInCalendarDays(new Date(), new Date(last));
    if (d >= 14) obs.push({ kind: 'stale', text: `${pj.name} (${pj.status}) has no recorded activity for ${d} days.`, href: `/projects/${pj.id}` });
  }
  const days = eachDayOfInterval({ start: r.start, end: parseISO(end) }).map(dayKey);
  for (const h of habits.filter((x) => !x.archived)) {
    const sched = days.filter((d) => h.days.includes(getDay(parseISO(d))) && d >= dayKey(new Date(h.createdAt)));
    const n = logs.filter((l) => l.habitId === h.id && inR(l.date)).length;
    if (sched.length >= 5 && n / sched.length < 0.5) obs.push({ kind: 'habit', text: `"${h.name}" was done on ${n} of ${sched.length} scheduled days.`, href: '/my-day' });
  }
  for (const g of goals.filter((x) => x.status === 'active' && x.targetDate && x.targetDate < today)) obs.push({ kind: 'goal', text: `Goal "${g.title}" passed its target date at ${g.progress}%.`, href: `/goals?open=${g.id}` });
  // attention balance: active goal categories vs where completed work went
  const goalCats = [...new Set(goals.filter((g) => g.status === 'active').map((g) => g.category))];
  const touched = new Set<string>();
  for (const t of done) { const g = goals.find((x) => x.id === t.goalId); if (g) touched.add(g.category); }
  if (wk.length) touched.add('Fitness');
  if (studyMin) touched.add('Academic');
  if (practiceMin) touched.add('Learning');
  if (done.some((t) => t.projectId) || entries.some((e) => inR(e.date))) touched.add('Business');
  const neglected = goalCats.filter((c) => !touched.has(c));
  if (neglected.length && p !== 'day') obs.push({ kind: 'attention', text: `You have active ${neglected.join(', ')} goals, but no recorded activity linked to ${neglected.length > 1 ? 'those areas' : 'that area'} in this period.`, href: '/goals' });
  if (allocation.length >= 2 && allocation[0].minutes > 0.6 * allocation.reduce((a, x) => a + x.minutes, 0)) obs.push({ kind: 'attention', text: `${Math.round((allocation[0].minutes / allocation.reduce((a, x) => a + x.minutes, 0)) * 100)}% of tracked time went to ${allocation[0].name}.`, href: '/analytics' });
  for (const m of months) for (const b of budgetStatus(budgets, tx, m).rows.filter((x) => x.remaining < 0)) obs.push({ kind: 'money', text: `${b.category} went over budget in ${format(parseISO(m + '-01'), 'MMMM')} by ${Math.round(-b.remaining).toLocaleString()}.`, href: '/finance' });
  const soon = assess.filter((a) => a.dueDate && a.dueDate >= today && differenceInCalendarDays(parseISO(a.dueDate), new Date()) <= 7 && a.status === 'not_started');
  for (const a of soon.slice(0, 3)) obs.push({ kind: 'academic', text: `"${a.title}" is due ${format(parseISO(a.dueDate!), 'EEE d MMM')} and is marked not started.`, href: '/academics' });

  return {
    range: r,
    kpis: {
      tasksDone: done.length,
      dueInPeriod: due.length,
      completionRate: due.length ? Math.round((due.filter((t) => t.status === 'done').length / due.length) * 100) : null,
      xp: xp.filter((e) => inR(e.day)).reduce((a, e) => a + e.amount, 0),
      activeDays: new Set(xp.filter((e) => inR(e.day)).map((e) => e.day)).size,
      journal: journal.filter((j) => inR(j.date)).length,
      workouts: wk.length,
      studyHours: Math.round((studyMin / 60) * 10) / 10,
      practiceHours: Math.round((practiceMin / 60) * 10) / 10,
      avgSleep: sleep.length ? Math.round((sleep.reduce((a, l) => a + l.sleepHours!, 0) / sleep.length) * 10) / 10 : null,
      income: money.income,
      expenses: money.expenses,
      goalsAchieved: goals.filter((g) => g.status === 'completed' && inRms(g.completedAt)).length,
      notes: notes.filter((n) => inRms(n.createdAt)).length,
      memories: memories.filter((m) => inR(m.date)).length,
    },
    allocation,
    heat,
    series: Object.values(series),
    observations: obs,
  };
}
export type Report = Awaited<ReturnType<typeof buildReport>>;

export function reportMarkdown(rep: Report, currency: string) {
  const k = rep.kpis;
  const h = (m: number) => `${Math.floor(m / 60)}h ${m % 60}m`;
  return [
    `# LIFE OS report: ${rep.range.label}`,
    `_${rep.range.from} → ${rep.range.to} · generated ${format(new Date(), 'd MMM yyyy HH:mm')} from locally stored data_`,
    '',
    '## Summary',
    `- Tasks completed: **${k.tasksDone}**${k.completionRate != null ? ` (due-date completion ${k.completionRate}%)` : ''}`,
    `- Goals achieved: **${k.goalsAchieved}**`,
    `- XP earned: **${k.xp}** across ${k.activeDays} active day(s)`,
    `- Study: **${k.studyHours}h** · Skill practice: **${k.practiceHours}h**`,
    `- Workouts: **${k.workouts}**`,
    `- Journal entries: **${k.journal}** · Notes created: ${k.notes} · Memories: ${k.memories}`,
    k.avgSleep != null ? `- Average recorded sleep: **${k.avgSleep}h**` : '- Sleep: not recorded',
    `- Income ${k.income.toLocaleString()} ${currency} · Expenses ${k.expenses.toLocaleString()} ${currency}`,
    '',
    '## Where time went',
    ...(rep.allocation.length ? rep.allocation.map((a) => `- ${a.name}: ${h(a.minutes)}`) : ['- No tracked time in this period.']),
    '',
    '## Observations',
    ...(rep.observations.length ? rep.observations.map((o) => `- ${o.text}`) : ['- Nothing stood out.']),
    '',
    '> Observations describe what was recorded. They are not explanations, and correlation is not causation.',
  ].join('\n');
}

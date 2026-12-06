import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek, subDays } from 'date-fns';
import { db } from '@/db/db';
import { alive } from '@/db/repo';
import { SETTINGS_ID } from '@/db/seed';
import { ageFrom, dayKey } from '@/lib/utils';
import { occursOn } from '@/services/actions';
import { monthKey, monthSummary } from '@/services/finance';
import { searchAll } from '@/services/search';

export interface Category { id: string; label: string; sensitive: boolean; description: string }
/** What ORACLE can see. Sensitive categories are never preselected and must be ticked per request. */
export const CATEGORIES: Category[] = [
  { id: 'profile', label: 'Profile & routine', sensitive: false, description: 'First name, age, city, college hours, night-owl preference' },
  { id: 'today', label: 'Today & tomorrow', sensitive: false, description: 'Priorities, planned/due tasks, events, habits for today and tomorrow' },
  { id: 'tasks', label: 'Open tasks', sensitive: false, description: 'Titles, due dates, priority, estimates (max 60)' },
  { id: 'goals', label: 'Goals', sensitive: false, description: 'Active goals with progress, target dates, milestones' },
  { id: 'projects', label: 'Projects', sensitive: false, description: 'Status, open tasks, recent logs and milestones' },
  { id: 'academics', label: 'Academics', sensitive: false, description: 'Modules, upcoming assessments, study hours' },
  { id: 'fitness', label: 'Fitness', sensitive: false, description: 'Recent workouts and weekly target' },
  { id: 'knowledge', label: 'Knowledge matches', sensitive: false, description: 'Notes whose text matches your question (titles + excerpts)' },
  { id: 'health', label: 'Health check-ins', sensitive: true, description: 'Sleep, mood, energy, stress averages (14 days)' },
  { id: 'journal', label: 'Journal', sensitive: true, description: 'Your last 5 journal entries (excerpts) — never private-flagged ones' },
  { id: 'relationships', label: 'Relationships', sensitive: true, description: 'Names, categories, upcoming birthdays — no notes or observations' },
  { id: 'finance', label: 'Finance', sensitive: true, description: 'This month’s income, expenses by category, budgets' },
];
export const DEFAULT_SHARE = CATEGORIES.filter((c) => !c.sensitive && c.id !== 'fitness').map((c) => c.id);

const line = (s: string) => s.replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);

/** Build the exact text that would leave the device for the chosen categories. Deterministic, readable, previewable. */
export async function buildContext(ids: string[], question = '', now = new Date()) {
  const today = dayKey(now);
  const tomorrow = dayKey(addDays(now, 1));
  const parts: string[] = [`Current local date/time: ${format(now, "EEEE d MMMM yyyy, HH:mm")}`];
  const s = await db.settings.get(SETTINGS_ID);
  const want = new Set(ids);
  if (want.has('profile') && s) {
    const age = ageFrom(s.dob, now);
    parts.push(`## Profile\n- Name: ${s.name.split(' ')[0]}${age ? `, age ${age.years}` : ''}${s.location ? `, ${s.location}` : ''}\n- Routine: college ${s.routine.collegeStart}–${s.routine.collegeEnd} on weekdays incl. commute; dinner ${s.routine.dinner}; most productive at ${s.routine.nightOwl ? 'night' : 'in the morning'}; protected time: ${s.routine.protectedTime.join(', ')}`);
  }
  if (want.has('today')) {
    const [tasks, events, habits, plans] = await Promise.all([db.tasks.toArray(), db.events.toArray(), db.habits.toArray(), db.dayPlans.bulkGet([today, tomorrow])]);
    for (const [d, label, plan] of [[today, 'Today', plans[0]], [tomorrow, 'Tomorrow', plans[1]]] as const) {
      const ts = alive(tasks).filter((t) => (t.plannedFor === d || t.dueDate === d) && t.status !== 'cancelled');
      const ev = alive(events).filter((e) => occursOn(e.date, e.recurrence, d));
      const out = [`## ${label} (${d})`];
      if (plan?.objective) out.push(`- Objective: ${plan.objective}`);
      if (plan?.priorities.length) out.push(`- Priorities: ${plan.priorities.map((p) => `${p.text}${p.done ? ' (done)' : ''}`).join('; ')}`);
      out.push(...ts.map((t) => `- Task: ${t.title}${t.status === 'done' ? ' (done)' : ''}${t.blockStart ? ` @${t.blockStart}` : ''}${t.estimateMin ? ` ~${t.estimateMin}m` : ''}${t.priority !== 'none' ? ` [${t.priority}]` : ''}`));
      out.push(...ev.map((e) => `- Event: ${e.title}${e.start ? ` ${e.start}${e.end ? `–${e.end}` : ''}` : ' (all day)'}`));
      if (d === today && alive(habits).length) out.push(`- Habits scheduled: ${alive(habits).filter((h) => h.days.includes(now.getDay())).map((h) => h.name).join(', ') || 'none'}`);
      if (out.length === 1) out.push('- Nothing recorded');
      parts.push(out.join('\n'));
    }
  }
  if (want.has('tasks')) {
    const open = alive(await db.tasks.toArray()).filter((t) => !['done', 'cancelled'].includes(t.status)).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).slice(0, 60);
    parts.push(`## Open tasks (${open.length})\n` + (open.map((t) => `- ${t.title}${t.dueDate ? ` · due ${t.dueDate}${t.dueDate < today ? ' (OVERDUE)' : ''}` : ''}${t.priority !== 'none' ? ` · ${t.priority}` : ''}${t.estimateMin ? ` · ~${t.estimateMin}m` : ''}${t.deferrals ? ` · postponed ${t.deferrals}x` : ''}`).join('\n') || '- none'));
  }
  if (want.has('goals')) {
    const g = alive(await db.goals.toArray()).filter((x) => x.status === 'active');
    parts.push(`## Active goals\n` + (g.map((x) => `- [${x.horizon}/${x.category}] ${x.title} · ${x.progress}%${x.targetDate ? ` · target ${x.targetDate}` : ''}${x.why ? ` · why: ${cut(line(x.why), 120)}` : ''}${x.milestones.length ? ` · milestones: ${x.milestones.map((m) => `${m.title}${m.done ? '✓' : ''}`).join(', ')}` : ''}`).join('\n') || '- none'));
  }
  if (want.has('projects')) {
    const [projects, tasks, entries] = await Promise.all([db.projects.toArray(), db.tasks.toArray(), db.projectEntries.toArray()]);
    parts.push(`## Projects\n` + alive(projects).map((p) => {
      const open = alive(tasks).filter((t) => t.projectId === p.id && !['done', 'cancelled'].includes(t.status)).length;
      const done = alive(tasks).filter((t) => t.projectId === p.id && t.status === 'done').length;
      const ms = alive(entries).filter((e) => e.projectId === p.id && e.kind === 'milestone' && !e.done).sort((a, b) => a.date.localeCompare(b.date))[0];
      const last = alive(entries).filter((e) => e.projectId === p.id && e.kind !== 'kpi').sort((a, b) => b.date.localeCompare(a.date))[0];
      return `- ${p.name}${p.primary ? ' (primary)' : ''} · ${p.status} · tasks ${done} done/${open} open${ms ? ` · next milestone: ${ms.title} (${ms.date})` : ''}${last ? ` · last log: ${last.kind} "${cut(last.title, 60)}" ${last.date}` : ''}`;
    }).join('\n'));
  }
  if (want.has('academics')) {
    const [courses, assess, study] = await Promise.all([db.courses.toArray(), db.assignments.toArray(), db.studySessions.toArray()]);
    const up = alive(assess).filter((a) => a.dueDate && a.dueDate >= today && !['submitted', 'graded'].includes(a.status)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
    const wk = alive(study).filter((x) => x.date >= dayKey(startOfWeek(now, { weekStartsOn: 1 }))).reduce((a, x) => a + x.minutes, 0);
    parts.push(`## Academics\n- Modules: ${alive(courses).map((c) => c.code || c.name).join(', ') || 'none recorded'}\n- Studied this week: ${Math.round(wk / 6) / 10}h\n` + (up.map((a) => `- Due ${a.dueDate}: ${a.title} (${a.kind}${a.weight ? `, ${a.weight}%` : ''}, ${a.status.replace('_', ' ')}${a.estimateH ? `, est ${a.estimateH}h` : ''})`).join('\n') || '- No upcoming assessments'));
  }
  if (want.has('fitness')) {
    const w = alive(await db.workouts.toArray()).filter((x) => x.completed && x.date >= dayKey(subDays(now, 14)));
    parts.push(`## Fitness (14 days)\n- Weekly target: ${s?.fitness?.weeklyWorkoutTarget ?? 4}\n` + (w.map((x) => `- ${x.date}: ${x.name}${x.durationMin ? ` ${x.durationMin}m` : ''}`).join('\n') || '- No workouts logged'));
  }
  if (want.has('knowledge') && question.trim()) {
    const hits = (await searchAll(question)).filter((h) => ['note'].includes(h.type) || h.href.startsWith('/knowledge')).slice(0, 5);
    const notes = alive(await db.notes.toArray());
    const q = question.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    const matched = notes.map((n) => ({ n, score: q.filter((w) => `${n.title} ${n.body}`.toLowerCase().includes(w)).length })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
    parts.push(`## Knowledge vault matches\n` + (matched.map(({ n }) => `- "${n.title}" (${n.kind}): ${cut(line(n.body), 400)}`).join('\n') || (hits.length ? hits.map((h) => `- ${h.title}`).join('\n') : '- No matching notes')));
  }
  if (want.has('health')) {
    const rows = alive(await db.lifestyle.toArray()).filter((l) => l.id >= dayKey(subDays(now, 13)));
    const avg = (k: 'sleepHours' | 'mood' | 'energy' | 'stress') => { const v = rows.map((r) => r[k]).filter((x): x is number => x != null); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : 'n/a'; };
    parts.push(`## Health (14 days, ${rows.length} check-ins)\n- Avg sleep ${avg('sleepHours')}h · mood ${avg('mood')}/5 · energy ${avg('energy')}/5 · stress ${avg('stress')}/5`);
  }
  if (want.has('journal')) {
    const j = alive(await db.journal.toArray()).filter((e) => !e.private).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    parts.push(`## Journal (latest ${j.length})\n` + (j.map((e) => `- ${e.date}${e.mood ? ` mood ${e.mood}/5` : ''}: ${cut(line(`${e.title} ${e.body}`), 500)}`).join('\n') || '- none'));
  }
  if (want.has('relationships')) {
    const p = alive(await db.people.toArray());
    const upcoming = p.filter((x) => x.birthday).map((x) => { const d = parseISO(x.birthday!); let n = new Date(now.getFullYear(), d.getMonth(), d.getDate()); if (dayKey(n) < today) n = new Date(now.getFullYear() + 1, d.getMonth(), d.getDate()); return { name: x.name, days: differenceInCalendarDays(n, now) }; }).filter((x) => x.days <= 30).sort((a, b) => a.days - b.days);
    parts.push(`## Relationships\n- Relationship status: ${s?.relationshipStatus ?? 'not set'}\n- People recorded: ${p.map((x) => `${x.name} (${x.category})`).join(', ') || 'none'}\n- Birthdays in 30 days: ${upcoming.map((x) => `${x.name} in ${x.days}d`).join(', ') || 'none'}`);
  }
  if (want.has('finance')) {
    const [tx, budgets] = await Promise.all([db.transactions.toArray(), db.budgets.toArray()]);
    const m = monthSummary(alive(tx), monthKey(now));
    const b = alive(budgets).filter((x) => x.month === monthKey(now));
    parts.push(`## Finance (${monthKey(now)}, currency ${s?.currency ?? 'INR'})\n- Income ${m.income} · Expenses ${m.expenses} · Net ${m.net}\n- By category: ${Object.entries(m.byCategory).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}\n- Budgets: ${b.map((x) => `${x.category} ${x.limit}`).join(', ') || 'none set'}`);
  }
  return parts.join('\n\n');
}

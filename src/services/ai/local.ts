import { addDays, differenceInCalendarDays, format, getDay, parseISO, subDays } from 'date-fns';
import { db } from '@/db/db';
import { alive, repo } from '@/db/repo';
import { SETTINGS_ID } from '@/db/seed';
import { dayKey } from '@/lib/utils';
import { occursOn } from '@/services/actions';
import { buildReport } from '@/services/reports';
import { searchAll } from '@/services/search';


export interface LocalAction { label: string; blocks: { taskId: string; title: string; date: string; time: string }[] }
export interface LocalAnswer { markdown: string; action?: LocalAction }
export const SKILLS = [
  { id: 'day', label: 'Summarize my day' },
  { id: 'tomorrow', label: 'Plan tomorrow' },
  { id: 'week', label: 'Summarize my week' },
  { id: 'overdue', label: "What's overdue?" },
  { id: 'projects', label: 'Project progress' },
  { id: 'study', label: 'Study plan' },
  { id: 'patterns', label: 'Find patterns' },
] as const;
export type SkillId = (typeof SKILLS)[number]['id'] | 'search';

const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const PR: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

/** Deterministic answers computed on-device from stored data. No network, no AI, nothing invented. */
export async function runLocal(skill: SkillId, query = '', now = new Date()): Promise<LocalAnswer> {
  const today = dayKey(now);
  if (skill === 'day') {
    const [tasks, plan, habits, logs, xp, journal, workouts] = await Promise.all([db.tasks.toArray(), db.dayPlans.get(today), db.habits.toArray(), db.habitLogs.where('date').equals(today).toArray(), db.xp.where('day').equals(today).toArray(), db.journal.where('date').equals(today).toArray(), db.workouts.where('date').equals(today).toArray()]);
    const ts = alive(tasks).filter((t) => (t.plannedFor === today || t.dueDate === today) && t.status !== 'cancelled');
    const done = ts.filter((t) => t.status === 'done');
    const hs = alive(habits).filter((h) => !h.archived && h.days.includes(getDay(now)));
    const hdone = new Set(logs.map((l) => l.habitId));
    const out = [`### ${format(now, 'EEEE d MMMM')}`];
    if (plan?.objective) out.push(`**Objective:** ${plan.objective}`);
    if (plan?.priorities.length) out.push(`**Priorities:** ${plan.priorities.map((p) => `${p.done ? '✅' : '⬜️'} ${p.text}`).join(' · ')}`);
    out.push(`**Tasks:** ${done.length} of ${ts.length} done${ts.length > done.length ? `. Still open: ${ts.filter((t) => t.status !== 'done').map((t) => t.title).join(', ')}` : ''}`);
    if (hs.length) out.push(`**Habits:** ${hs.filter((h) => hdone.has(h.id)).length}/${hs.length}${hs.some((h) => !hdone.has(h.id)) ? `. Remaining: ${hs.filter((h) => !hdone.has(h.id)).map((h) => h.name).join(', ')}` : ''}`);
    out.push(`**Logged:** ${alive(workouts).filter((w) => w.completed).length ? 'workout ✓ · ' : ''}${alive(journal).length ? 'journal ✓ · ' : ''}${xp.reduce((a, e) => a + e.amount, 0)} XP earned`);
    if (!plan?.reviewedAt && now.getHours() >= 19) out.push('\nYour nightly review is still open. It takes about 2 minutes in **My Day**.');
    return { markdown: out.join('\n\n') };
  }
  if (skill === 'tomorrow') {
    const d = addDays(now, 1);
    const k = dayKey(d);
    const s = await db.settings.get(SETTINGS_ID);
    const [tasks, events] = await Promise.all([db.tasks.toArray(), db.events.toArray()]);
    const busy: [number, number, string][] = [];
    const ev = alive(events).filter((e) => occursOn(e.date, e.recurrence, k));
    for (const e of ev) if (e.start) busy.push([toMin(e.start), e.end ? toMin(e.end) : toMin(e.start) + 60, e.title]);
    if (s && s.routine.collegeDays.includes(getDay(d))) busy.push([toMin(s.routine.collegeStart), toMin(s.routine.collegeEnd), 'College (incl. commute)']);
    const dm = s?.routine.dinner.match(/(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/);
    if (dm) busy.push([+dm[1] * 60 + +dm[2], +dm[3] * 60 + +dm[4], 'Dinner']);
    const fixed = alive(tasks).filter((t) => t.plannedFor === k && t.blockStart);
    for (const t of fixed) busy.push([toMin(t.blockStart!), toMin(t.blockStart!) + (t.estimateMin ?? 60), t.title]);
    const weekend = [0, 6].includes(getDay(d));
    const night = s?.routine.nightOwl ?? true;
    const windows: [number, number][] = weekend ? [[10 * 60, 13 * 60], [14 * 60, 19 * 60], [21 * 60, 24 * 60]] : night ? [[17 * 60 + 30, 20 * 60], [21 * 60, 24 * 60]] : [[6 * 60, 8 * 60], [17 * 60 + 30, 20 * 60], [21 * 60, 22 * 60 + 30]];
    const candidates = alive(tasks).filter((t) => !['done', 'cancelled'].includes(t.status) && !(t.plannedFor === k && t.blockStart))
      .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || PR[a.priority] - PR[b.priority]).slice(0, 12);
    const free = (a: number, b: number) => busy.every(([s1, e1]) => b <= s1 || a >= e1);
    const blocks: LocalAction['blocks'] = [];
    for (const t of candidates) {
      const len = Math.min(180, Math.max(25, t.estimateMin ?? 45));
      outer: for (const [ws, we] of windows) for (let m = ws; m + len <= we; m += 15) if (free(m, m + len + 10)) { busy.push([m, m + len + 10, t.title]); blocks.push({ taskId: t.id, title: t.title, date: k, time: fromMin(m) }); break outer; }
      if (blocks.length >= 5) break;
    }
    const out = [`### Suggested plan for ${format(d, 'EEEE d MMM')}`, '_A suggestion built from your tasks, calendar and routine. Nothing changes until you apply it._'];
    const fixedList = busy.filter((b) => !blocks.some((x) => x.title === b[2])).sort((a, b) => a[0] - b[0]);
    if (fixedList.length) out.push('**Already fixed:**\n' + fixedList.map(([a, b, t]) => `- ${fromMin(a)}–${fromMin(b)} · ${t}`).join('\n'));
    out.push(blocks.length ? '**Proposed time blocks:**\n' + blocks.map((b) => { const t = candidates.find((c) => c.id === b.taskId)!; return `- ${b.time} · ${b.title}${t.dueDate ? ` (due ${t.dueDate})` : ''}${t.priority !== 'none' ? ` · ${t.priority}` : ''} · ~${Math.min(180, Math.max(25, t.estimateMin ?? 45))}m`; }).join('\n') : 'No open tasks to schedule, so the evening is free. Protect it for recovery, friends or reading.');
    if (s?.routine.protectedTime.length) out.push(`Keep room for: ${s.routine.protectedTime.join(', ').toLowerCase()}.`);
    return { markdown: out.join('\n\n'), action: blocks.length ? { label: `Add ${blocks.length} time block${blocks.length > 1 ? 's' : ''} to tomorrow`, blocks } : undefined };
  }
  if (skill === 'week' || skill === 'patterns') {
    const rep = await buildReport(skill === 'week' ? 'week' : 'month', now);
    const k = rep.kpis;
    const out = [`### ${rep.range.label}`];
    if (skill === 'week') out.push(`- Tasks completed: **${k.tasksDone}**${k.completionRate != null ? ` (${k.completionRate}% of those due)` : ''}\n- XP: **${k.xp}** over ${k.activeDays} active day(s)\n- Workouts: ${k.workouts} · Study: ${k.studyHours}h · Practice: ${k.practiceHours}h\n- Journal entries: ${k.journal}${k.avgSleep != null ? ` · Avg sleep ${k.avgSleep}h` : ''}`);
    if (rep.allocation.length) out.push('**Time went to:** ' + rep.allocation.slice(0, 5).map((a) => `${a.name} ${Math.round(a.minutes / 6) / 10}h`).join(' · '));
    out.push(rep.observations.length ? '**Observations** _(facts from your records, not causes)_:\n' + rep.observations.slice(0, 8).map((o) => `- ${o.text}`).join('\n') : '_Nothing stands out yet._');
    return { markdown: out.join('\n\n') };
  }
  if (skill === 'overdue') {
    const [tasks, goals, assess] = await Promise.all([db.tasks.toArray(), db.goals.toArray(), db.assignments.toArray()]);
    const t = alive(tasks).filter((x) => x.dueDate && x.dueDate < today && !['done', 'cancelled'].includes(x.status));
    const g = alive(goals).filter((x) => x.status === 'active' && x.targetDate && x.targetDate < today);
    const stale = alive(goals).filter((x) => x.status === 'active' && Date.now() - x.updatedAt > 21 * 864e5 && !g.includes(x));
    const a = alive(assess).filter((x) => x.dueDate && x.dueDate < today && !['submitted', 'graded'].includes(x.status));
    if (!t.length && !g.length && !a.length && !stale.length) return { markdown: '### Nothing overdue 🎉\nNo past-due tasks, assessments or goals.' };
    const out = ['### Overdue & slipping'];
    if (a.length) out.push('**Assessments past due:**\n' + a.map((x) => `- ${x.title} (due ${x.dueDate})`).join('\n'));
    if (t.length) out.push('**Tasks past due:**\n' + t.sort((x, y) => x.dueDate!.localeCompare(y.dueDate!)).map((x) => `- ${x.title}: ${differenceInCalendarDays(now, parseISO(x.dueDate!))} day(s) late`).join('\n'));
    if (g.length) out.push('**Goals past their target date:**\n' + g.map((x) => `- ${x.title}: ${x.progress}% (target ${x.targetDate})`).join('\n'));
    if (stale.length) out.push('**Goals untouched for 3+ weeks:**\n' + stale.map((x) => `- ${x.title}`).join('\n'));
    return { markdown: out.join('\n\n') };
  }
  if (skill === 'projects') {
    const [projects, tasks, entries, tx] = await Promise.all([db.projects.toArray(), db.tasks.toArray(), db.projectEntries.toArray(), db.transactions.toArray()]);
    const out = ['### Project progress'];
    for (const p of alive(projects).filter((x) => !['archived'].includes(x.status))) {
      const pt = alive(tasks).filter((t) => t.projectId === p.id && t.status !== 'cancelled');
      const done = pt.filter((t) => t.status === 'done').length;
      const pe = alive(entries).filter((e) => e.projectId === p.id);
      const next = pe.filter((e) => e.kind === 'milestone' && !e.done).sort((a, b) => a.date.localeCompare(b.date))[0];
      const last = Math.max(p.updatedAt, ...pt.map((t) => t.updatedAt), ...pe.map((e) => e.updatedAt));
      const rev = alive(tx).filter((t) => t.projectId === p.id && t.type === 'income').reduce((a, t) => a + t.amount, 0);
      out.push(`**${p.name}** · ${p.status}${p.primary ? ' · primary' : ''}\n- Tasks: ${done}/${pt.length} done${next ? `\n- Next milestone: ${next.title} (${next.date})` : ''}\n- Last activity: ${differenceInCalendarDays(now, new Date(last))} day(s) ago${rev ? `\n- Recorded revenue: ${rev.toLocaleString()}` : ''}`);
    }
    return { markdown: out.join('\n\n') };
  }
  if (skill === 'study') {
    const [assess, study] = await Promise.all([db.assignments.toArray(), db.studySessions.toArray()]);
    const up = alive(assess).filter((a) => a.dueDate && a.dueDate >= today && !['submitted', 'graded'].includes(a.status)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
    if (!up.length) return { markdown: '### Study plan\nNo upcoming assessments are recorded. Add them in **Academics** and I can spread the work across the days you have.' };
    const out = ['### Study plan', '_Built from your assessments’ estimated hours. Where there is no estimate I assume 6h. Adjust freely._'];
    for (const a of up.slice(0, 6)) {
      const days = Math.max(1, differenceInCalendarDays(parseISO(a.dueDate!), now));
      const logged = alive(study).filter((s) => s.courseId && s.courseId === a.courseId && s.date >= dayKey(subDays(now, 21))).reduce((x, s) => x + s.minutes, 0) / 60;
      const est = a.estimateH ?? 6;
      const remaining = Math.max(0, est - (a.actualH ?? 0));
      out.push(`**${a.title}** (${a.kind === 'cla' ? 'CLA' : a.kind}${a.weight ? `, ${a.weight}%` : ''}): due ${format(parseISO(a.dueDate!), 'EEE d MMM')}, ${days} day(s) left\n- ~${remaining.toFixed(1)}h remaining → **${(remaining / days).toFixed(1)}h/day**${logged ? ` · ${logged.toFixed(1)}h studied on this module in the last 3 weeks` : ''}${a.status === 'not_started' ? '\n- Not started yet. A first 25-minute session today makes the rest easier.' : ''}`);
    }
    return { markdown: out.join('\n\n') };
  }
  // search
  const hits = await searchAll(query);
  if (!hits.length) return { markdown: `I couldn't find anything in your data matching **"${query}"**.\n\nWithout an AI provider configured, ORACLE answers from your records: try *Summarize my day*, *Plan tomorrow* or *What's overdue?*. You can connect Claude in **Provider settings**.` };
  return { markdown: `### Found in your data: "${query}"\n` + hits.slice(0, 12).map((h) => `- [${h.title}](${h.href}) · ${h.subtitle ?? h.type}`).join('\n') };
}

export function routeLocal(q: string): SkillId {
  const s = q.toLowerCase();
  if (/tomorrow|plan (my|the) (day|evening)/.test(s)) return 'tomorrow';
  if (/overdue|late|behind|slipping/.test(s)) return 'overdue';
  if (/week/.test(s)) return 'week';
  if (/today|my day/.test(s)) return 'day';
  if (/project|startup|venture|milestone|launch/.test(s)) return 'projects';
  if (/study|exam|assignment|cla\b|revision/.test(s)) return 'study';
  if (/pattern|trend|insight|neglect/.test(s)) return 'patterns';
  return 'search';
}

export async function applyTimeBlocks(action: LocalAction) {
  for (const b of action.blocks) await repo('tasks').update(b.taskId, { plannedFor: b.date, blockStart: b.time });
}


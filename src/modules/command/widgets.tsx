import { useEffect, useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';
import {
  CalendarDays, CalendarClock, SquareCheck, Rocket, Target, Repeat, NotebookPen, Bell, Trophy, ListTodo, ChartColumn, StickyNote, Inbox, Activity, Plus, Lock, Dumbbell, GraduationCap, Wallet, Moon, Images, ScrollText, Check, type LucideIcon,
} from 'lucide-react';
import { db } from '@/db/db';
import { alive, repos } from '@/db/repo';
import { HORIZON_LABEL } from '@/db/schema';
import { useProgression, useSettings, useTodayStats, useToday, eventOccursOn } from '@/hooks';
import { addPriority, setTaskDone, togglePriority, toggleHabit } from '@/services/actions';
import { Badge, Checkbox, EmptyState, Progress, Textarea, PRIORITY_COLOR } from '@/design/ui';
import { useUI } from '@/stores/ui';
import { cn, dayKey, formatMoney, minutesToLabel } from '@/lib/utils';
import { startOfWeek } from 'date-fns';
import { monthKey, monthSummary, budgetStatus } from '@/services/finance';
import { volume, weekStreak } from '@/services/fitness';
import { computeQuests } from '@/services/quests';

export interface WidgetDef {
  id: string;
  title: string;
  icon: LucideIcon;
  span: 1 | 2;
  Component: ComponentType;
  href?: string;
}

const Row = ({ children, className }: { children: React.ReactNode; className?: string }) => <div className={cn('flex items-center gap-2.5 rounded-md px-1.5 py-1.5 text-[13px] hover:bg-s2', className)}>{children}</div>;

function Schedule() {
  const today = useToday();
  const data = useLiveQuery(async () => {
    const events = alive(await db.events.toArray()).filter((e) => eventOccursOn(e, today));
    const blocks = alive(await db.tasks.where('plannedFor').equals(today).toArray()).filter((t) => t.blockStart);
    return [
      ...events.map((e) => ({ id: e.id, time: e.start ?? '', end: e.end ?? '', title: e.title, color: e.color, kind: e.kind, done: false })),
      ...blocks.map((t) => ({ id: t.id, time: t.blockStart!, end: '', title: t.title, color: 'var(--accent)', kind: 'task', done: t.status === 'done' })),
    ].sort((a, b) => (a.time || '00:00').localeCompare(b.time || '00:00'));
  }, [today]);
  const open = useUI((s) => s.openQuickAdd);
  if (!data) return null;
  if (!data.length) return <EmptyState icon={CalendarDays} title="Nothing scheduled today" body="Add an event or time-block a task in My Day." action={<button className="text-[12.5px] text-accent" onClick={() => open('event', { date: today })}>+ Add event</button>} />;
  return (
    <div className="relative space-y-0.5">
      {data.map((i) => (
        <Row key={i.id}>
          <span className="num w-11 shrink-0 text-[12px] text-subtle">{i.time || 'All day'}</span>
          <span className="h-4 w-[3px] shrink-0 rounded-full" style={{ background: i.color }} />
          <span className={cn('flex-1 truncate', i.done && 'text-subtle line-through')}>{i.title}</span>
          {i.kind !== 'event' && <Badge>{i.kind === 'task' ? 'block' : i.kind}</Badge>}
        </Row>
      ))}
    </div>
  );
}

function Deadlines() {
  const today = useToday();
  const items = useLiveQuery(async () => {
    const horizon = dayKey(addDays(new Date(), 21));
    const tasks = alive(await db.tasks.toArray()).filter((t) => t.dueDate && t.dueDate <= horizon && !['done', 'cancelled'].includes(t.status));
    const events = alive(await db.events.where('kind').equals('deadline').toArray()).filter((e) => e.date >= today && e.date <= horizon);
    const assess = alive(await db.assignments.toArray()).filter((a) => a.dueDate && a.dueDate <= horizon && !['submitted', 'graded'].includes(a.status));
    return [...tasks.map((t) => ({ id: t.id, title: t.title, date: t.dueDate!, href: `/tasks?open=${t.id}` })), ...events.map((e) => ({ id: e.id, title: e.title, date: e.date, href: `/calendar?date=${e.date}&open=${e.id}` })), ...assess.map((a) => ({ id: a.id, title: `${a.kind === 'cla' ? 'CLA' : a.kind[0].toUpperCase() + a.kind.slice(1)}: ${a.title}`, date: a.dueDate!, href: '/academics' }))].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  }, [today]);
  if (!items) return null;
  if (!items.length) return <EmptyState icon={CalendarClock} title="No deadlines in the next 3 weeks" />;
  return (
    <div className="space-y-0.5">
      {items.map((i) => {
        const d = differenceInCalendarDays(parseISO(i.date), new Date());
        return (
          <Link key={i.id} to={i.href}>
            <Row>
              <span className="flex-1 truncate">{i.title}</span>
              <Badge color={d < 0 ? 'var(--danger)' : d <= 2 ? 'var(--warning)' : undefined}>{d < 0 ? `${-d}d overdue` : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${d}d`}</Badge>
            </Row>
          </Link>
        );
      })}
    </div>
  );
}

function TodayTasks() {
  const today = useToday();
  const stats = useTodayStats(today);
  const open = useUI((s) => s.openQuickAdd);
  if (!stats) return null;
  const tasks = [...stats.tasks].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
  if (!tasks.length) return <EmptyState icon={SquareCheck} title="No tasks planned for today" body="Plan your day, or add one now." action={<button className="text-[12.5px] text-accent" onClick={() => open('task', { plannedFor: today })}>+ Add task</button>} />;
  return (
    <div className="space-y-0.5">
      {tasks.slice(0, 8).map((t) => (
        <Row key={t.id}>
          <Checkbox checked={t.status === 'done'} onChange={(v) => setTaskDone(t, v)} label={t.title} />
          <Link to={`/tasks?open=${t.id}`} className={cn('flex-1 truncate', t.status === 'done' && 'text-subtle line-through')}>{t.title}</Link>
          {t.priority !== 'none' && <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_COLOR[t.priority] }} title={t.priority} />}
        </Row>
      ))}
      {tasks.length > 8 && <Link to="/my-day" className="block px-1.5 pt-1 text-[12px] text-subtle hover:text-muted">+{tasks.length - 8} more in My Day</Link>}
    </div>
  );
}

function Projects() {
  const projects = useLiveQuery(async () => alive(await db.projects.toArray()).filter((p) => !['archived', 'completed'].includes(p.status)).sort((a, b) => Number(b.primary) - Number(a.primary)), []);
  const counts = useLiveQuery(async () => {
    const tasks = alive(await db.tasks.toArray()).filter((t) => t.projectId && !['done', 'cancelled'].includes(t.status));
    const m: Record<string, number> = {};
    for (const t of tasks) m[t.projectId!] = (m[t.projectId!] ?? 0) + 1;
    return m;
  }, []);
  if (!projects) return null;
  if (!projects.length) return <EmptyState icon={Rocket} title="No active projects" />;
  return (
    <div className="space-y-0.5">
      {projects.map((p) => (
        <Link to="/projects" key={p.id}>
          <Row>
            <span className="grid h-6 w-6 place-items-center rounded-md text-[11px] font-bold" style={{ background: `color-mix(in oklab, ${p.color} 18%, transparent)`, color: p.color }}>{p.name[0]}</span>
            <span className="flex-1 truncate">{p.name}{p.primary && <span className="ml-1.5 text-[11px] text-accent">★</span>}</span>
            <span className="text-[11.5px] text-subtle">{counts?.[p.id] ? `${counts[p.id]} open` : ''}</span>
            <Badge>{p.status}</Badge>
          </Row>
        </Link>
      ))}
    </div>
  );
}

function GoalsList({ horizon }: { horizon: 'week' | 'long' }) {
  const goals = useLiveQuery(async () => alive(await db.goals.toArray()).filter((g) => g.status === 'active' && (horizon === 'week' ? g.horizon === 'week' : g.horizon !== 'week')).sort((a, b) => (a.targetDate ?? '9').localeCompare(b.targetDate ?? '9')), [horizon]);
  const open = useUI((s) => s.openQuickAdd);
  if (!goals) return null;
  if (!goals.length) return <EmptyState icon={Target} title={horizon === 'week' ? 'No weekly objectives' : 'No active goals'} action={<button className="text-[12.5px] text-accent" onClick={() => open('goal', horizon === 'week' ? { horizon: 'week' } : undefined)}>+ Create goal</button>} />;
  return (
    <div className="space-y-3">
      {goals.slice(0, 6).map((g) => (
        <Link key={g.id} to={`/goals?open=${g.id}`} className="block">
          <div className="mb-1.5 flex items-center gap-2 text-[13px]">
            <span className="flex-1 truncate">{g.title}</span>
            {horizon === 'long' && <span className="text-[11px] text-subtle">{HORIZON_LABEL[g.horizon]}</span>}
            <span className="num text-[12px] text-muted">{g.progress}%</span>
          </div>
          <Progress value={g.progress} height={4} />
        </Link>
      ))}
    </div>
  );
}

function Habits() {
  const today = useToday();
  const stats = useTodayStats(today);
  const open = useUI((s) => s.openQuickAdd);
  if (!stats) return null;
  if (!stats.habits.length) return <EmptyState icon={Repeat} title="No habits for today" action={<button className="text-[12.5px] text-accent" onClick={() => open('habit')}>+ New habit</button>} />;
  const done = stats.habits.filter((h) => stats.doneHabitIds.has(h.id)).length;
  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <Progress value={(done / stats.habits.length) * 100} height={4} />
        <span className="num shrink-0 text-[12px] text-muted">{done}/{stats.habits.length}</span>
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {stats.habits.map((h) => {
          const on = stats.doneHabitIds.has(h.id);
          return (
            <button key={h.id} onClick={() => toggleHabit(h.id, today, h.name)} className={cn('flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[13px] transition-colors', on ? 'border-transparent' : 'border-line hover:border-line-strong')} style={on ? { background: `color-mix(in oklab, ${h.color} 16%, transparent)` } : undefined} aria-pressed={on}>
              <Checkbox checked={on} onChange={() => toggleHabit(h.id, today, h.name)} color={h.color} size={16} label={h.name} />
              <span className="truncate">{h.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Upcoming({ kind }: { kind: 'event' | 'reminder' }) {
  const today = useToday();
  const items = useLiveQuery(async () => {
    const out: { id: string; title: string; date: string; start?: string | null; color: string }[] = [];
    const evs = alive(await db.events.toArray()).filter((e) => (kind === 'reminder' ? e.kind === 'reminder' : e.kind !== 'reminder' && e.kind !== 'deadline'));
    for (let i = 0; i < 14 && out.length < 8; i++) {
      const d = dayKey(addDays(new Date(), i));
      for (const e of evs) if (eventOccursOn(e, d)) out.push({ id: e.id + d, title: e.title, date: d, start: e.start, color: e.color });
    }
    return out.slice(0, 7);
  }, [today, kind]);
  if (!items) return null;
  if (!items.length) return <EmptyState icon={kind === 'reminder' ? Bell : CalendarDays} title={kind === 'reminder' ? 'No reminders coming up' : 'No events in the next 2 weeks'} />;
  return (
    <div className="space-y-0.5">
      {items.map((i) => (
        <Link key={i.id} to={`/calendar?date=${i.date}`}>
          <Row>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: i.color }} />
            <span className="flex-1 truncate">{i.title}</span>
            <span className="num text-[11.5px] text-subtle">{i.date === today ? 'Today' : format(parseISO(i.date), 'EEE d MMM')}{i.start ? ` · ${i.start}` : ''}</span>
          </Row>
        </Link>
      ))}
    </div>
  );
}

function RecentJournal() {
  const s = useSettings();
  const unlocked = useUI((u) => u.journalUnlocked);
  const entries = useLiveQuery(async () => alive(await db.journal.orderBy('date').reverse().limit(12).toArray()).slice(0, 4), []);
  const open = useUI((u) => u.openQuickAdd);
  if (!entries) return null;
  const locked = !!s?.journalPinHash && !unlocked;
  if (!entries.length) return <EmptyState icon={NotebookPen} title="No journal entries yet" action={<button className="text-[12.5px] text-accent" onClick={() => open('journal')}>+ Write today's entry</button>} />;
  return (
    <div className="space-y-1">
      {entries.map((e) => (
        <Link key={e.id} to={`/journal?open=${e.id}`} className="block rounded-md px-1.5 py-1.5 hover:bg-s2">
          <div className="flex items-center gap-2 text-[11.5px] text-subtle">
            {format(parseISO(e.date), 'EEE, d MMM')} {locked && <Lock size={11} />}
          </div>
          <div className="truncate text-[13px] text-muted">{locked || e.private ? 'Locked entry' : e.title || e.body.slice(0, 90) || 'Untitled'}</div>
        </Link>
      ))}
    </div>
  );
}

function Achievements() {
  const prog = useProgression();
  const items = useLiveQuery(async () => alive(await db.timeline.where('category').equals('Achievement').toArray()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4), []);
  if (!items || !prog) return null;
  const recentXP = [...prog.events].sort((a, b) => b.at - a.at).slice(0, 4);
  if (!items.length && !recentXP.length) return <EmptyState icon={Trophy} title="Nothing yet, and that's fine" body="Complete tasks, habits and goals. Achievements show up here." />;
  return (
    <div className="space-y-0.5">
      {items.map((t) => (
        <Row key={t.id}>
          <Trophy size={14} className="text-warning" />
          <span className="flex-1 truncate">{t.title}</span>
          <span className="text-[11.5px] text-subtle">{format(parseISO(t.date), 'd MMM')}</span>
        </Row>
      ))}
      {recentXP.map((e) => (
        <Row key={e.id}>
          <span className="num w-10 text-[11.5px] font-semibold text-accent">+{e.amount}</span>
          <span className="flex-1 truncate text-muted">{e.label}</span>
        </Row>
      ))}
    </div>
  );
}

function Priorities() {
  const today = useToday();
  const stats = useTodayStats(today);
  const [draft, setDraft] = useState('');
  if (!stats) return null;
  const pr = stats.plan?.priorities ?? [];
  return (
    <div className="space-y-0.5">
      {pr.map((p, i) => (
        <Row key={p.id}>
          <span className="num w-4 text-[12px] font-semibold text-accent">{i + 1}</span>
          <Checkbox checked={p.done} onChange={() => togglePriority(today, p.id)} label={p.text} size={16} />
          <span className={cn('flex-1 truncate', p.done && 'text-subtle line-through')}>{p.text}</span>
        </Row>
      ))}
      {pr.length < 5 && (
        <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { addPriority(today, draft.trim()); setDraft(''); } }} className="flex items-center gap-2 px-1.5 pt-1">
          <Plus size={14} className="text-subtle" />
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={pr.length ? 'Add another priority' : "What matters most today?"} className="flex-1 bg-transparent py-1 text-[13px] outline-none placeholder:text-subtle" />
        </form>
      )}
    </div>
  );
}

function TimeAllocation() {
  const data = useLiveQuery(async () => {
    const since = subDays(new Date(), 7).getTime();
    const tasks = alive(await db.tasks.toArray()).filter((t) => t.status === 'done' && (t.completedAt ?? 0) >= since && (t.actualMin || t.estimateMin));
    const m: Record<string, number> = {};
    for (const t of tasks) m[t.category || 'Uncategorised'] = (m[t.category || 'Uncategorised'] ?? 0) + (t.actualMin ?? t.estimateMin ?? 0);
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, []);
  if (!data) return null;
  if (!data.length) return <EmptyState icon={ChartColumn} title="No tracked time this week" body="Add estimated or actual minutes to tasks to see where your time goes." />;
  const max = data[0][1];
  return (
    <div className="space-y-2.5">
      {data.slice(0, 6).map(([cat, min]) => (
        <div key={cat}>
          <div className="mb-1 flex justify-between text-[12.5px]"><span>{cat}</span><span className="num text-subtle">{minutesToLabel(min)}</span></div>
          <Progress value={(min / max) * 100} height={4} />
        </div>
      ))}
      <div className="text-[11px] text-subtle">Completed tasks, last 7 days (actual, or estimate if no actual)</div>
    </div>
  );
}

function QuickNotes() {
  const doc = useLiveQuery(() => db.visions.get('quick-notes'), []);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (text === null && doc !== undefined) setText(doc?.body ?? '');
  }, [doc, text]);
  useEffect(() => {
    if (text === null || text === (doc?.body ?? '')) return;
    const h = setTimeout(async () => {
      const now = Date.now();
      if (doc) await repos.visions.update('quick-notes', { body: text });
      else await repos.visions.put({ id: 'quick-notes', createdAt: now, updatedAt: now, body: text });
    }, 500);
    return () => clearTimeout(h);
  }, [text, doc]);
  return <Textarea value={text ?? ''} onChange={(e) => setText(e.target.value)} placeholder="Scratchpad. Saves automatically." className="min-h-[140px] border-transparent bg-s2/60 text-[13px]" aria-label="Quick notes" />;
}

function InboxWidget() {
  const items = useLiveQuery(async () => alive(await db.captures.toArray()).filter((c) => !c.processed).sort((a, b) => b.createdAt - a.createdAt), []);
  if (!items) return null;
  if (!items.length) return <EmptyState icon={Inbox} title="Inbox zero" body="Press Q anywhere to capture a thought." />;
  return (
    <div className="space-y-0.5">
      {items.slice(0, 5).map((c) => <Link key={c.id} to="/inbox"><Row><span className="h-1.5 w-1.5 rounded-full bg-accent" /><span className="flex-1 truncate">{c.text}</span></Row></Link>)}
      {items.length > 5 && <Link to="/inbox" className="block px-1.5 text-[12px] text-subtle">+{items.length - 5} more</Link>}
    </div>
  );
}

function ActivityHeatmap() {
  const prog = useProgression();
  if (!prog) return null;
  const weeks = 20;
  const byDay: Record<string, number> = {};
  for (const e of prog.events) byDay[e.day] = (byDay[e.day] ?? 0) + e.amount;
  const end = new Date();
  const start = subDays(end, weeks * 7 - 1 + end.getDay());
  const days = Array.from({ length: weeks * 7 + end.getDay() + 1 }, (_, i) => dayKey(addDays(start, i)));
  const max = Math.max(1, ...Object.values(byDay));
  return (
    <div>
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
        {days.map((d) => {
          const v = byDay[d] ?? 0;
          return <div key={d} title={`${d}: ${v} XP`} className="aspect-square rounded-[3px]" style={{ background: v ? `color-mix(in oklab, var(--accent) ${20 + (v / max) * 80}%, var(--surface-3))` : 'var(--surface-3)' }} />;
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-subtle">
        <span>{prog.activeDays.size} active days</span>
        <span>Last {weeks} weeks · XP per day</span>
      </div>
    </div>
  );
}

function MiniStat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return <div className="rounded-lg bg-s2/70 p-2.5"><div className="eyebrow">{label}</div><div className="num text-[16px] font-semibold">{value}</div>{sub && <div className="text-[10.5px] text-subtle">{sub}</div>}</div>;
}

function FitnessWidget() {
  const s = useSettings();
  const data = useLiveQuery(async () => alive(await db.workouts.toArray()).filter((w) => w.completed), []);
  if (!data) return null;
  if (!data.length) return <EmptyState icon={Dumbbell} title="No workouts logged" action={<Link to="/fitness?log=1" className="text-[12.5px] text-accent">+ Log workout</Link>} />;
  const target = s?.fitness?.weeklyWorkoutTarget ?? 4;
  const ws = dayKey(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const week = data.filter((w) => w.date >= ws);
  const last = [...data].sort((a, b) => b.date.localeCompare(a.date))[0];
  return (
    <div className="grid grid-cols-3 gap-2">
      <MiniStat label="This week" value={`${week.length}/${target}`} />
      <MiniStat label="Streak" value={`${weekStreak(data, target)}w`} />
      <MiniStat label="Volume" value={Math.round(week.reduce((a, w) => a + volume(w), 0)).toLocaleString()} sub={s?.fitness?.units ?? 'kg'} />
      <div className="col-span-3 text-[12px] text-subtle">Last: {last.name} · {format(parseISO(last.date), 'EEE d MMM')}</div>
    </div>
  );
}

function StudyWidget() {
  const data = useLiveQuery(async () => {
    const ws = dayKey(startOfWeek(new Date(), { weekStartsOn: 1 }));
    const [sessions, assess] = await Promise.all([db.studySessions.toArray(), db.assignments.toArray()]);
    const a = alive(assess);
    return { week: alive(sessions).filter((x) => x.date >= ws).reduce((t, x) => t + x.minutes, 0), done: a.filter((x) => ['submitted', 'graded'].includes(x.status)).length, total: a.length, next: a.filter((x) => x.dueDate && x.dueDate >= dayKey() && !['submitted', 'graded'].includes(x.status)).sort((x, y) => x.dueDate!.localeCompare(y.dueDate!))[0] };
  }, []);
  if (!data) return null;
  if (!data.total && !data.week) return <EmptyState icon={GraduationCap} title="No study data yet" action={<Link to="/academics" className="text-[12.5px] text-accent">Open Academics</Link>} />;
  return (
    <div className="grid grid-cols-2 gap-2">
      <MiniStat label="Studied this week" value={data.week ? minutesToLabel(data.week) : '0m'} />
      <MiniStat label="Assessments" value={`${data.done}/${data.total}`} sub="submitted" />
      <div className="col-span-2 text-[12px] text-subtle">{data.next ? <>Next: <span className="text-muted">{data.next.title}</span> · {format(parseISO(data.next.dueDate!), 'EEE d MMM')}</> : 'Nothing due.'}</div>
    </div>
  );
}

function FinanceWidget() {
  const s = useSettings();
  const data = useLiveQuery(async () => {
    const [tx, budgets] = await Promise.all([db.transactions.toArray(), db.budgets.toArray()]);
    const m = monthKey(new Date());
    return { sum: monthSummary(alive(tx), m), b: budgetStatus(alive(budgets), alive(tx), m), any: tx.length > 0 };
  }, []);
  if (!data) return null;
  const money = (n: number) => formatMoney(n, s?.currency ?? 'INR');
  if (!data.any) return <EmptyState icon={Wallet} title="No transactions yet" action={<Link to="/finance?add=expense" className="text-[12.5px] text-accent">+ Add expense</Link>} />;
  return (
    <div className="grid grid-cols-2 gap-2">
      <MiniStat label="Spent this month" value={money(data.sum.expenses)} />
      <MiniStat label="Income" value={money(data.sum.income)} />
      <MiniStat label="Net" value={money(data.sum.net)} />
      <MiniStat label="Budget left" value={data.b.limit ? money(data.b.remaining) : '—'} sub={data.b.limit ? undefined : 'No budget set'} />
    </div>
  );
}

function LifestyleWidget() {
  const data = useLiveQuery(async () => {
    const rows = alive(await db.lifestyle.toArray());
    const today = rows.find((r) => r.id === dayKey());
    const last7 = rows.filter((r) => r.id >= dayKey(new Date(Date.now() - 6 * 864e5)) && r.sleepHours != null);
    return { today, avgSleep: last7.length ? last7.reduce((a, r) => a + (r.sleepHours ?? 0), 0) / last7.length : null };
  }, []);
  if (!data) return null;
  if (!data.today && data.avgSleep == null) return <EmptyState icon={Moon} title="No check-in today" action={<Link to="/health" className="text-[12.5px] text-accent">Check in</Link>} />;
  const t = data.today;
  return (
    <div className="grid grid-cols-2 gap-2">
      <MiniStat label="Sleep last night" value={t?.sleepHours != null ? `${t.sleepHours}h` : '—'} sub={data.avgSleep != null ? `7-day avg ${data.avgSleep.toFixed(1)}h` : undefined} />
      <MiniStat label="Energy · mood" value={`${t?.energy ?? '—'} · ${t?.mood ?? '—'}`} sub="out of 5" />
      <MiniStat label="Water" value={t?.waterMl ? `${(t.waterMl / 1000).toFixed(1)}L` : '—'} />
      <MiniStat label="Stress" value={t?.stress ?? '—'} sub="out of 5" />
    </div>
  );
}

function QuestsWidget() {
  const q = useLiveQuery(() => computeQuests(), []);
  if (!q) return null;
  const done = q.daily.filter((x) => x.done).length;
  return (
    <div>
      <div className="mb-2 flex items-center gap-2"><Progress value={(done / Math.max(1, q.daily.length)) * 100} height={4} /><span className="num shrink-0 text-[12px] text-muted">{done}/{q.daily.length}</span></div>
      <div className="space-y-1">{q.daily.map((x) => <div key={x.id} className="flex items-center gap-2 text-[13px]">{x.done ? <Check size={13} className="text-success" /> : <span className="h-3 w-3 rounded-full border border-line-strong" />}<span className={cn('flex-1 truncate', x.done && 'text-subtle line-through')}>{x.hint}</span><span className="text-[10.5px] text-subtle">+{x.reward}</span></div>)}</div>
    </div>
  );
}

function OnThisDayWidget() {
  const data = useLiveQuery(async () => {
    const md = dayKey().slice(5), y = dayKey().slice(0, 4);
    const [mem, tl, media] = await Promise.all([db.memories.toArray(), db.timeline.toArray(), db.media.toArray()]);
    const ms = alive(mem).filter((m) => m.date.slice(5) === md && m.date.slice(0, 4) < y);
    const thumbs = new Map(media.map((m) => [m.id, m.thumb]));
    return { items: [...ms.map((m) => ({ id: m.id, title: m.title, year: m.date.slice(0, 4), thumb: m.mediaIds.map((i) => thumbs.get(i)).find(Boolean) })), ...alive(tl).filter((t) => t.date.slice(5) === md && t.date.slice(0, 4) < y).map((t) => ({ id: t.id, title: t.title, year: t.date.slice(0, 4), thumb: null }))], y };
  }, []);
  if (!data) return null;
  if (!data.items.length) return <EmptyState icon={Images} title="Nothing from this day in past years" body="Memories and timeline moments from previous years show up here." />;
  return <div className="space-y-1.5">{data.items.slice(0, 4).map((i) => <Link key={i.id} to="/memories" className="flex items-center gap-2.5 rounded-md p-1 hover:bg-s2">{i.thumb ? <img src={i.thumb} alt="" className="h-10 w-10 rounded-md object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-md bg-s3"><Images size={14} className="text-subtle" /></span>}<div className="min-w-0"><div className="truncate text-[13px]">{i.title}</div><div className="text-[11px] text-subtle">{+data.y - +i.year} year{+data.y - +i.year > 1 ? 's' : ''} ago</div></div></Link>)}</div>;
}

export const WIDGETS: WidgetDef[] = [
  { id: 'priorities', title: "Today's priorities", icon: ListTodo, span: 1, Component: Priorities, href: '/my-day' },
  { id: 'schedule', title: "Today's schedule", icon: CalendarDays, span: 1, Component: Schedule, href: '/my-day' },
  { id: 'tasks', title: "Today's tasks", icon: SquareCheck, span: 1, Component: TodayTasks, href: '/tasks' },
  { id: 'habits', title: 'Habits', icon: Repeat, span: 1, Component: Habits, href: '/my-day' },
  { id: 'deadlines', title: 'Upcoming deadlines', icon: CalendarClock, span: 1, Component: Deadlines, href: '/tasks' },
  { id: 'weekly', title: 'Weekly objectives', icon: Target, span: 1, Component: () => <GoalsList horizon="week" />, href: '/goals' },
  { id: 'goals', title: 'Active goals', icon: Target, span: 1, Component: () => <GoalsList horizon="long" />, href: '/goals' },
  { id: 'projects', title: 'Current projects', icon: Rocket, span: 1, Component: Projects, href: '/projects' },
  { id: 'events', title: 'Upcoming events', icon: CalendarDays, span: 1, Component: () => <Upcoming kind="event" />, href: '/calendar' },
  { id: 'reminders', title: 'Reminders', icon: Bell, span: 1, Component: () => <Upcoming kind="reminder" />, href: '/calendar' },
  { id: 'journal', title: 'Recent journal', icon: NotebookPen, span: 1, Component: RecentJournal, href: '/journal' },
  { id: 'achievements', title: 'Recent wins', icon: Trophy, span: 1, Component: Achievements, href: '/rpg' },
  { id: 'quests', title: "Today's quests", icon: ScrollText, span: 1, Component: QuestsWidget, href: '/rpg' },
  { id: 'onthisday', title: 'On this day', icon: Images, span: 1, Component: OnThisDayWidget, href: '/memories' },
  { id: 'fitness', title: 'Fitness', icon: Dumbbell, span: 1, Component: FitnessWidget, href: '/fitness' },
  { id: 'study', title: 'Study progress', icon: GraduationCap, span: 1, Component: StudyWidget, href: '/academics' },
  { id: 'finance', title: 'Financial snapshot', icon: Wallet, span: 1, Component: FinanceWidget, href: '/finance' },
  { id: 'lifestyle', title: 'Sleep & lifestyle', icon: Moon, span: 1, Component: LifestyleWidget, href: '/health' },
  { id: 'activity', title: 'Consistency', icon: Activity, span: 2, Component: ActivityHeatmap, href: '/analytics' },
  { id: 'time', title: 'Time allocation', icon: ChartColumn, span: 1, Component: TimeAllocation, href: '/analytics' },
  { id: 'inbox', title: 'Quick capture inbox', icon: Inbox, span: 1, Component: InboxWidget, href: '/inbox' },
  { id: 'notes', title: 'Quick notes', icon: StickyNote, span: 1, Component: QuickNotes },
];

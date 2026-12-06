import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { addDays, format, getDay, parseISO } from 'date-fns';
import { DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Sun, ChevronLeft, ChevronRight, Plus, ListTodo, Clock, Repeat, Moon, ArrowRightLeft, GripVertical, X, Inbox, Target, Star, CalendarDays } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repos } from '@/db/repo';
import type { DayPlan, Task } from '@/db/schema';
import { useNow, useSettings, useTodayStats, eventOccursOn, useToday } from '@/hooks';
import { Badge, Button, Card, Checkbox, EmptyState, Field, Modal, PageHeader, Progress, Ring, Segmented, Textarea, AnimatedNumber, PRIORITY_COLOR } from '@/design/ui';
import { addPriority, carryForward, saveReview, setTaskDone, togglePriority, toggleHabit, updateDayPlan } from '@/services/actions';
import { TaskForm } from '@/modules/forms';
import { useUI } from '@/stores/ui';
import { cn, dayKey, minutesToLabel } from '@/lib/utils';
import { toast } from 'sonner';

type View = 'timeline' | 'agenda' | 'checklist';
const HOUR_PX = 56;
const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export default function MyDay() {
  const [params, setParams] = useSearchParams();
  const todayKey = useToday();
  const date = params.get('date') ?? todayKey;
  const setDate = (d: string) => setParams((p) => { p.set('date', d); return p; });
  const s = useSettings();
  const stats = useTodayStats(date);
  const [view, setView] = useState<View>('timeline');
  const [editing, setEditing] = useState<Task | null>(null);
  const [newAt, setNewAt] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [backlogOpen, setBacklogOpen] = useState(false);
  const openQuick = useUI((u) => u.openQuickAdd);
  const now = useNow(60_000);
  const isToday = date === todayKey;

  const events = useLiveQuery(async () => alive(await db.events.toArray()).filter((e) => eventOccursOn(e, date)), [date]);
  const stale = useLiveQuery(async () => (await db.tasks.filter((t) => !t.deletedAt && !!t.plannedFor && t.plannedFor < todayKey && !['done', 'cancelled'].includes(t.status)).count()), [todayKey]);

  const tasks = stats?.tasks ?? [];
  const est = tasks.reduce((a, t) => a + (t.estimateMin ?? 0), 0);
  const act = tasks.reduce((a, t) => a + (t.actualMin ?? 0), 0);
  const hour = now.getHours();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }));
  const [dragging, setDragging] = useState<Task | null>(null);
  const onDragEnd = async (e: DragEndEvent) => {
    setDragging(null);
    const t = tasks.find((x) => x.id === e.active.id);
    if (!t || !e.over) return;
    const slot = String(e.over.id);
    if (slot === 'unscheduled') await repos.tasks.update(t.id, { blockStart: null });
    else await repos.tasks.update(t.id, { blockStart: slot, plannedFor: date });
  };

  return (
    <>
      <PageHeader
        eyebrow={isToday ? 'Today' : format(parseISO(date), 'EEEE')}
        title={format(parseISO(date), 'EEEE, d MMMM')}
        icon={Sun}
        actions={
          <>
            <div className="flex items-center rounded-lg border border-line bg-s1">
              <Button variant="ghost" size="icon" icon={ChevronLeft} onClick={() => setDate(dayKey(addDays(parseISO(date), -1)))} aria-label="Previous day" />
              <Button variant="ghost" size="sm" onClick={() => setDate(todayKey)} disabled={isToday}>Today</Button>
              <Button variant="ghost" size="icon" icon={ChevronRight} onClick={() => setDate(dayKey(addDays(parseISO(date), 1)))} aria-label="Next day" />
            </div>
            <Segmented layoutId="myday-view" value={view} onChange={setView} options={[{ value: 'timeline', label: 'Timeline' }, { value: 'agenda', label: 'Agenda' }, { value: 'checklist', label: 'Checklist' }]} />
          </>
        }
      />

      {/* Summary strip */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card flex items-center gap-3 p-3.5">
          <Ring value={(stats?.pct ?? 0) / 100} size={44} stroke={4}><span className="num text-[11px] font-bold">{stats?.pct ?? 0}%</span></Ring>
          <div><div className="eyebrow">Completion</div><div className="num text-[13px] text-muted">{stats?.done ?? 0} of {stats?.total ?? 0} items</div></div>
        </div>
        <div className="card p-3.5">
          <div className="eyebrow mb-1">Estimated vs actual</div>
          <div className="num text-[15px] font-semibold">{minutesToLabel(est)} <span className="text-subtle">/</span> {minutesToLabel(act)}</div>
          {est > 0 && act > 0 && <div className={cn('text-[11.5px]', act > est ? 'text-warning' : 'text-success')}>{act > est ? `${minutesToLabel(act - est)} over` : `${minutesToLabel(est - act)} under`}</div>}
        </div>
        <ObjectiveCard date={date} plan={stats?.plan} />
        <div className="card flex flex-col justify-center gap-2 p-3.5">
          {!!stale && isToday ? (
            <Button size="sm" icon={ArrowRightLeft} onClick={async () => { const n = await carryForward(todayKey); toast.success(`${n} unfinished task${n === 1 ? '' : 's'} carried to today`); }}>Carry forward {stale} unfinished</Button>
          ) : null}
          <Button size="sm" variant={isToday && hour >= 19 && !stats?.plan?.reviewedAt ? 'primary' : 'secondary'} icon={Moon} onClick={() => setReviewOpen(true)}>
            {stats?.plan?.reviewedAt ? 'Edit daily review' : 'Daily review'}
          </Button>
        </div>
      </div>

      <DndContext sensors={sensors} onDragStart={(e) => setDragging(tasks.find((t) => t.id === e.active.id) ?? null)} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0">
            {view === 'timeline' && s && events && (
              <TimelineView date={date} tasks={tasks} events={events} startHour={s.dayStartHour} endHour={s.dayEndHour} routine={s.routine} now={isToday ? now : null} onOpen={setEditing} onSlot={(t) => setNewAt(t)} />
            )}
            {view === 'agenda' && events && <AgendaView tasks={tasks} events={events} onOpen={setEditing} />}
            {view === 'checklist' && stats && <ChecklistView date={date} stats={stats} onOpen={setEditing} />}
          </div>

          <div className="space-y-4">
            <PrioritiesCard date={date} plan={stats?.plan} />
            <Card title="Tasks" icon={ListTodo} action={
              <div className="flex gap-1">
                <Button size="icon-sm" variant="ghost" icon={Inbox} onClick={() => setBacklogOpen(true)} aria-label="Plan from backlog" title="Pull from backlog" />
                <Button size="icon-sm" variant="ghost" icon={Plus} onClick={() => openQuick('task', { plannedFor: date })} aria-label="Add task for this day" />
              </div>
            }>
              <UnscheduledList tasks={tasks} onOpen={setEditing} />
            </Card>
            <HabitsCard date={date} />
            <NotesCard date={date} plan={stats?.plan} />
          </div>
        </div>
        <DragOverlay>{dragging ? <div className="rounded-md border border-accent/50 bg-s3 px-3 py-2 text-[13px] shadow-2xl">{dragging.title}</div> : null}</DragOverlay>
      </DndContext>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit task" size="lg">
        {editing && <TaskForm key={editing.id} task={editing} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={!!newAt} onClose={() => setNewAt(null)} title={`New time block · ${newAt}`} size="lg">
        {newAt && <TaskForm defaults={{ plannedFor: date, blockStart: newAt, estimateMin: 60 }} onDone={() => setNewAt(null)} />}
      </Modal>
      <ReviewModal open={reviewOpen} onClose={() => setReviewOpen(false)} date={date} plan={stats?.plan} stats={stats} />
      <BacklogPicker open={backlogOpen} onClose={() => setBacklogOpen(false)} date={date} />
    </>
  );
}

function ObjectiveCard({ date, plan }: { date: string; plan?: DayPlan }) {
  const [v, setV] = useState(plan?.objective ?? '');
  useEffect(() => { setV(plan?.objective ?? ''); }, [plan?.objective, date]);
  return (
    <div className="card p-3.5">
      <div className="eyebrow mb-1 flex items-center gap-1"><Target size={10} /> Daily objective</div>
      <input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== (plan?.objective ?? '') && updateDayPlan(date, { objective: v })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} placeholder="One sentence: what makes today a win?" className="w-full bg-transparent text-[13.5px] outline-none placeholder:text-subtle" />
    </div>
  );
}

function PrioritiesCard({ date, plan }: { date: string; plan?: DayPlan }) {
  const [draft, setDraft] = useState('');
  const pr = plan?.priorities ?? [];
  return (
    <Card title="Top priorities" icon={Star}>
      <div className="space-y-1">
        {pr.map((p, i) => (
          <div key={p.id} className="group flex items-center gap-2.5 rounded-md px-1 py-1 text-[13.5px]">
            <span className="num w-4 text-[12px] font-bold text-accent">{i + 1}</span>
            <Checkbox checked={p.done} onChange={() => togglePriority(date, p.id)} label={p.text} size={16} />
            <span className={cn('flex-1', p.done && 'text-subtle line-through')}>{p.text}</span>
            <button className="text-subtle opacity-0 group-hover:opacity-100 hover:text-danger" onClick={() => updateDayPlan(date, { priorities: pr.filter((x) => x.id !== p.id) })} aria-label="Remove priority"><X size={13} /></button>
          </div>
        ))}
        {pr.length < 5 && (
          <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { addPriority(date, draft.trim()); setDraft(''); } }} className="flex items-center gap-2 px-1 pt-1">
            <Plus size={14} className="text-subtle" />
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={pr.length ? 'Add priority' : 'What are the 3 things that matter today?'} className="flex-1 bg-transparent py-1 text-[13px] outline-none placeholder:text-subtle" />
          </form>
        )}
      </div>
    </Card>
  );
}

function DraggableTask({ t, onOpen, compact }: { t: Task; onOpen: (t: Task) => void; compact?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.id });
  return (
    <div ref={setNodeRef} className={cn('group flex items-center gap-2 rounded-md px-1 py-1.5 text-[13.5px] hover:bg-s2', isDragging && 'opacity-30')}>
      <button {...attributes} {...listeners} className="cursor-grab touch-none text-subtle opacity-40 group-hover:opacity-100" aria-label={`Drag ${t.title} to a time slot`}><GripVertical size={14} /></button>
      <Checkbox checked={t.status === 'done'} onChange={(v) => setTaskDone(t, v)} label={t.title} size={16} />
      <button onClick={() => onOpen(t)} className={cn('flex-1 truncate text-left', t.status === 'done' && 'text-subtle line-through')}>{t.title}</button>
      {!compact && t.estimateMin ? <span className="num text-[11px] text-subtle">{minutesToLabel(t.estimateMin)}</span> : null}
      {t.priority !== 'none' && <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_COLOR[t.priority] }} />}
    </div>
  );
}

function UnscheduledList({ tasks, onOpen }: { tasks: Task[]; onOpen: (t: Task) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'unscheduled' });
  const list = tasks.filter((t) => !t.blockStart).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
  return (
    <div ref={setNodeRef} className={cn('min-h-14 rounded-md transition-colors', isOver && 'bg-accent/10')}>
      {list.length ? list.map((t) => <DraggableTask key={t.id} t={t} onOpen={onOpen} />) : <div className="px-1 py-3 text-[12.5px] text-subtle">{tasks.length ? 'Everything is time-blocked.' : 'No tasks for this day yet. Add one, or pull from your backlog.'}</div>}
      {list.some((t) => t.status !== 'done') && <div className="mt-2 px-1 text-[11px] text-subtle">Drag ⋮⋮ onto the timeline to time-block.</div>}
    </div>
  );
}

function HourSlot({ time, onClick, shaded }: { time: string; onClick: () => void; shaded?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: time });
  return (
    <div ref={setNodeRef} onClick={onClick} className={cn('group relative cursor-pointer border-t border-line transition-colors', isOver ? 'bg-accent/15' : 'hover:bg-s2/60')} style={{ height: HOUR_PX / 2 }}>
      {shaded && time.endsWith(':00') && <span className="absolute top-1 right-2 text-[10.5px] text-subtle">{shaded}</span>}
      <Plus size={12} className="absolute top-1/2 left-2 -translate-y-1/2 text-subtle opacity-0 group-hover:opacity-100" />
    </div>
  );
}

function TimelineView({ date, tasks, events, startHour, endHour, routine, now, onOpen, onSlot }: {
  date: string; tasks: Task[]; events: import('@/db/schema').CalEvent[]; startHour: number; endHour: number; routine: import('@/db/schema').Settings['routine']; now: Date | null; onOpen: (t: Task) => void; onSlot: (time: string) => void;
}) {
  const dow = getDay(parseISO(date));
  const college = routine.collegeDays.includes(dow) ? [toMin(routine.collegeStart), toMin(routine.collegeEnd)] : null;
  const dinner = routine.dinner.match(/(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/);
  const dinnerR = dinner ? [+dinner[1] * 60 + +dinner[2], +dinner[3] * 60 + +dinner[4]] : null;
  const slots = useMemo(() => Array.from({ length: (endHour - startHour) * 2 }, (_, i) => fromMin(startHour * 60 + i * 30)), [startHour, endHour]);
  const top = (m: number) => ((m - startHour * 60) / 60) * HOUR_PX;
  const shadeLabel = (t: string) => {
    const m = toMin(t);
    if (college && m >= college[0] && m < college[1]) return 'College';
    if (dinnerR && m >= dinnerR[0] && m < dinnerR[1]) return 'Dinner';
    return undefined;
  };
  const blocks = [
    ...events.filter((e) => e.start).map((e) => ({ id: e.id, title: e.title, start: toMin(e.start!), end: e.end ? toMin(e.end) : toMin(e.start!) + 60, color: e.color, task: null as Task | null })),
    ...tasks.filter((t) => t.blockStart).map((t) => ({ id: t.id, title: t.title, start: toMin(t.blockStart!), end: toMin(t.blockStart!) + Math.max(30, t.estimateMin ?? 60), color: 'var(--accent)', task: t })),
  ].sort((a, b) => a.start - b.start);
  // simple overlap lanes
  const lanes: number[] = [];
  const laid = blocks.map((b) => {
    let lane = lanes.findIndex((end) => end <= b.start);
    if (lane === -1) { lane = lanes.length; lanes.push(b.end); } else lanes[lane] = b.end;
    return { ...b, lane };
  });
  const laneCount = Math.max(1, lanes.length);
  const allDay = events.filter((e) => !e.start);
  const nowMin = now ? now.getHours() * 60 + now.getMinutes() : null;

  return (
    <div className="card overflow-hidden">
      {allDay.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-line p-2.5">
          {allDay.map((e) => <Badge key={e.id} color={e.color}>{e.title}</Badge>)}
        </div>
      )}
      <div className="relative flex">
        <div className="w-14 shrink-0 border-r border-line">
          {Array.from({ length: endHour - startHour }, (_, i) => (
            <div key={i} className="num relative text-right text-[10.5px] text-subtle" style={{ height: HOUR_PX }}>
              <span className="absolute -top-1.5 right-2">{String((startHour + i) % 24).padStart(2, '0')}:00</span>
            </div>
          ))}
        </div>
        <div className="relative flex-1">
          {college && <div className="pointer-events-none absolute inset-x-0 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,var(--line)_6px,var(--line)_7px)]" style={{ top: top(college[0]), height: top(college[1]) - top(college[0]) }} />}
          {dinnerR && <div className="pointer-events-none absolute inset-x-0 bg-warning/5" style={{ top: top(dinnerR[0]), height: top(dinnerR[1]) - top(dinnerR[0]) }} />}
          {slots.map((t) => <HourSlot key={t} time={t} shaded={shadeLabel(t)} onClick={() => onSlot(t)} />)}
          {laid.map((b) => (
            <motion.button
              key={b.id}
              layout
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              onClick={(e) => { e.stopPropagation(); if (b.task) onOpen(b.task); }}
              className="absolute overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left text-[12px]"
              style={{
                top: top(Math.max(b.start, startHour * 60)) + 1,
                height: Math.max(22, top(Math.min(b.end, endHour * 60)) - top(Math.max(b.start, startHour * 60)) - 2),
                left: `calc(${(b.lane / laneCount) * 100}% + 4px)`,
                width: `calc(${100 / laneCount}% - 8px)`,
                borderColor: b.color,
                background: `color-mix(in oklab, ${b.color} 16%, var(--surface-2))`,
              }}
            >
              <div className={cn('truncate font-medium', b.task?.status === 'done' && 'line-through opacity-60')}>{b.title}</div>
              <div className="num text-[10.5px] text-muted">{fromMin(b.start)}–{fromMin(b.end)}{!b.task && ' · event'}</div>
            </motion.button>
          ))}
          {nowMin != null && nowMin >= startHour * 60 && nowMin <= endHour * 60 && (
            <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: top(nowMin) }}>
              <span className="-ml-1 h-2 w-2 rounded-full bg-danger" />
              <span className="h-px flex-1 bg-danger/70" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AgendaView({ tasks, events, onOpen }: { tasks: Task[]; events: import('@/db/schema').CalEvent[]; onOpen: (t: Task) => void }) {
  const items = [
    ...events.map((e) => ({ id: e.id, time: e.start ?? '', title: e.title, sub: e.kind, color: e.color, task: null as Task | null })),
    ...tasks.map((t) => ({ id: t.id, time: t.blockStart ?? '', title: t.title, sub: t.blockStart ? 'time block' : 'anytime', color: 'var(--accent)', task: t })),
  ].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  if (!items.length) return <div className="card"><EmptyState icon={CalendarDays} title="An open day" body="Nothing planned yet. Add priorities, tasks or events." /></div>;
  return (
    <div className="card divide-y divide-line">
      {items.map((i) => (
        <div key={i.id} className="flex items-center gap-3 px-4 py-3">
          <span className="num w-12 text-[12.5px] text-muted">{i.time || '—'}</span>
          <span className="h-8 w-[3px] rounded-full" style={{ background: i.color }} />
          {i.task && <Checkbox checked={i.task.status === 'done'} onChange={(v) => setTaskDone(i.task!, v)} label={i.title} />}
          <button className={cn('flex-1 text-left text-[14px]', i.task?.status === 'done' && 'text-subtle line-through')} onClick={() => i.task && onOpen(i.task)}>{i.title}</button>
          <Badge>{i.sub}</Badge>
        </div>
      ))}
    </div>
  );
}

function ChecklistView({ date, stats, onOpen }: { date: string; stats: NonNullable<ReturnType<typeof useTodayStats>>; onOpen: (t: Task) => void }) {
  const pr = stats.plan?.priorities ?? [];
  return (
    <div className="card p-4">
      <Progress value={stats.pct} className="mb-4" />
      {[{ label: 'Priorities', n: pr.length }, { label: 'Tasks', n: stats.tasks.length }, { label: 'Habits', n: stats.habits.length }].every((x) => !x.n) && <EmptyState icon={ListTodo} title="Nothing to check off yet" />}
      {pr.length > 0 && <div className="eyebrow mb-1 mt-2">Priorities</div>}
      {pr.map((p) => (
        <div key={p.id} className="flex items-center gap-2.5 py-1.5 text-[14px]"><Checkbox checked={p.done} onChange={() => togglePriority(date, p.id)} label={p.text} /><span className={cn(p.done && 'text-subtle line-through')}>{p.text}</span></div>
      ))}
      {stats.tasks.length > 0 && <div className="eyebrow mb-1 mt-4">Tasks</div>}
      {stats.tasks.map((t) => (
        <div key={t.id} className="flex items-center gap-2.5 py-1.5 text-[14px]"><Checkbox checked={t.status === 'done'} onChange={(v) => setTaskDone(t, v)} label={t.title} /><button onClick={() => onOpen(t)} className={cn('text-left', t.status === 'done' && 'text-subtle line-through')}>{t.title}</button></div>
      ))}
      {stats.habits.length > 0 && <div className="eyebrow mb-1 mt-4">Habits</div>}
      {stats.habits.map((h) => (
        <div key={h.id} className="flex items-center gap-2.5 py-1.5 text-[14px]"><Checkbox checked={stats.doneHabitIds.has(h.id)} onChange={() => toggleHabit(h.id, date, h.name)} color={h.color} label={h.name} />{h.name}</div>
      ))}
    </div>
  );
}

function HabitsCard({ date }: { date: string }) {
  const stats = useTodayStats(date);
  const open = useUI((u) => u.openQuickAdd);
  return (
    <Card title="Habits" icon={Repeat} action={<Button size="icon-sm" variant="ghost" icon={Plus} onClick={() => open('habit')} aria-label="New habit" />}>
      {!stats?.habits.length ? <div className="px-1 py-2 text-[12.5px] text-subtle">No habits scheduled for this day.</div> : (
        <div className="flex flex-wrap gap-1.5">
          {stats.habits.map((h) => {
            const on = stats.doneHabitIds.has(h.id);
            return (
              <motion.button whileTap={{ scale: 0.94 }} key={h.id} onClick={() => toggleHabit(h.id, date, h.name)} aria-pressed={on} className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] transition-colors', on ? 'border-transparent text-fg' : 'border-line text-muted hover:border-line-strong')} style={on ? { background: `color-mix(in oklab, ${h.color} 22%, transparent)` } : undefined}>
                <span className="h-2 w-2 rounded-full" style={{ background: on ? h.color : 'var(--surface-4)' }} /> {h.name}
              </motion.button>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function NotesCard({ date, plan }: { date: string; plan?: DayPlan }) {
  const [v, setV] = useState(plan?.notes ?? '');
  useEffect(() => { setV(plan?.notes ?? ''); }, [plan?.notes, date]);
  useEffect(() => {
    if (v === (plan?.notes ?? '')) return;
    const h = setTimeout(() => updateDayPlan(date, { notes: v }), 600);
    return () => clearTimeout(h);
  }, [v, date, plan?.notes]);
  return (
    <Card title="Day notes" icon={Clock}>
      <Textarea value={v} onChange={(e) => setV(e.target.value)} placeholder="Notes for this day. Saves automatically." className="min-h-[90px] border-transparent bg-s2/60 text-[13px]" />
    </Card>
  );
}

const REVIEW_Q: { k: keyof NonNullable<DayPlan['review']>; q: string }[] = [
  { k: 'accomplished', q: 'What did I accomplish?' },
  { k: 'missed', q: 'What did I fail to complete?' },
  { k: 'distractions', q: 'What distracted me?' },
  { k: 'learned', q: 'What did I learn?' },
  { k: 'improve', q: 'What should I improve tomorrow?' },
  { k: 'bestMoment', q: 'What was my best moment?' },
];

function ReviewModal({ open, onClose, date, plan, stats }: { open: boolean; onClose: () => void; date: string; plan?: DayPlan; stats?: ReturnType<typeof useTodayStats> }) {
  const empty = { accomplished: '', missed: '', distractions: '', learned: '', improve: '', bestMoment: '', productivity: null as number | null };
  const [r, setR] = useState(empty);
  useEffect(() => {
    if (!open) return;
    const done = stats?.tasks.filter((t) => t.status === 'done').map((t) => `• ${t.title}`).join('\n') ?? '';
    const missed = stats?.tasks.filter((t) => t.status !== 'done').map((t) => `• ${t.title}`).join('\n') ?? '';
    setR(plan?.review ? { ...empty, ...plan.review, productivity: plan.review.productivity ?? null } : { ...empty, accomplished: done, missed });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={`Daily review · ${format(parseISO(date), 'EEE d MMM')}`} size="lg" footer={
      <>
        <span className="mr-auto text-[11.5px] text-subtle">Completed and missed tasks are pre-filled from your actual data.</span>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => { await saveReview(date, r); toast.success('Review saved, see you tomorrow'); onClose(); }}>Save review</Button>
      </>
    }>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {REVIEW_Q.map(({ k, q }) => (
          <Field key={k} label={q}>
            <Textarea rows={3} value={(r[k] as string) ?? ''} onChange={(e) => setR({ ...r, [k]: e.target.value })} />
          </Field>
        ))}
      </div>
      <div className="mt-4">
        <div className="mb-2 text-[12px] font-medium text-muted">How productive was I? {r.productivity != null && <span className="text-fg">{r.productivity}/10</span>}</div>
        <div className="flex gap-1">
          {Array.from({ length: 11 }, (_, i) => (
            <button key={i} onClick={() => setR({ ...r, productivity: i })} className={cn('num h-8 flex-1 rounded-md border text-[12px]', r.productivity === i ? 'border-transparent accent-gradient text-white' : 'border-line text-muted hover:border-line-strong')}>{i}</button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function BacklogPicker({ open, onClose, date }: { open: boolean; onClose: () => void; date: string }) {
  const tasks = useLiveQuery(async () => alive(await db.tasks.toArray()).filter((t) => t.plannedFor !== date && t.dueDate !== date && !['done', 'cancelled'].includes(t.status)).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')), [date]);
  return (
    <Modal open={open} onClose={onClose} title="Plan from backlog">
      {!tasks?.length ? <EmptyState icon={Inbox} title="Backlog is empty" /> : (
        <div className="divide-y divide-line">
          {tasks.map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-2 text-[13.5px]">
              <span className="flex-1 truncate">{t.title}</span>
              {t.dueDate && <Badge>{format(parseISO(t.dueDate), 'd MMM')}</Badge>}
              <Button size="sm" variant="outline" icon={Plus} onClick={async () => { await repos.tasks.update(t.id, { plannedFor: date }); toast.success('Planned'); }}>Plan</Button>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 text-right"><AnimatedNumber value={tasks?.length ?? 0} className="text-[11.5px] text-subtle" /> <span className="text-[11.5px] text-subtle">open tasks</span></div>
    </Modal>
  );
}

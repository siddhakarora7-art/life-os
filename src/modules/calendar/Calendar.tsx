import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { addDays, addMonths, addWeeks, addYears, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfMonth, startOfWeek, startOfYear } from 'date-fns';
import { DndContext, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Repeat, Bell, BellOff, SquareCheck } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repos } from '@/db/repo';
import type { CalEvent, Task } from '@/db/schema';
import { eventOccursOn, useSettings, useToday } from '@/hooks';
import { Badge, Button, EmptyState, Modal, PageHeader, Segmented } from '@/design/ui';
import { EventForm, TaskForm } from '@/modules/forms';
import { useUI } from '@/stores/ui';
import { cn, dayKey } from '@/lib/utils';
import { toast } from 'sonner';

type View = 'month' | 'week' | 'day' | 'year' | 'agenda';
interface Item { key: string; id: string; title: string; date: string; start?: string | null; end?: string | null; color: string; kind: 'event' | 'task' | 'linked'; recurring: boolean; ev?: CalEvent; task?: Task; href?: string; tag?: string }

const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function useItems(from: string, to: string) {
  return useLiveQuery(async () => {
    const events = alive(await db.events.toArray());
    const tasks = alive(await db.tasks.toArray()).filter((t) => t.status !== 'cancelled' && ((t.dueDate && t.dueDate >= from && t.dueDate <= to) || (t.plannedFor && t.blockStart && t.plannedFor >= from && t.plannedFor <= to)));
    const out: Item[] = [];
    const days = eachDayOfInterval({ start: parseISO(from), end: parseISO(to) }).map(dayKey);
    for (const e of events) {
      if (e.recurrence === 'none') {
        if (e.date >= from && e.date <= to) out.push({ key: e.id, id: e.id, title: e.title, date: e.date, start: e.start, end: e.end, color: e.color, kind: 'event', recurring: false, ev: e });
      } else for (const d of days) if (eventOccursOn(e, d)) out.push({ key: e.id + d, id: e.id, title: e.title, date: d, start: e.start, end: e.end, color: e.color, kind: 'event', recurring: true, ev: e });
    }
    for (const t of tasks) {
      const date = t.blockStart && t.plannedFor ? t.plannedFor : t.dueDate!;
      out.push({ key: 't' + t.id, id: t.id, title: t.title, date, start: t.blockStart && t.plannedFor ? t.blockStart : null, end: t.blockStart ? fromMin(Math.min(1439, toMin(t.blockStart) + (t.estimateMin ?? 60))) : null, color: t.status === 'done' ? 'var(--fg-subtle)' : 'var(--accent)', kind: 'task', recurring: false, task: t });
    }
    // Linked items from other modules — the calendar is a view over your whole life graph
    const [assess, people, subs, entries] = await Promise.all([db.assignments.toArray(), db.people.toArray(), db.subscriptions.toArray(), db.projectEntries.toArray()]);
    for (const a of alive(assess)) if (a.dueDate && a.dueDate >= from && a.dueDate <= to && !['submitted', 'graded'].includes(a.status))
      out.push({ key: 'a' + a.id, id: a.id, title: a.title, date: a.dueDate, start: a.dueTime, color: '#f5b44a', kind: 'linked', recurring: false, href: '/academics', tag: a.kind === 'cla' ? 'CLA' : a.kind });
    for (const p of alive(people)) {
      const dates = [...(p.birthday ? [{ id: 'b', label: `${p.name}'s birthday`, date: p.birthday }] : []), ...p.importantDates.map((d) => ({ id: d.id, label: `${p.name}: ${d.label}`, date: d.date }))];
      for (const d of dates) for (const day of days) if (day.slice(5) === d.date.slice(5) && day >= d.date) out.push({ key: p.id + d.id + day, id: p.id, title: d.label, date: day, color: '#e879f9', kind: 'linked', recurring: true, href: `/relationships?open=${p.id}`, tag: d.id === 'b' ? 'birthday' : 'date' });
    }
    for (const sub of alive(subs)) if (sub.active && sub.nextDate && sub.nextDate >= from && sub.nextDate <= to) out.push({ key: 's' + sub.id, id: sub.id, title: `${sub.name} renews`, date: sub.nextDate, color: '#9298a8', kind: 'linked', recurring: false, href: '/finance', tag: 'renewal' });
    for (const e of alive(entries)) if (e.kind === 'milestone' && !e.done && e.date >= from && e.date <= to) out.push({ key: 'm' + e.id, id: e.id, title: e.title, date: e.date, color: '#3ccf91', kind: 'linked', recurring: false, href: `/projects/${e.projectId}`, tag: 'milestone' });
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? ''));
  }, [from, to]);
}

export default function Calendar() {
  const [params, setParams] = useSearchParams();
  const today = useToday();
  const s = useSettings();
  const ws = (s?.weekStartsOn ?? 1) as 0 | 1;
  const [view, setView] = useState<View>('month');
  const [cursor, setCursor] = useState(() => parseISO(params.get('date') ?? today));
  const [editEvent, setEditEvent] = useState<CalEvent | null>(null);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [newAt, setNewAt] = useState<{ date: string; start?: string } | null>(null);
  const [notif, setNotif] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));
  const openId = params.get('open');
  const openQuick = useUI((u) => u.openQuickAdd);

  const range = useMemo(() => {
    if (view === 'month') return [startOfWeek(startOfMonth(cursor), { weekStartsOn: ws }), endOfWeek(endOfMonth(cursor), { weekStartsOn: ws })];
    if (view === 'week') return [startOfWeek(cursor, { weekStartsOn: ws }), endOfWeek(cursor, { weekStartsOn: ws })];
    if (view === 'day') return [cursor, cursor];
    if (view === 'year') return [startOfYear(cursor), addDays(addYears(startOfYear(cursor), 1), -1)];
    return [cursor, addDays(cursor, 60)];
  }, [view, cursor, ws]);
  const from = dayKey(range[0]);
  const to = dayKey(range[1]);
  const items = useItems(from, to);
  const openFromUrl = useLiveQuery(async () => (openId ? db.events.get(openId) : undefined), [openId]);
  const shownEvent = editEvent ?? (openFromUrl && !openFromUrl.deletedAt ? openFromUrl : null);

  const step = (dir: number) => setCursor((c) => (view === 'month' ? addMonths(c, dir) : view === 'week' ? addWeeks(c, dir) : view === 'day' ? addDays(c, dir) : view === 'year' ? addYears(c, dir) : addDays(c, dir * 30)));
  const title = view === 'month' ? format(cursor, 'MMMM yyyy') : view === 'week' ? `${format(range[0], 'd MMM')} – ${format(range[1], 'd MMM yyyy')}` : view === 'day' ? format(cursor, 'EEEE, d MMMM yyyy') : view === 'year' ? format(cursor, 'yyyy') : `From ${format(cursor, 'd MMM')}`;
  const navigate = useNavigate();
  const openItem = (i: Item) => (i.href ? navigate(i.href) : i.ev ? setEditEvent(i.ev) : i.task && setEditTask(i.task));

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }));
  const onDragEnd = async (e: DragEndEvent) => {
    const it = (items ?? []).find((x) => x.key === e.active.id);
    if (!it || !e.over) return;
    const [date, slot] = String(e.over.id).split('|');
    if (it.kind === 'linked') return;
    if (it.recurring) return toast.message('Recurring events: open the event to change the series start.');
    if (it.kind === 'event' && it.ev) {
      const patch: Partial<CalEvent> = { date };
      if (slot && it.ev.start) {
        const dur = it.ev.end ? toMin(it.ev.end) - toMin(it.ev.start) : 60;
        patch.start = slot;
        patch.end = fromMin(Math.min(1439, toMin(slot) + dur));
      }
      await repos.events.update(it.id, patch);
    } else if (it.task) {
      if (it.task.blockStart && it.task.plannedFor) await repos.tasks.update(it.id, { plannedFor: date, ...(slot ? { blockStart: slot } : {}) });
      else await repos.tasks.update(it.id, { dueDate: date });
    }
    toast.success(`Moved to ${format(parseISO(date), 'EEE d MMM')}${slot ? ` ${slot}` : ''}`);
  };

  return (
    <>
      <PageHeader
        eyebrow="Present · Future"
        title="Calendar"
        icon={CalendarDays}
        actions={
          <>
            {notif !== 'unsupported' && (
              <Button variant="ghost" size="sm" icon={notif === 'granted' ? Bell : BellOff} onClick={async () => {
                if (notif === 'granted') return toast('Reminders notify you 10 minutes before, while LIFE OS is open.');
                const p = await Notification.requestPermission();
                setNotif(p);
                toast[p === 'granted' ? 'success' : 'message'](p === 'granted' ? 'Notifications enabled' : 'Notifications were not allowed');
              }}>{notif === 'granted' ? 'Notifications on' : 'Enable notifications'}</Button>
            )}
            <Button variant="primary" icon={Plus} onClick={() => openQuick('event', { date: dayKey(cursor) })}>Event</Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-line bg-s1">
          <Button variant="ghost" size="icon" icon={ChevronLeft} onClick={() => step(-1)} aria-label="Previous" />
          <Button variant="ghost" size="sm" onClick={() => setCursor(parseISO(today))}>Today</Button>
          <Button variant="ghost" size="icon" icon={ChevronRight} onClick={() => step(1)} aria-label="Next" />
        </div>
        <div className="text-[16px] font-semibold">{title}</div>
        <div className="flex-1" />
        <Segmented layoutId="cal-view" value={view} onChange={setView} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }, { value: 'agenda', label: 'Agenda' }]} />
      </div>

      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <AnimatePresence mode="wait">
          <motion.div key={view + from} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.22 }}>
            {view === 'month' && <MonthView start={range[0]} end={range[1]} cursor={cursor} today={today} items={items ?? []} onOpen={openItem} onDay={(d) => { setCursor(parseISO(d)); setView('day'); }} onNew={(d) => setNewAt({ date: d })} />}
            {(view === 'week' || view === 'day') && <TimeGrid days={eachDayOfInterval({ start: range[0], end: range[1] }).map(dayKey)} today={today} items={items ?? []} onOpen={openItem} onNew={(date, start) => setNewAt({ date, start })} startHour={s?.dayStartHour ?? 6} endHour={s?.dayEndHour ?? 24} />}
            {view === 'year' && <YearView year={cursor} items={items ?? []} today={today} onDay={(d) => { setCursor(parseISO(d)); setView('day'); }} ws={ws} />}
            {view === 'agenda' && <AgendaView items={items ?? []} today={today} onOpen={openItem} />}
          </motion.div>
        </AnimatePresence>
      </DndContext>

      <Modal open={!!shownEvent} onClose={() => { setEditEvent(null); if (openId) setParams((p) => { p.delete('open'); return p; }, { replace: true }); }} title="Edit event">
        {shownEvent && <EventForm key={shownEvent.id} event={shownEvent} onDone={() => { setEditEvent(null); setParams((p) => { p.delete('open'); return p; }, { replace: true }); }} />}
      </Modal>
      <Modal open={!!editTask} onClose={() => setEditTask(null)} title="Edit task" size="lg">{editTask && <TaskForm key={editTask.id} task={editTask} onDone={() => setEditTask(null)} />}</Modal>
      <Modal open={!!newAt} onClose={() => setNewAt(null)} title="New event">{newAt && <EventForm defaults={{ date: newAt.date, start: newAt.start ?? null, end: newAt.start ? fromMin(Math.min(1439, toMin(newAt.start) + 60)) : null }} onDone={() => setNewAt(null)} />}</Modal>
    </>
  );
}

function Chip({ it, onOpen, compact }: { it: Item; onOpen: (i: Item) => void; compact?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: it.key, disabled: it.recurring || it.kind === 'linked' });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} onClick={(e) => { e.stopPropagation(); onOpen(it); }}
      className={cn('flex cursor-pointer touch-none items-center gap-1 truncate rounded px-1.5 py-[2px] text-[11.5px] hover:brightness-125', isDragging && 'opacity-40', it.task?.status === 'done' && 'line-through opacity-60')}
      style={{ background: `color-mix(in oklab, ${it.color} 20%, transparent)`, color: `color-mix(in oklab, ${it.color} 70%, var(--fg))` }}>
      {it.kind === 'task' ? <SquareCheck size={10} className="shrink-0" /> : it.recurring ? <Repeat size={10} className="shrink-0" /> : null}
      {!compact && it.start && <span className="num opacity-70">{it.start}</span>}
      <span className="truncate">{it.title}</span>
    </div>
  );
}

function DayCell({ d, children, className, onClick }: { d: string; children: React.ReactNode; className?: string; onClick?: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: d });
  return <div ref={setNodeRef} onClick={onClick} className={cn(className, isOver && 'bg-accent/10 ring-1 ring-accent/40 ring-inset')}>{children}</div>;
}

function MonthView({ start, end, cursor, today, items, onOpen, onDay, onNew }: { start: Date; end: Date; cursor: Date; today: string; items: Item[]; onOpen: (i: Item) => void; onDay: (d: string) => void; onNew: (d: string) => void }) {
  const days = eachDayOfInterval({ start, end });
  const by: Record<string, Item[]> = {};
  for (const i of items) (by[i.date] ??= []).push(i);
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-line">{days.slice(0, 7).map((d) => <div key={d.toISOString()} className="py-2 text-center text-[11px] font-semibold tracking-wider text-subtle uppercase">{format(d, 'EEE')}</div>)}</div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const k = dayKey(d);
          const list = by[k] ?? [];
          return (
            <DayCell key={k} d={k} onClick={() => onNew(k)} className={cn('group min-h-[92px] cursor-pointer border-r border-b border-line p-1.5 transition-colors hover:bg-s2/50 md:min-h-[112px] [&:nth-child(7n)]:border-r-0', !isSameMonth(d, cursor) && 'bg-bg/40')}>
              <div className="mb-1 flex items-center justify-between">
                <button onClick={(e) => { e.stopPropagation(); onDay(k); }} className={cn('grid h-6 min-w-6 place-items-center rounded-full px-1 text-[12px]', k === today ? 'accent-gradient font-semibold text-white' : isSameMonth(d, cursor) ? 'text-muted hover:bg-s3' : 'text-subtle/60')}>{format(d, 'd')}</button>
                <Plus size={12} className="text-subtle opacity-0 group-hover:opacity-100" />
              </div>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((i) => <Chip key={i.key} it={i} onOpen={onOpen} />)}
                {list.length > 3 && <button onClick={(e) => { e.stopPropagation(); onDay(k); }} className="px-1.5 text-[11px] text-subtle hover:text-fg">+{list.length - 3} more</button>}
              </div>
            </DayCell>
          );
        })}
      </div>
    </div>
  );
}

const HOUR = 48;
function Slot({ id }: { id: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <div ref={setNodeRef} className={cn('border-t border-line', isOver && 'bg-accent/15')} style={{ height: HOUR }} />;
}

function TimeGrid({ days, today, items, onOpen, onNew, startHour, endHour }: { days: string[]; today: string; items: Item[]; onOpen: (i: Item) => void; onNew: (d: string, start: string) => void; startHour: number; endHour: number }) {
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  return (
    <div className="card overflow-hidden">
      <div className="flex border-b border-line pl-12">
        {days.map((d) => {
          const allDay = items.filter((i) => i.date === d && !i.start);
          return (
            <DayCell key={d} d={d} className="min-w-0 flex-1 border-l border-line p-1.5">
              <div className={cn('mb-1 text-center text-[12px]', d === today ? 'font-semibold text-accent' : 'text-muted')}>{format(parseISO(d), days.length === 1 ? 'EEEE d MMM' : 'EEE d')}</div>
              <div className="space-y-0.5">{allDay.map((i) => <Chip key={i.key} it={i} onOpen={onOpen} compact />)}</div>
            </DayCell>
          );
        })}
      </div>
      <div className="relative flex max-h-[68vh] overflow-y-auto">
        <div className="w-12 shrink-0">{hours.map((h) => <div key={h} className="num relative text-right text-[10.5px] text-subtle" style={{ height: HOUR }}><span className="absolute -top-1.5 right-1.5">{String(h % 24).padStart(2, '0')}:00</span></div>)}</div>
        {days.map((d) => (
          <div key={d} className="relative min-w-0 flex-1 border-l border-line" onClick={(e) => {
            const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
            const m = startHour * 60 + Math.floor(((e.clientY - rect.top) / HOUR) * 2) * 30;
            onNew(d, fromMin(Math.max(0, Math.min(1410, m))));
          }}>
            {hours.map((h) => <Slot key={h} id={`${d}|${String(h).padStart(2, '0')}:00`} />)}
            {items.filter((i) => i.date === d && i.start).map((i) => {
              const s = toMin(i.start!);
              const e = i.end ? toMin(i.end) : s + 60;
              return (
                <div key={i.key} className="absolute inset-x-1" style={{ top: ((s - startHour * 60) / 60) * HOUR, height: Math.max(20, ((e - s) / 60) * HOUR - 2) }}>
                  <DraggableBlock it={i} onOpen={onOpen} />
                </div>
              );
            })}
            {d === today && <NowLine startHour={startHour} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function DraggableBlock({ it, onOpen }: { it: Item; onOpen: (i: Item) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: it.key, disabled: it.recurring || it.kind === 'linked' });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} onClick={(e) => { e.stopPropagation(); onOpen(it); }} className={cn('h-full cursor-pointer touch-none overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-[11.5px]', isDragging && 'opacity-40')} style={{ borderColor: it.color, background: `color-mix(in oklab, ${it.color} 18%, var(--surface-2))` }}>
      <div className={cn('truncate font-medium', it.task?.status === 'done' && 'line-through opacity-60')}>{it.title}</div>
      <div className="num text-[10.5px] text-muted">{it.start}{it.end && `–${it.end}`}</div>
    </div>
  );
}

function NowLine({ startHour }: { startHour: number }) {
  const n = new Date();
  const m = n.getHours() * 60 + n.getMinutes() - startHour * 60;
  if (m < 0) return null;
  return <div className="pointer-events-none absolute inset-x-0 z-10 h-px bg-danger" style={{ top: (m / 60) * HOUR }}><span className="absolute -top-1 -left-1 h-2 w-2 rounded-full bg-danger" /></div>;
}

function YearView({ year, items, today, onDay, ws }: { year: Date; items: Item[]; today: string; onDay: (d: string) => void; ws: 0 | 1 }) {
  const count: Record<string, number> = {};
  for (const i of items) count[i.date] = (count[i.date] ?? 0) + 1;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, m) => {
        const month = addMonths(startOfYear(year), m);
        const days = eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: ws }), end: endOfWeek(endOfMonth(month), { weekStartsOn: ws }) });
        return (
          <div key={m} className="card p-3">
            <div className="mb-2 text-[13px] font-semibold">{format(month, 'MMMM')}</div>
            <div className="grid grid-cols-7 gap-0.5">
              {days.map((d) => {
                const k = dayKey(d);
                const n = count[k] ?? 0;
                const inM = isSameMonth(d, month);
                return (
                  <button key={k} onClick={() => onDay(k)} disabled={!inM} className={cn('relative grid h-7 place-items-center rounded text-[11px]', !inM && 'invisible', k === today ? 'accent-gradient font-semibold text-white' : 'text-muted hover:bg-s3')}>
                    {format(d, 'd')}
                    {n > 0 && k !== today && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-accent" style={{ opacity: Math.min(1, 0.4 + n * 0.2) }} />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AgendaView({ items, today, onOpen }: { items: Item[]; today: string; onOpen: (i: Item) => void }) {
  const by: [string, Item[]][] = [];
  for (const i of items) {
    const last = by[by.length - 1];
    if (last && last[0] === i.date) last[1].push(i);
    else by.push([i.date, [i]]);
  }
  if (!by.length) return <div className="card"><EmptyState icon={CalendarDays} title="Nothing in the next 60 days" /></div>;
  return (
    <div className="space-y-3">
      {by.map(([d, list]) => (
        <div key={d} className="card flex gap-4 p-3.5">
          <div className="w-14 shrink-0 text-center">
            <div className={cn('text-[22px] leading-none font-semibold', d === today && 'text-accent')}>{format(parseISO(d), 'd')}</div>
            <div className="mt-1 text-[11px] text-subtle uppercase">{format(parseISO(d), 'EEE MMM')}</div>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            {list.map((i) => (
              <button key={i.key} onClick={() => onOpen(i)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1 text-left text-[13.5px] hover:bg-s2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: i.color }} />
                <span className="num w-20 shrink-0 text-[12px] text-subtle">{i.start ? `${i.start}${i.end ? '–' + i.end : ''}` : 'All day'}</span>
                <span className={cn('truncate', i.task?.status === 'done' && 'text-subtle line-through')}>{i.title}</span>
                {i.kind === 'task' && <Badge>task</Badge>}
                {i.tag && <Badge>{i.tag}</Badge>}
                {i.ev && i.ev.kind !== 'event' && <Badge>{i.ev.kind}</Badge>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

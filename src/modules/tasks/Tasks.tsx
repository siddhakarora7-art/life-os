import { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { format, parseISO, differenceInCalendarDays } from 'date-fns';
import { DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { SquareCheck, List, Kanban, CalendarRange, Plus, Search, Repeat, ListTodo, Target, Rocket } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repos } from '@/db/repo';
import { PRIORITY, TASK_STATUS, TASK_STATUS_LABEL, type Task } from '@/db/schema';
import { Badge, Button, Checkbox, EmptyState, Input, Modal, PageHeader, Segmented, Select, PRIORITY_COLOR } from '@/design/ui';
import { TaskForm } from '@/modules/forms';
import { setTaskDone } from '@/services/actions';
import { parseTaskInput } from '@/lib/parse';
import { cn, dayKey, minutesToLabel } from '@/lib/utils';
import { toast } from 'sonner';

type View = 'list' | 'kanban' | 'dates';
type Sort = 'due' | 'priority' | 'created' | 'title';
const PRANK: Record<Task['priority'], number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

const load = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem('lifeos.tasks.' + k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const store = (k: string, v: unknown) => {
  try {
    localStorage.setItem('lifeos.tasks.' + k, JSON.stringify(v));
  } catch {
    /* ignore */
  }
};

export default function Tasks() {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>(() => load('view', 'list'));
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>(() => load('status', 'open'));
  const [priority, setPriority] = useState<string>('all');
  const [project, setProject] = useState<string>('all');
  const [tag, setTag] = useState<string>('all');
  const [sort, setSort] = useState<Sort>(() => load('sort', 'due'));
  const [draft, setDraft] = useState('');
  useEffect(() => { store('view', view); }, [view]);
  useEffect(() => { store('status', status); }, [status]);
  useEffect(() => { store('sort', sort); }, [sort]);

  const all = useLiveQuery(async () => alive(await db.tasks.toArray()), []);
  const projects = useLiveQuery(async () => alive(await db.projects.toArray()), []);
  const goals = useLiveQuery(async () => alive(await db.goals.toArray()), []);
  const openId = params.get('open');
  const editing = openId ? all?.find((t) => t.id === openId) : undefined;
  const close = () => setParams((p) => { p.delete('open'); return p; }, { replace: true });
  const open = (id: string) => setParams((p) => { p.set('open', id); return p; });

  const tags = useMemo(() => [...new Set((all ?? []).flatMap((t) => t.tags))].sort(), [all]);
  const filtered = useMemo(() => {
    if (!all) return [];
    const ql = q.toLowerCase();
    return all
      .filter((t) => {
        if (view !== 'kanban') {
          if (status === 'open' && ['done', 'cancelled'].includes(t.status)) return false;
          if (status !== 'open' && status !== 'all' && t.status !== status) return false;
        }
        if (priority !== 'all' && t.priority !== priority) return false;
        if (project !== 'all' && t.projectId !== project) return false;
        if (tag !== 'all' && !t.tags.includes(tag)) return false;
        if (ql && !`${t.title} ${t.description} ${t.notes} ${t.tags.join(' ')} ${t.category}`.toLowerCase().includes(ql)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sort === 'priority') return PRANK[a.priority] - PRANK[b.priority] || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9');
        if (sort === 'created') return b.createdAt - a.createdAt;
        if (sort === 'title') return a.title.localeCompare(b.title);
        return (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || PRANK[a.priority] - PRANK[b.priority];
      });
  }, [all, q, status, priority, project, tag, sort, view]);

  const quickAdd = async () => {
    const text = draft;
    if (!text.trim()) return;
    const p = parseTaskInput(text);
    if (!p.title) return;
    setDraft(''); // clear synchronously so rapid entry never merges into the previous task
    await repos.tasks.create({ title: p.title, tags: p.tags, priority: p.priority, dueDate: p.dueDate, projectId: project !== 'all' ? project : null });
    toast.success('Task added');
  };

  const pmap = Object.fromEntries((projects ?? []).map((p) => [p.id, p]));
  const gmap = Object.fromEntries((goals ?? []).map((g) => [g.id, g]));
  const counts = { open: all?.filter((t) => !['done', 'cancelled'].includes(t.status)).length ?? 0, done: all?.filter((t) => t.status === 'done').length ?? 0 };

  return (
    <>
      <PageHeader
        eyebrow="Present"
        title="Tasks"
        icon={SquareCheck}
        description={all ? `${counts.open} open · ${counts.done} completed` : ' '}
        actions={
          <Segmented layoutId="task-view" value={view} onChange={setView} options={[{ value: 'list', label: 'List', icon: List }, { value: 'kanban', label: 'Board', icon: Kanban }, { value: 'dates', label: 'By date', icon: CalendarRange }]} />
        }
      />

      <div className="card mb-3 flex items-center gap-2 px-3 py-1.5">
        <Plus size={16} className="text-accent" />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && quickAdd()}
          placeholder='Add a task… try "Submit CLA report fri !high #uni"'
          className="h-9 flex-1 bg-transparent text-[14px] outline-none placeholder:text-subtle"
          aria-label="Quick add task"
        />
        {draft && <Button size="sm" variant="primary" onClick={quickAdd}>Add</Button>}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tasks" className="pl-8" />
        </div>
        {view !== 'kanban' && (
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto" aria-label="Status filter">
            <option value="open">Open</option>
            <option value="all">All statuses</option>
            {TASK_STATUS.map((s) => <option key={s} value={s}>{TASK_STATUS_LABEL[s]}</option>)}
          </Select>
        )}
        <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-auto" aria-label="Priority filter">
          <option value="all">Any priority</option>
          {PRIORITY.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
        </Select>
        <Select value={project} onChange={(e) => setProject(e.target.value)} className="w-auto" aria-label="Project filter">
          <option value="all">All projects</option>
          {projects?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        {tags.length > 0 && (
          <Select value={tag} onChange={(e) => setTag(e.target.value)} className="w-auto" aria-label="Tag filter">
            <option value="all">Any tag</option>
            {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
          </Select>
        )}
        <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="w-auto" aria-label="Sort">
          <option value="due">Sort: due date</option>
          <option value="priority">Sort: priority</option>
          <option value="created">Sort: newest</option>
          <option value="title">Sort: title</option>
        </Select>
      </div>

      {all && all.length === 0 ? (
        <div className="card"><EmptyState icon={ListTodo} title="No tasks yet" body="Use the bar above, press N anywhere, or ⌘K → New task." /></div>
      ) : view === 'list' ? (
        <ListView tasks={filtered} onOpen={open} pmap={pmap} gmap={gmap} />
      ) : view === 'kanban' ? (
        <KanbanView tasks={filtered} onOpen={open} pmap={pmap} />
      ) : (
        <DatesView tasks={filtered} onOpen={open} pmap={pmap} gmap={gmap} />
      )}

      <Modal open={!!editing} onClose={close} title="Edit task" size="lg">
        {editing && <TaskForm key={editing.id} task={editing} onDone={close} />}
      </Modal>
    </>
  );
}

type Maps = { pmap: Record<string, { name: string; color: string }>; gmap?: Record<string, { title: string }> };

export function TaskRow({ t, onOpen, pmap, gmap }: { t: Task; onOpen: (id: string) => void } & Maps) {
  const today = dayKey();
  const overdue = t.dueDate && t.dueDate < today && t.status !== 'done';
  const subDone = t.subtasks.filter((s) => s.done).length;
  return (
    <motion.div layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}
      className="group flex cursor-pointer items-center gap-3 border-b border-line px-3 py-2.5 last:border-0 hover:bg-s2" onClick={() => onOpen(t.id)}>
      <Checkbox checked={t.status === 'done'} onChange={(v) => setTaskDone(t, v)} label={`Complete ${t.title}`} />
      <div className="min-w-0 flex-1">
        <div className={cn('truncate text-[14px]', t.status === 'done' && 'text-subtle line-through')}>{t.title}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-subtle">
          {t.status !== 'todo' && t.status !== 'done' && <Badge>{TASK_STATUS_LABEL[t.status]}</Badge>}
          {t.projectId && pmap[t.projectId] && <span className="flex items-center gap-1"><Rocket size={11} style={{ color: pmap[t.projectId].color }} />{pmap[t.projectId].name}</span>}
          {t.goalId && gmap?.[t.goalId] && <span className="flex items-center gap-1"><Target size={11} />{gmap[t.goalId].title}</span>}
          {t.subtasks.length > 0 && <span>{subDone}/{t.subtasks.length} subtasks</span>}
          {t.recurrence !== 'none' && <Repeat size={11} />}
          {t.estimateMin ? <span>{minutesToLabel(t.estimateMin)}</span> : null}
          {t.tags.map((x) => <span key={x}>#{x}</span>)}
        </div>
      </div>
      {t.priority !== 'none' && <Badge color={PRIORITY_COLOR[t.priority]}>{t.priority}</Badge>}
      {t.dueDate && (
        <span className={cn('num shrink-0 text-[12px]', overdue ? 'text-danger' : 'text-muted')}>
          {t.dueDate === today ? 'Today' : format(parseISO(t.dueDate), 'd MMM')}
        </span>
      )}
    </motion.div>
  );
}

function ListView({ tasks, onOpen, pmap, gmap }: { tasks: Task[]; onOpen: (id: string) => void } & Maps) {
  if (!tasks.length) return <div className="card"><EmptyState icon={Search} title="No tasks match these filters" /></div>;
  return (
    <div className="card overflow-hidden">
      <AnimatePresence initial={false}>{tasks.map((t) => <TaskRow key={t.id} t={t} onOpen={onOpen} pmap={pmap} gmap={gmap} />)}</AnimatePresence>
    </div>
  );
}

function DatesView({ tasks, onOpen, pmap, gmap }: { tasks: Task[]; onOpen: (id: string) => void } & Maps) {
  const today = dayKey();
  const groups = useMemo(() => {
    const g: Record<string, Task[]> = {};
    for (const t of tasks) {
      const k = !t.dueDate ? 'none' : t.dueDate < today && t.status !== 'done' ? 'overdue' : t.dueDate;
      (g[k] ??= []).push(t);
    }
    return Object.entries(g).sort(([a], [b]) => (a === 'overdue' ? -1 : b === 'overdue' ? 1 : a === 'none' ? 1 : b === 'none' ? -1 : a.localeCompare(b)));
  }, [tasks, today]);
  if (!tasks.length) return <div className="card"><EmptyState icon={Search} title="No tasks match these filters" /></div>;
  return (
    <div className="space-y-4">
      {groups.map(([k, list]) => {
        const label = k === 'overdue' ? 'Overdue' : k === 'none' ? 'No date' : k === today ? 'Today' : differenceInCalendarDays(parseISO(k), new Date()) === 1 ? 'Tomorrow' : format(parseISO(k), 'EEEE, d MMMM');
        return (
          <div key={k}>
            <div className={cn('eyebrow mb-2 px-1', k === 'overdue' && 'text-danger')}>{label} · {list.length}</div>
            <div className="card overflow-hidden">{list.map((t) => <TaskRow key={t.id} t={t} onOpen={onOpen} pmap={pmap} gmap={gmap} />)}</div>
          </div>
        );
      })}
    </div>
  );
}

const COLS: Task['status'][] = ['backlog', 'todo', 'in_progress', 'waiting', 'done'];
export function KanbanView({ tasks, onOpen, pmap }: { tasks: Task[]; onOpen: (id: string) => void } & Maps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }));
  const [active, setActive] = useState<Task | null>(null);
  const onStart = (e: DragStartEvent) => setActive(tasks.find((t) => t.id === e.active.id) ?? null);
  const onEnd = async (e: DragEndEvent) => {
    setActive(null);
    const t = tasks.find((x) => x.id === e.active.id);
    const to = e.over?.id as Task['status'] | undefined;
    if (!t || !to || t.status === to) return;
    if (to === 'done') await setTaskDone(t, true);
    else if (t.status === 'done') {
      await setTaskDone(t, false);
      await repos.tasks.update(t.id, { status: to });
    } else await repos.tasks.update(t.id, { status: to });
  };
  return (
    <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setActive(null)}>
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
        {COLS.map((c) => <Column key={c} status={c} tasks={tasks.filter((t) => t.status === c)} onOpen={onOpen} pmap={pmap} />)}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.22,1,0.36,1)' }}>{active ? <KCard t={active} pmap={pmap} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({ status, tasks, onOpen, pmap }: { status: Task['status']; tasks: Task[]; onOpen: (id: string) => void } & Maps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div ref={setNodeRef} className={cn('flex w-[272px] shrink-0 flex-col rounded-xl border bg-s1/60 p-2 transition-colors', isOver ? 'border-accent/50 bg-accent/5' : 'border-line')}>
      <div className="mb-2 flex items-center justify-between px-1.5 pt-1">
        <span className="text-[12.5px] font-semibold text-muted">{TASK_STATUS_LABEL[status]}</span>
        <span className="num text-[11.5px] text-subtle">{tasks.length}</span>
      </div>
      <div className="flex min-h-24 flex-col gap-1.5">
        {tasks.map((t) => <Draggable key={t.id} t={t} onOpen={onOpen} pmap={pmap} />)}
      </div>
    </div>
  );
}

function Draggable({ t, onOpen, pmap }: { t: Task; onOpen: (id: string) => void } & Maps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.id });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} onClick={() => onOpen(t.id)} className={cn('touch-none', isDragging && 'opacity-30')}>
      <KCard t={t} pmap={pmap} />
    </div>
  );
}

function KCard({ t, pmap, overlay }: { t: Task; overlay?: boolean } & Maps) {
  return (
    <div className={cn('cursor-grab rounded-lg border border-line bg-s2 p-2.5 text-[13px] hover:border-line-strong active:cursor-grabbing', overlay && 'rotate-2 border-accent/40 shadow-2xl')}>
      <div className={cn('mb-1.5', t.status === 'done' && 'text-subtle line-through')}>{t.title}</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {t.priority !== 'none' && <Badge color={PRIORITY_COLOR[t.priority]}>{t.priority}</Badge>}
        {t.dueDate && <Badge>{format(parseISO(t.dueDate), 'd MMM')}</Badge>}
        {t.projectId && pmap[t.projectId] && <Badge color={pmap[t.projectId].color}>{pmap[t.projectId].name}</Badge>}
      </div>
    </div>
  );
}

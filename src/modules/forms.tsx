import { useState, type FormEvent, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { Plus, Trash, X } from 'lucide-react';
import { db } from '@/db/db';
import { repos, ValidationError, alive } from '@/db/repo';
import {
  EVENT_KIND, GOAL_CATEGORY, GOAL_HORIZON, HORIZON_LABEL, JOURNAL_KIND, JOURNAL_KIND_LABEL, PRIORITY, RECURRENCE, TASK_STATUS, TASK_STATUS_LABEL, TIMELINE_CATEGORY,
  type CalEvent, type Goal, type Habit, type JournalEntry, type Task, type TimelineEntry,
} from '@/db/schema';
import { Button, Field, Input, Select, TagInput, Textarea, confirm } from '@/design/ui';
import { award } from '@/services/xp';
import { refreshGoalProgress } from '@/services/actions';
import { parseTaskInput } from '@/lib/parse';
import { dayKey, uid, cn } from '@/lib/utils';

type Errors = Record<string, string>;

function useForm<T extends object>(initial: T) {
  const [v, setV] = useState<T>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof T>(k: K, val: T[K]) => setV((p) => ({ ...p, [k]: val }));
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErrors({});
    try {
      await fn();
      return true;
    } catch (e) {
      if (e instanceof ValidationError) {
        const errs: Errors = {};
        for (const i of e.issues) errs[i.path || '_'] = i.message;
        setErrors(errs);
      } else toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { v, set, setV, errors, busy, run };
}

const nn = (s: string | null | undefined) => (s ? s : null);
const num = (s: string) => (s === '' ? null : Math.max(0, Math.round(Number(s))));

function FormShell({ onSubmit, children, footer }: { onSubmit: () => void; children: ReactNode; footer: ReactNode }) {
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onSubmit();
        }
      }}
      className="flex flex-col gap-3.5"
    >
      {children}
      <div className="-mx-5 -mb-4 mt-2 flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
    </form>
  );
}

function DeleteButton({ label, onDelete }: { label: string; onDelete: () => Promise<void> }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      icon={Trash}
      className="mr-auto text-danger hover:text-danger"
      onClick={async () => {
        if (await confirm({ title: `Move ${label} to Trash?`, message: 'You can restore it from Settings → Trash.', confirmLabel: 'Move to Trash', danger: true })) await onDelete();
      }}
    >
      Delete
    </Button>
  );
}

function useLinkOptions() {
  return useLiveQuery(async () => ({
    goals: alive(await db.goals.toArray()).filter((g) => g.status === 'active'),
    projects: alive(await db.projects.toArray()),
  }), []);
}

/* ───────────────────────── Task ───────────────────────── */
export function TaskForm({ task, defaults, onDone }: { task?: Task; defaults?: Partial<Task>; onDone: () => void }) {
  const links = useLinkOptions();
  const f = useForm({
    title: task?.title ?? (defaults?.title as string) ?? '',
    description: task?.description ?? '',
    status: task?.status ?? defaults?.status ?? 'todo',
    priority: task?.priority ?? defaults?.priority ?? 'none',
    category: task?.category ?? '',
    tags: task?.tags ?? [],
    dueDate: task?.dueDate ?? defaults?.dueDate ?? '',
    startDate: task?.startDate ?? '',
    plannedFor: task?.plannedFor ?? defaults?.plannedFor ?? '',
    blockStart: task?.blockStart ?? defaults?.blockStart ?? '',
    estimateMin: task?.estimateMin?.toString() ?? '',
    actualMin: task?.actualMin?.toString() ?? '',
    recurrence: task?.recurrence ?? 'none',
    goalId: task?.goalId ?? defaults?.goalId ?? '',
    projectId: task?.projectId ?? defaults?.projectId ?? '',
    notes: task?.notes ?? '',
    subtasks: task?.subtasks ?? [],
  });
  const [sub, setSub] = useState('');
  const { v, set } = f;

  const submit = () =>
    f.run(async () => {
      // Natural-language shortcuts only on create: "Call mom tomorrow !high #family"
      let { title, tags, priority, dueDate } = { title: v.title, tags: v.tags, priority: v.priority, dueDate: v.dueDate || null };
      if (!task) {
        const p = parseTaskInput(v.title);
        title = p.title || v.title;
        tags = [...new Set([...v.tags, ...p.tags])];
        if (p.priority !== 'none' && priority === 'none') priority = p.priority;
        if (p.dueDate && !dueDate) dueDate = p.dueDate;
      }
      const data = {
        title, tags, priority, dueDate,
        description: v.description, status: v.status, category: v.category,
        startDate: nn(v.startDate), plannedFor: nn(v.plannedFor), blockStart: nn(v.blockStart),
        estimateMin: num(v.estimateMin), actualMin: num(v.actualMin), recurrence: v.recurrence,
        goalId: nn(v.goalId), projectId: nn(v.projectId), notes: v.notes, subtasks: v.subtasks,
        completedAt: v.status === 'done' ? task?.completedAt ?? Date.now() : null,
      };
      const saved = task ? await repos.tasks.update(task.id, data) : await repos.tasks.create(data);
      if (saved.status === 'done' && task?.status !== 'done') await award(saved.priority === 'high' || saved.priority === 'urgent' ? 'taskHigh' : 'task', saved.id, saved.title);
      if (saved.goalId) await refreshGoalProgress(saved.goalId);
      if (task?.goalId && task.goalId !== saved.goalId) await refreshGoalProgress(task.goalId);
      toast.success(task ? 'Task updated' : 'Task added');
      onDone();
    });

  return (
    <FormShell
      onSubmit={submit}
      footer={
        <>
          {task && <DeleteButton label="task" onDelete={async () => { await repos.tasks.remove(task.id); toast('Task moved to Trash'); onDone(); }} />}
          <span className="hidden text-[11.5px] text-subtle sm:block">⌘↵ to save</span>
          <Button type="submit" variant="primary" disabled={f.busy}>{task ? 'Save' : 'Add task'}</Button>
        </>
      }
    >
      <Field label="Title" error={f.errors.title} hint={!task ? 'Tip: "Review deck tomorrow !high #startup"' : undefined}>
        <Input autoFocus value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="What needs doing?" />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Status">
          <Select value={v.status} onChange={(e) => set('status', e.target.value as Task['status'])}>
            {TASK_STATUS.map((s) => <option key={s} value={s}>{TASK_STATUS_LABEL[s]}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={v.priority} onChange={(e) => set('priority', e.target.value as Task['priority'])}>
            {PRIORITY.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
          </Select>
        </Field>
        <Field label="Due date" error={f.errors.dueDate}>
          <Input type="date" value={v.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
        </Field>
        <Field label="Planned for (My Day)">
          <Input type="date" value={v.plannedFor} onChange={(e) => set('plannedFor', e.target.value)} />
        </Field>
        <Field label="Time block start">
          <Input type="time" value={v.blockStart} onChange={(e) => set('blockStart', e.target.value)} />
        </Field>
        <Field label="Start date">
          <Input type="date" value={v.startDate} onChange={(e) => set('startDate', e.target.value)} />
        </Field>
        <Field label="Estimate (min)">
          <Input type="number" min={0} value={v.estimateMin} onChange={(e) => set('estimateMin', e.target.value)} />
        </Field>
        <Field label="Actual (min)">
          <Input type="number" min={0} value={v.actualMin} onChange={(e) => set('actualMin', e.target.value)} />
        </Field>
        <Field label="Repeat">
          <Select value={v.recurrence} onChange={(e) => set('recurrence', e.target.value as Task['recurrence'])}>
            {RECURRENCE.map((r) => <option key={r} value={r}>{r === 'none' ? 'Never' : r[0].toUpperCase() + r.slice(1)}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Category">
          <Input value={v.category} onChange={(e) => set('category', e.target.value)} placeholder="e.g. University" />
        </Field>
        <Field label="Linked goal">
          <Select value={v.goalId} onChange={(e) => set('goalId', e.target.value)}>
            <option value="">None</option>
            {links?.goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </Select>
        </Field>
        <Field label="Linked project">
          <Select value={v.projectId} onChange={(e) => set('projectId', e.target.value)}>
            <option value="">None</option>
            {links?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Tags">
        <TagInput value={v.tags} onChange={(t) => set('tags', t)} />
      </Field>
      <Field label="Description">
        <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={2} />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-muted">Subtasks</span>
        {v.subtasks.map((s) => (
          <div key={s.id} className="flex items-center gap-2">
            <input type="checkbox" checked={s.done} onChange={() => set('subtasks', v.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))} className="accent-[var(--accent)]" />
            <span className={cn('flex-1 text-[13.5px]', s.done && 'text-subtle line-through')}>{s.title}</span>
            <button type="button" onClick={() => set('subtasks', v.subtasks.filter((x) => x.id !== s.id))} className="text-subtle hover:text-danger" aria-label="Remove subtask"><X size={14} /></button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input value={sub} onChange={(e) => setSub(e.target.value)} placeholder="Add subtask" onKeyDown={(e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); if (sub.trim()) { set('subtasks', [...v.subtasks, { id: uid(), title: sub.trim(), done: false }]); setSub(''); } } }} />
          <Button type="button" size="icon" icon={Plus} aria-label="Add subtask" onClick={() => { if (sub.trim()) { set('subtasks', [...v.subtasks, { id: uid(), title: sub.trim(), done: false }]); setSub(''); } }} />
        </div>
      </div>
      <Field label="Notes">
        <Textarea value={v.notes} onChange={(e) => set('notes', e.target.value)} rows={2} />
      </Field>
    </FormShell>
  );
}

/* ───────────────────────── Event ───────────────────────── */
const EVENT_COLORS = ['#8b7cff', '#4f8cff', '#3ccf91', '#f5b44a', '#ff5d6c', '#4fb8ff', '#e879f9'];
export function EventForm({ event, defaults, onDone }: { event?: CalEvent; defaults?: Partial<CalEvent>; onDone: () => void }) {
  const f = useForm({
    title: event?.title ?? '',
    date: event?.date ?? defaults?.date ?? dayKey(),
    start: event?.start ?? defaults?.start ?? '',
    end: event?.end ?? defaults?.end ?? '',
    kind: event?.kind ?? defaults?.kind ?? 'event',
    category: event?.category ?? 'Personal',
    color: event?.color ?? EVENT_COLORS[0],
    recurrence: event?.recurrence ?? 'none',
    priority: event?.priority ?? 'none',
    location: event?.location ?? '',
    description: event?.description ?? '',
  });
  const { v, set } = f;
  const submit = () =>
    f.run(async () => {
      if (v.start && v.end && v.end <= v.start) throw new ValidationError([{ path: 'end', message: 'End must be after start' }]);
      const data = { ...v, start: nn(v.start), end: nn(v.end) };
      if (event) await repos.events.update(event.id, data);
      else await repos.events.create(data);
      toast.success(event ? 'Event updated' : 'Event added');
      onDone();
    });
  return (
    <FormShell
      onSubmit={submit}
      footer={
        <>
          {event && <DeleteButton label="event" onDelete={async () => { await repos.events.remove(event.id); toast('Event moved to Trash'); onDone(); }} />}
          <Button type="submit" variant="primary" disabled={f.busy}>{event ? 'Save' : 'Add event'}</Button>
        </>
      }
    >
      <Field label="Title" error={f.errors.title}>
        <Input autoFocus value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="Event name" />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Date" error={f.errors.date} className="col-span-2 sm:col-span-2">
          <Input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Start">
          <Input type="time" value={v.start} onChange={(e) => set('start', e.target.value)} />
        </Field>
        <Field label="End" error={f.errors.end}>
          <Input type="time" value={v.end} onChange={(e) => set('end', e.target.value)} />
        </Field>
        <Field label="Type">
          <Select value={v.kind} onChange={(e) => set('kind', e.target.value as CalEvent['kind'])}>
            {EVENT_KIND.map((k) => <option key={k} value={k}>{k === 'timeblock' ? 'Time block' : k[0].toUpperCase() + k.slice(1)}</option>)}
          </Select>
        </Field>
        <Field label="Repeat">
          <Select value={v.recurrence} onChange={(e) => set('recurrence', e.target.value as CalEvent['recurrence'])}>
            {RECURRENCE.map((r) => <option key={r} value={r}>{r === 'none' ? 'Never' : r[0].toUpperCase() + r.slice(1)}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={v.priority} onChange={(e) => set('priority', e.target.value as CalEvent['priority'])}>
            {PRIORITY.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
          </Select>
        </Field>
        <Field label="Category">
          <Input value={v.category} onChange={(e) => set('category', e.target.value)} />
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-muted">Colour</span>
        <div className="flex gap-2">
          {EVENT_COLORS.map((c) => (
            <button key={c} type="button" onClick={() => set('color', c)} aria-label={`Colour ${c}`} className={cn('h-6 w-6 rounded-full transition-transform', v.color === c && 'scale-110 ring-2 ring-fg/70 ring-offset-2 ring-offset-[var(--surface-1)]')} style={{ background: c }} />
          ))}
        </div>
      </div>
      <Field label="Location">
        <Input value={v.location} onChange={(e) => set('location', e.target.value)} />
      </Field>
      <Field label="Description">
        <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={2} />
      </Field>
    </FormShell>
  );
}

/* ───────────────────────── Goal ───────────────────────── */
export function GoalForm({ goal, defaults, onDone }: { goal?: Goal; defaults?: Partial<Goal>; onDone: () => void }) {
  const parents = useLiveQuery(async () => alive(await db.goals.toArray()).filter((g) => g.id !== goal?.id), [goal?.id]);
  const projects = useLiveQuery(async () => alive(await db.projects.toArray()), []);
  const f = useForm({
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    why: goal?.why ?? '',
    category: goal?.category ?? defaults?.category ?? 'Personal',
    horizon: goal?.horizon ?? defaults?.horizon ?? 'year',
    parentId: goal?.parentId ?? defaults?.parentId ?? '',
    targetDate: goal?.targetDate ?? '',
    progressMode: goal?.progressMode ?? 'milestones',
    progress: goal?.progress ?? 0,
    milestones: goal?.milestones ?? [],
    obstacles: goal?.obstacles ?? '',
    successCriteria: goal?.successCriteria ?? '',
    notes: goal?.notes ?? '',
    projectIds: goal?.projectIds ?? [],
  });
  const [ms, setMs] = useState('');
  const { v, set } = f;
  const addMs = () => {
    if (!ms.trim()) return;
    set('milestones', [...v.milestones, { id: uid(), title: ms.trim(), done: false }]);
    setMs('');
  };
  const submit = () =>
    f.run(async () => {
      const data = { ...v, parentId: nn(v.parentId), targetDate: nn(v.targetDate) };
      const saved = goal ? await repos.goals.update(goal.id, data) : await repos.goals.create(data);
      await refreshGoalProgress(saved.id);
      toast.success(goal ? 'Goal updated' : 'Goal created');
      onDone();
    });
  return (
    <FormShell
      onSubmit={submit}
      footer={
        <>
          {goal && <DeleteButton label="goal" onDelete={async () => { await repos.goals.remove(goal.id); toast('Goal moved to Trash'); onDone(); }} />}
          <Button type="submit" variant="primary" disabled={f.busy}>{goal ? 'Save' : 'Create goal'}</Button>
        </>
      }
    >
      <Field label="Goal" error={f.errors.title}>
        <Input autoFocus value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="What do you want to achieve?" />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Horizon">
          <Select value={v.horizon} onChange={(e) => set('horizon', e.target.value as Goal['horizon'])}>
            {GOAL_HORIZON.map((h) => <option key={h} value={h}>{HORIZON_LABEL[h]}</option>)}
          </Select>
        </Field>
        <Field label="Category">
          <Select value={v.category} onChange={(e) => set('category', e.target.value as Goal['category'])}>
            {GOAL_CATEGORY.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Target date">
          <Input type="date" value={v.targetDate} onChange={(e) => set('targetDate', e.target.value)} />
        </Field>
        <Field label="Parent goal">
          <Select value={v.parentId} onChange={(e) => set('parentId', e.target.value)}>
            <option value="">None (top level)</option>
            {parents?.map((g) => <option key={g.id} value={g.id}>{HORIZON_LABEL[g.horizon]} · {g.title}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Why does this matter?">
        <Textarea value={v.why} onChange={(e) => set('why', e.target.value)} rows={2} placeholder="Your reason for pursuing it" />
      </Field>
      <Field label="Description">
        <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={2} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Progress measured by">
          <Select value={v.progressMode} onChange={(e) => set('progressMode', e.target.value as Goal['progressMode'])}>
            <option value="milestones">Milestones completed</option>
            <option value="tasks">Linked tasks completed</option>
            <option value="manual">Manual percentage</option>
          </Select>
        </Field>
        {v.progressMode === 'manual' && (
          <Field label={`Progress · ${v.progress}%`}>
            <input type="range" min={0} max={100} value={v.progress} onChange={(e) => set('progress', +e.target.value)} className="mt-2 accent-[var(--accent)]" />
          </Field>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-muted">Milestones</span>
        {v.milestones.map((m) => (
          <div key={m.id} className="flex items-center gap-2 text-[13.5px]">
            <span className={cn('h-1.5 w-1.5 rounded-full', m.done ? 'bg-success' : 'bg-s4')} />
            <span className={cn('flex-1', m.done && 'text-subtle line-through')}>{m.title}</span>
            <button type="button" onClick={() => set('milestones', v.milestones.filter((x) => x.id !== m.id))} className="text-subtle hover:text-danger" aria-label="Remove milestone"><X size={14} /></button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input value={ms} onChange={(e) => setMs(e.target.value)} placeholder="Add milestone" onKeyDown={(e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); addMs(); } }} />
          <Button type="button" size="icon" icon={Plus} aria-label="Add milestone" onClick={addMs} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Success criteria">
          <Textarea value={v.successCriteria} onChange={(e) => set('successCriteria', e.target.value)} rows={2} />
        </Field>
        <Field label="Obstacles">
          <Textarea value={v.obstacles} onChange={(e) => set('obstacles', e.target.value)} rows={2} />
        </Field>
      </div>
      {projects && projects.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-muted">Linked projects</span>
          <div className="flex flex-wrap gap-1.5">
            {projects.map((p) => {
              const on = v.projectIds.includes(p.id);
              return (
                <button key={p.id} type="button" onClick={() => set('projectIds', on ? v.projectIds.filter((x) => x !== p.id) : [...v.projectIds, p.id])} className={cn('rounded-md border px-2 py-1 text-[12.5px]', on ? 'border-accent/50 bg-accent/15 text-fg' : 'border-line text-muted hover:border-line-strong')}>
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <Field label="Notes">
        <Textarea value={v.notes} onChange={(e) => set('notes', e.target.value)} rows={2} />
      </Field>
    </FormShell>
  );
}

/* ───────────────────────── Timeline ───────────────────────── */
export function TimelineForm({ entry, defaults, onDone }: { entry?: TimelineEntry; defaults?: Partial<TimelineEntry>; onDone: () => void }) {
  const f = useForm({
    title: entry?.title ?? '',
    date: entry?.date ?? defaults?.date ?? dayKey(),
    category: entry?.category ?? defaults?.category ?? 'Life event',
    description: entry?.description ?? '',
    tags: entry?.tags ?? [],
    people: entry?.people ?? [],
    location: entry?.location ?? '',
    significance: entry?.significance ?? null,
  });
  const { v, set } = f;
  const submit = () =>
    f.run(async () => {
      const saved = entry ? await repos.timeline.update(entry.id, v) : await repos.timeline.create(v);
      if (!entry) await award('timeline', saved.id, saved.title);
      toast.success(entry ? 'Entry updated' : 'Added to your timeline');
      onDone();
    });
  return (
    <FormShell
      onSubmit={submit}
      footer={
        <>
          {entry && <DeleteButton label="entry" onDelete={async () => { await repos.timeline.remove(entry.id); toast('Entry moved to Trash'); onDone(); }} />}
          <Button type="submit" variant="primary" disabled={f.busy}>{entry ? 'Save' : 'Add to timeline'}</Button>
        </>
      }
    >
      <Field label="What happened?" error={f.errors.title}>
        <Input autoFocus value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Started university" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" error={f.errors.date}>
          <Input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Category">
          <Select value={v.category} onChange={(e) => set('category', e.target.value as TimelineEntry['category'])}>
            {TIMELINE_CATEGORY.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Story">
        <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={4} placeholder="What it meant, what you learned…" />
      </Field>
      <Field label="People involved" hint="Press Enter after each name">
        <TagInput value={v.people} onChange={(p) => set('people', p)} placeholder="Add person…" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Location (optional)">
          <Input value={v.location} onChange={(e) => set('location', e.target.value)} />
        </Field>
        <Field label="Significance (optional)">
          <Select value={v.significance ?? ''} onChange={(e) => set('significance', e.target.value ? +e.target.value : null)}>
            <option value="">—</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Tags">
        <TagInput value={v.tags} onChange={(t) => set('tags', t)} />
      </Field>
    </FormShell>
  );
}

/* ───────────────────────── Habit ───────────────────────── */
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export function HabitForm({ habit, onDone }: { habit?: Habit; onDone: () => void }) {
  const f = useForm({ name: habit?.name ?? '', days: habit?.days ?? [0, 1, 2, 3, 4, 5, 6], color: habit?.color ?? EVENT_COLORS[0] });
  const { v, set } = f;
  const submit = () =>
    f.run(async () => {
      if (!v.days.length) throw new ValidationError([{ path: 'days', message: 'Pick at least one day' }]);
      if (habit) await repos.habits.update(habit.id, v);
      else await repos.habits.create({ ...v, order: Date.now() });
      toast.success(habit ? 'Habit updated' : 'Habit created');
      onDone();
    });
  return (
    <FormShell
      onSubmit={submit}
      footer={
        <>
          {habit && <DeleteButton label="habit" onDelete={async () => { await repos.habits.remove(habit.id); toast('Habit moved to Trash'); onDone(); }} />}
          <Button type="submit" variant="primary" disabled={f.busy}>{habit ? 'Save' : 'Create habit'}</Button>
        </>
      }
    >
      <Field label="Habit" error={f.errors.name}>
        <Input autoFocus value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Gym, Read 20 pages" />
      </Field>
      <Field label="Days" error={f.errors.days}>
        <div className="flex gap-1.5">
          {DOW.map((d, i) => {
            const on = v.days.includes(i);
            return (
              <button key={i} type="button" onClick={() => set('days', on ? v.days.filter((x) => x !== i) : [...v.days, i].sort())} className={cn('h-8 w-8 rounded-md border text-[12px] font-semibold', on ? 'border-accent/50 bg-accent/20 text-fg' : 'border-line text-subtle')} aria-pressed={on}>
                {d}
              </button>
            );
          })}
        </div>
      </Field>
      <div className="flex gap-2">
        {EVENT_COLORS.map((c) => (
          <button key={c} type="button" onClick={() => set('color', c)} aria-label={`Colour ${c}`} className={cn('h-6 w-6 rounded-full', v.color === c && 'ring-2 ring-fg/70 ring-offset-2 ring-offset-[var(--surface-1)]')} style={{ background: c }} />
        ))}
      </div>
    </FormShell>
  );
}

/* ───────────────────────── Capture ───────────────────────── */
export function CaptureForm({ onDone }: { onDone: () => void }) {
  const f = useForm({ text: '' });
  const submit = () =>
    f.run(async () => {
      await repos.captures.create({ text: f.v.text });
      toast.success('Captured to inbox');
      onDone();
    });
  return (
    <FormShell onSubmit={submit} footer={<><span className="mr-auto text-[11.5px] text-subtle">Organise it later from Quick Capture</span><Button type="submit" variant="primary" disabled={f.busy}>Capture</Button></>}>
      <Textarea
        autoFocus
        value={f.v.text}
        onChange={(e) => f.set('text', e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); submit(); } }}
        placeholder="Anything on your mind… (Enter to save, Shift+Enter for new line)"
        rows={4}
        className="text-[15px]"
      />
      {f.errors.text && <span className="text-[12px] text-danger">Write something first.</span>}
    </FormShell>
  );
}

/* ───────────────────────── Quick journal ───────────────────────── */
export function QuickJournalForm({ onDone }: { onDone: () => void }) {
  const f = useForm({ body: '', kind: 'daily' as JournalEntry['kind'], mood: null as number | null });
  const submit = () =>
    f.run(async () => {
      if (!f.v.body.trim()) throw new ValidationError([{ path: 'body', message: 'Write something first' }]);
      const e = await repos.journal.create({ date: dayKey(), body: f.v.body, kind: f.v.kind, mood: f.v.mood });
      await award('journal', e.id, 'Journal entry');
      toast.success('Journal entry saved');
      onDone();
    });
  return (
    <FormShell onSubmit={submit} footer={<Button type="submit" variant="primary" disabled={f.busy}>Save entry</Button>}>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={f.v.kind} onChange={(e) => f.set('kind', e.target.value as JournalEntry['kind'])} className="w-auto">
          {JOURNAL_KIND.map((k) => <option key={k} value={k}>{JOURNAL_KIND_LABEL[k]}</option>)}
        </Select>
        <MoodPicker value={f.v.mood} onChange={(m) => f.set('mood', m)} />
      </div>
      <Textarea autoFocus value={f.v.body} onChange={(e) => f.set('body', e.target.value)} rows={8} placeholder="What is occupying your mind?" className="text-[15px]" />
      {f.errors.body && <span className="text-[12px] text-danger">{f.errors.body}</span>}
    </FormShell>
  );
}

export const MOODS = [
  { v: 1, e: '😞', l: 'Rough' },
  { v: 2, e: '😕', l: 'Low' },
  { v: 3, e: '😐', l: 'Okay' },
  { v: 4, e: '🙂', l: 'Good' },
  { v: 5, e: '😄', l: 'Great' },
];
export function MoodPicker({ value, onChange }: { value: number | null | undefined; onChange: (v: number | null) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Mood">
      {MOODS.map((m) => (
        <button
          key={m.v}
          type="button"
          role="radio"
          aria-checked={value === m.v}
          title={m.l}
          onClick={() => onChange(value === m.v ? null : m.v)}
          className={cn('grid h-8 w-8 place-items-center rounded-md border text-[16px] transition-all', value === m.v ? 'scale-110 border-accent/50 bg-accent/15' : 'border-transparent opacity-50 grayscale hover:opacity-100 hover:grayscale-0')}
        >
          {m.e}
        </button>
      ))}
    </div>
  );
}

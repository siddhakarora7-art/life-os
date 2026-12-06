import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { Target, Plus, ChevronRight, Pencil, Check, Network, ListTree, Sparkles, CalendarClock, Flag, TriangleAlert, Rocket, SquareCheck } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repos } from '@/db/repo';
import { GOAL_CATEGORY, GOAL_HORIZON, HORIZON_LABEL, type Goal, type Task } from '@/db/schema';
import { Badge, Button, Checkbox, EmptyState, Modal, PageHeader, Progress, Segmented, Select, Textarea, fadeUp, stagger } from '@/design/ui';
import { GoalForm } from '@/modules/forms';
import { setGoalCompleted, setTaskDone, toggleMilestone } from '@/services/actions';
import { useUI } from '@/stores/ui';
import { cn } from '@/lib/utils';

type Tab = 'tree' | 'map' | 'future';
const NEXT_H: Record<Goal['horizon'], Goal['horizon'] | null> = { vision: 'year', year: 'quarter', quarter: 'month', month: 'week', week: null };
const CAT_COLOR: Record<string, string> = {
  Personal: '#8b7cff', Academic: '#4f8cff', Business: '#3ccf91', Financial: '#f5b44a', Fitness: '#ff7a59', Career: '#22d3ee', Relationships: '#fb7185', Learning: '#a78bfa', Lifestyle: '#34d399', Experiences: '#e879f9',
};

export default function Goals() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('tree');
  const [cat, setCat] = useState('all');
  const [status, setStatus] = useState('active');
  const goals = useLiveQuery(async () => alive(await db.goals.toArray()), []);
  const tasks = useLiveQuery(async () => alive(await db.tasks.toArray()).filter((t) => t.goalId), []);
  const openQuick = useUI((u) => u.openQuickAdd);
  const openId = params.get('open');
  const editing = openId ? goals?.find((g) => g.id === openId) : undefined;
  const close = () => setParams((p) => { p.delete('open'); return p; }, { replace: true });
  const edit = (id: string) => setParams((p) => { p.set('open', id); return p; });

  const visible = useMemo(() => (goals ?? []).filter((g) => (cat === 'all' || g.category === cat) && (status === 'all' || g.status === status)), [goals, cat, status]);
  const tasksByGoal = useMemo(() => {
    const m: Record<string, Task[]> = {};
    for (const t of tasks ?? []) (m[t.goalId!] ??= []).push(t);
    return m;
  }, [tasks]);
  const active = goals?.filter((g) => g.status === 'active') ?? [];
  const done = goals?.filter((g) => g.status === 'completed') ?? [];
  const avg = active.length ? Math.round(active.reduce((a, g) => a + g.progress, 0) / active.length) : 0;

  return (
    <>
      <PageHeader
        eyebrow="Future"
        title="Goals"
        icon={Target}
        description={goals ? `${active.length} active · ${done.length} achieved · ${avg}% average progress` : ' '}
        actions={
          <>
            <Segmented layoutId="goal-tab" value={tab} onChange={setTab} options={[{ value: 'tree', label: 'Hierarchy', icon: ListTree }, { value: 'map', label: 'Map', icon: Network }, { value: 'future', label: 'Future self', icon: Sparkles }]} />
            <Button variant="primary" icon={Plus} onClick={() => openQuick('goal')}>New goal</Button>
          </>
        }
      />
      {tab !== 'future' && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto" aria-label="Category">
            <option value="all">All categories</option>
            {GOAL_CATEGORY.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto" aria-label="Status">
            <option value="active">Active</option>
            <option value="completed">Achieved</option>
            <option value="paused">Paused</option>
            <option value="all">All</option>
          </Select>
        </div>
      )}

      {tab === 'tree' && (goals && !goals.length ? (
        <div className="card">
          <EmptyState icon={Target} title="Start with the big picture" body="Begin with a life vision or a yearly goal, then break it down: quarterly → monthly → weekly → daily tasks." action={<Button variant="primary" icon={Plus} onClick={() => openQuick('goal', { horizon: 'vision' })}>Write your life vision</Button>} className="py-14" />
        </div>
      ) : <Tree goals={visible} all={goals ?? []} tasksByGoal={tasksByGoal} onEdit={edit} />)}
      {tab === 'map' && <GoalMap goals={visible} onEdit={edit} />}
      {tab === 'future' && <FutureSelf />}

      <Modal open={!!editing} onClose={close} title="Edit goal" size="lg">
        {editing && <GoalForm key={editing.id} goal={editing} onDone={close} />}
      </Modal>
    </>
  );
}

function Tree({ goals, all, tasksByGoal, onEdit }: { goals: Goal[]; all: Goal[]; tasksByGoal: Record<string, Task[]>; onEdit: (id: string) => void }) {
  const ids = new Set(goals.map((g) => g.id));
  // roots = goals whose parent isn't visible
  const roots = goals.filter((g) => !g.parentId || !ids.has(g.parentId)).sort((a, b) => GOAL_HORIZON.indexOf(a.horizon) - GOAL_HORIZON.indexOf(b.horizon) || (a.targetDate ?? '9').localeCompare(b.targetDate ?? '9'));
  const children = (id: string) => goals.filter((g) => g.parentId === id);
  if (!goals.length) return <div className="card"><EmptyState icon={Target} title="No goals match these filters" /></div>;
  const render = (g: Goal, depth: number): React.ReactNode => (
    <div key={g.id}>
      <GoalCard g={g} depth={depth} tasks={tasksByGoal[g.id] ?? []} parent={all.find((x) => x.id === g.parentId)} onEdit={onEdit} />
      {children(g.id).map((c) => render(c, depth + 1))}
    </div>
  );
  return <motion.div initial="hidden" animate="show" variants={stagger()} className="space-y-2">{roots.map((r) => <motion.div key={r.id} variants={fadeUp}>{render(r, 0)}</motion.div>)}</motion.div>;
}

function GoalCard({ g, depth, tasks, parent, onEdit }: { g: Goal; depth: number; tasks: Task[]; parent?: Goal; onEdit: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const openQuick = useUI((u) => u.openQuickAdd);
  const color = CAT_COLOR[g.category] ?? 'var(--accent)';
  const days = g.targetDate ? differenceInCalendarDays(parseISO(g.targetDate), new Date()) : null;
  const done = g.status === 'completed';
  const next = NEXT_H[g.horizon];
  return (
    <div style={{ marginLeft: Math.min(depth, 4) * 20 }} className={cn('mb-2', depth > 0 && 'relative before:absolute before:top-0 before:-left-3 before:h-6 before:w-3 before:rounded-bl-md before:border-b before:border-l before:border-line-strong')}>
      <div className={cn('card overflow-hidden transition-colors', open && 'border-line-strong')}>
        <div className="flex cursor-pointer items-center gap-3 px-4 py-3" onClick={() => setOpen(!open)}>
          <motion.span animate={{ rotate: open ? 90 : 0 }} className="text-subtle"><ChevronRight size={15} /></motion.span>
          <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: color }} />
          <div className="min-w-0 flex-1">
            <div className={cn('truncate text-[14.5px] font-medium', done && 'text-muted')}>{done && <Check size={14} className="mr-1 inline text-success" />}{g.title}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-subtle">
              <span>{HORIZON_LABEL[g.horizon]}</span>
              <span style={{ color }}>{g.category}</span>
              {g.milestones.length > 0 && <span>{g.milestones.filter((m) => m.done).length}/{g.milestones.length} milestones</span>}
              {tasks.length > 0 && <span>{tasks.filter((t) => t.status === 'done').length}/{tasks.length} tasks</span>}
              {parent && depth === 0 && <span>↳ {parent.title}</span>}
            </div>
          </div>
          {days != null && !done && <Badge color={days < 0 ? 'var(--danger)' : days < 14 ? 'var(--warning)' : undefined}><CalendarClock size={11} />{days < 0 ? `${-days}d late` : `${days}d`}</Badge>}
          {g.status === 'paused' && <Badge>Paused</Badge>}
          <div className="hidden w-32 items-center gap-2 sm:flex">
            <Progress value={g.progress} height={4} color={done ? 'var(--success)' : undefined} />
            <span className="num w-8 text-right text-[12px] text-muted">{g.progress}%</span>
          </div>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
              <div className="grid grid-cols-1 gap-4 border-t border-line px-5 py-4 md:grid-cols-2">
                <div className="space-y-3 text-[13px]">
                  {g.why && <Info icon={Flag} label="Why">{g.why}</Info>}
                  {g.description && <Info label="Description">{g.description}</Info>}
                  {g.successCriteria && <Info icon={Check} label="Success looks like">{g.successCriteria}</Info>}
                  {g.obstacles && <Info icon={TriangleAlert} label="Obstacles">{g.obstacles}</Info>}
                  {g.targetDate && <Info icon={CalendarClock} label="Target">{format(parseISO(g.targetDate), 'd MMMM yyyy')}</Info>}
                  {!g.why && !g.description && !g.successCriteria && <div className="text-subtle">Add a reason, success criteria and obstacles by editing this goal.</div>}
                </div>
                <div className="space-y-3">
                  <div>
                    <div className="eyebrow mb-1.5">Milestones</div>
                    {g.milestones.length ? g.milestones.map((m) => (
                      <div key={m.id} className="flex items-center gap-2 py-1 text-[13px]">
                        <Checkbox size={16} checked={m.done} onChange={() => toggleMilestone(g, m.id)} label={m.title} />
                        <span className={cn(m.done && 'text-subtle line-through')}>{m.title}</span>
                      </div>
                    )) : <div className="text-[12.5px] text-subtle">No milestones yet.</div>}
                  </div>
                  <div>
                    <div className="eyebrow mb-1.5">Daily actions (linked tasks)</div>
                    {tasks.slice(0, 6).map((t) => (
                      <div key={t.id} className="flex items-center gap-2 py-1 text-[13px]">
                        <Checkbox size={16} checked={t.status === 'done'} onChange={(v) => setTaskDone(t, v)} label={t.title} />
                        <span className={cn('truncate', t.status === 'done' && 'text-subtle line-through')}>{t.title}</span>
                      </div>
                    ))}
                    <button onClick={() => openQuick('task', { goalId: g.id })} className="mt-1 flex items-center gap-1 text-[12.5px] text-accent"><SquareCheck size={13} /> Add a task toward this</button>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-line bg-s2/40 px-4 py-2.5">
                <Button size="sm" variant={done ? 'outline' : 'primary'} icon={Check} onClick={() => setGoalCompleted(g, !done)}>{done ? 'Reopen' : 'Mark achieved'}</Button>
                <Button size="sm" icon={Pencil} onClick={() => onEdit(g.id)}>Edit</Button>
                {next && <Button size="sm" variant="ghost" icon={Plus} onClick={() => openQuick('goal', { parentId: g.id, horizon: next, category: g.category })}>Add {HORIZON_LABEL[next].toLowerCase()} sub-goal</Button>}
                {g.status !== 'completed' && <Button size="sm" variant="ghost" onClick={() => repos.goals.update(g.id, { status: g.status === 'paused' ? 'active' : 'paused' })}>{g.status === 'paused' ? 'Resume' : 'Pause'}</Button>}
                {g.projectIds.length > 0 && <span className="ml-auto flex items-center gap-1 text-[11.5px] text-subtle"><Rocket size={11} /> {g.projectIds.length} linked project{g.projectIds.length > 1 ? 's' : ''}</span>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Info({ icon: Icon, label, children }: { icon?: typeof Flag; label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="eyebrow mb-0.5 flex items-center gap-1">{Icon && <Icon size={10} />}{label}</div>
      <div className="whitespace-pre-wrap text-muted">{children}</div>
    </div>
  );
}

/* ───────── Visual goal map (columns by horizon, bezier links parent → child) ───────── */
function GoalMap({ goals, onEdit }: { goals: Goal[]; onEdit: (id: string) => void }) {
  const COL_W = 230;
  const NODE_H = 62;
  const GAP = 14;
  const cols = GOAL_HORIZON.map((h) => goals.filter((g) => g.horizon === h));
  // order each column so children sit near parents: sort by parent's index in previous column
  const pos: Record<string, { x: number; y: number }> = {};
  cols.forEach((list, ci) => {
    const prevOrder = ci > 0 ? cols[ci - 1].map((g) => g.id) : [];
    list.sort((a, b) => (prevOrder.indexOf(a.parentId ?? '') + 1 || 999) - (prevOrder.indexOf(b.parentId ?? '') + 1 || 999));
    list.forEach((g, ri) => (pos[g.id] = { x: ci * (COL_W + 40), y: 30 + ri * (NODE_H + GAP) }));
  });
  const height = Math.max(200, ...cols.map((c) => 30 + c.length * (NODE_H + GAP)));
  const width = GOAL_HORIZON.length * (COL_W + 40);
  if (!goals.length) return <div className="card"><EmptyState icon={Network} title="Nothing to map yet" body="Create goals at different horizons and link them as parent → child." /></div>;
  return (
    <div className="card overflow-x-auto p-4">
      <div className="relative" style={{ width, height }}>
        {GOAL_HORIZON.map((h, i) => <div key={h} className="eyebrow absolute top-0" style={{ left: i * (COL_W + 40) }}>{HORIZON_LABEL[h]}</div>)}
        <svg className="pointer-events-none absolute inset-0" width={width} height={height}>
          {goals.filter((g) => g.parentId && pos[g.parentId]).map((g) => {
            const a = pos[g.parentId!];
            const b = pos[g.id];
            const x1 = a.x + COL_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2;
            return <motion.path key={g.id} d={`M${x1},${y1} C${x1 + 30},${y1} ${x2 - 30},${y2} ${x2},${y2}`} stroke="var(--line-strong)" strokeWidth={1.5} fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8 }} />;
          })}
        </svg>
        {goals.map((g, i) => (
          <motion.button
            key={g.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.02 }}
            onClick={() => onEdit(g.id)}
            className="absolute flex flex-col justify-between rounded-lg border border-line bg-s2 px-3 py-2 text-left hover:border-line-strong"
            style={{ left: pos[g.id].x, top: pos[g.id].y, width: COL_W, height: NODE_H, borderLeft: `3px solid ${CAT_COLOR[g.category]}` }}
          >
            <div className={cn('truncate text-[12.5px] font-medium', g.status === 'completed' && 'text-muted line-through')}>{g.title}</div>
            <div className="flex items-center gap-2">
              <Progress value={g.progress} height={3} />
              <span className="num text-[10.5px] text-subtle">{g.progress}%</span>
            </div>
          </motion.button>
        ))}
      </div>
    </div>
  );
}

/* ───────── Future self ───────── */
const FUTURE = [
  { id: 'future:identity', label: 'Who I want to become', ph: 'Describe the person you are becoming: character, values, habits.' },
  { id: 'future:achieve', label: 'What I want to achieve', ph: 'The outcomes that would make this life feel well-used.' },
  { id: 'future:character', label: 'What kind of person I want to be', ph: 'How you treat people. How you handle pressure. What you stand for.' },
  { id: 'future:1y', label: 'My life in 1 year', ph: 'Be concrete: where, doing what, with whom, how it feels.' },
  { id: 'future:3y', label: 'My life in 3 years', ph: '' },
  { id: 'future:5y', label: 'My life in 5 years', ph: '' },
  { id: 'future:10y', label: 'My life in 10 years', ph: '' },
];

function FutureSelf() {
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {FUTURE.map((f, i) => <motion.div key={f.id} variants={fadeUp} className={cn(i < 1 && 'md:col-span-2')}><VisionDoc {...f} /></motion.div>)}
    </motion.div>
  );
}

function VisionDoc({ id, label, ph }: { id: string; label: string; ph: string }) {
  const doc = useLiveQuery(() => db.visions.get(id), [id]);
  const [v, setV] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (v === null && doc !== undefined) setV(doc?.body ?? '');
  }, [doc, v]);
  useEffect(() => {
    if (v === null || v === (doc?.body ?? '')) return;
    const h = setTimeout(async () => {
      if (doc) await repos.visions.update(id, { body: v });
      else await repos.visions.put({ id, createdAt: Date.now(), updatedAt: Date.now(), body: v });
      setSaved(true);
      setTimeout(() => setSaved(false), 1200);
    }, 600);
    return () => clearTimeout(h);
  }, [v, doc, id]);
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[13.5px] font-semibold">{label}</div>
        <AnimatePresence>{saved && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[11px] text-success">Saved</motion.span>}</AnimatePresence>
      </div>
      <Textarea value={v ?? ''} onChange={(e) => setV(e.target.value)} placeholder={ph || 'Write freely…'} className="min-h-[120px] border-transparent bg-s2/60 text-[14px]" aria-label={label} />
      {doc?.updatedAt && <div className="mt-1.5 text-[11px] text-subtle">Last edited {format(doc.updatedAt, 'd MMM yyyy')}</div>}
    </div>
  );
}

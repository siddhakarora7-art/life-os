import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { Rocket, Plus, Star, Pencil, SquareCheck, Target, CalendarClock, Hammer } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { db } from '@/db/db';
import { alive, repos, ValidationError } from '@/db/repo';
import { PROJECT_STATUS, type Project } from '@/db/schema';
import { Badge, Button, EmptyState, Field, Input, Modal, PageHeader, Progress, Select, Textarea, confirm, fadeUp, stagger } from '@/design/ui';
import { useUI } from '@/stores/ui';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { syncProjectLaunch } from '@/services/actions';
import { Link } from 'react-router-dom';
import { StatTile } from '@/design/records';
import { formatMoney } from '@/lib/utils';
import { useSettings } from '@/hooks';
import { TrendingUp, Flag } from 'lucide-react';

const STATUS_COLOR: Record<string, string> = { idea: '#9298a8', research: '#4fb8ff', planning: '#a78bfa', building: '#8b7cff', testing: '#f5b44a', launched: '#3ccf91', paused: '#5d6375', completed: '#34d399', archived: '#5d6375' };
const COLORS = ['#3ccf91', '#4f8cff', '#8b7cff', '#f5b44a', '#ff7a59', '#fb7185', '#22d3ee'];

export default function Projects() {
  const [params, setParams] = useSearchParams();
  const projects = useLiveQuery(async () => alive(await db.projects.toArray()).sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name)), []);
  const stats = useLiveQuery(async () => {
    const tasks = alive(await db.tasks.toArray()).filter((t) => t.projectId && t.status !== 'cancelled');
    const goals = alive(await db.goals.toArray());
    const m: Record<string, { open: number; done: number; goals: number; last: number }> = {};
    for (const t of tasks) {
      const s = (m[t.projectId!] ??= { open: 0, done: 0, goals: 0, last: 0 });
      if (t.status === 'done') s.done++;
      else s.open++;
      s.last = Math.max(s.last, t.updatedAt);
    }
    for (const g of goals) for (const pid of g.projectIds) (m[pid] ??= { open: 0, done: 0, goals: 0, last: 0 }).goals++;
    return m;
  }, []);
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [filter, setFilter] = useState('active');
  const openQuick = useUI((u) => u.openQuickAdd);
  useEffect(() => {
    if (params.get('new') === '1') {
      setEditing('new');
      setParams((p) => { p.delete('new'); return p; }, { replace: true });
    }
  }, [params, setParams]);
  const list = (projects ?? []).filter((p) => filter === 'all' || (filter === 'active' ? !['archived', 'completed'].includes(p.status) : p.status === filter));

  return (
    <>
      <PageHeader eyebrow="Founder" title="Projects & Startups" icon={Rocket} description="Your ventures and experiments: status, vision and linked work."
        actions={
          <>
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto" aria-label="Status filter">
              <option value="active">Active & ideas</option>
              <option value="all">All</option>
              {PROJECT_STATUS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
            </Select>
            <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>New project</Button>
          </>
        } />
      <FounderStats />
      {projects && !list.length ? <div className="card"><EmptyState icon={Rocket} title="No projects here" /></div> : (
        <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => {
            const s = stats?.[p.id];
            const total = (s?.open ?? 0) + (s?.done ?? 0);
            return (
              <motion.div key={p.id} variants={fadeUp} whileHover={{ y: -3 }} className="card group relative flex flex-col overflow-hidden p-5">
                <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full opacity-20 blur-2xl" style={{ background: p.color }} />
                <div className="relative mb-3 flex items-start gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[17px] font-bold" style={{ background: `color-mix(in oklab, ${p.color} 18%, transparent)`, color: p.color }}>{p.name[0]}</div>
                  <div className="min-w-0 flex-1">
                    <Link to={`/projects/${p.id}`} className="flex items-center gap-1.5 text-[16px] font-semibold hover:text-accent">{p.name}{p.primary && <Star size={13} className="fill-current text-warning" />}</Link>
                    <div className="truncate text-[12.5px] text-muted">{p.tagline || 'No tagline yet'}</div>
                  </div>
                  <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`} />
                </div>
                <div className="relative mb-4 flex flex-wrap items-center gap-2">
                  <Select value={p.status} onChange={async (e) => { await repos.projects.update(p.id, { status: e.target.value as Project['status'] }); await syncProjectLaunch(p.id); }} className="h-7 w-auto py-0 text-[12px]" style={{ color: STATUS_COLOR[p.status] }} aria-label="Status">
                    {PROJECT_STATUS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                  </Select>
                  {p.launchDate && <Badge><CalendarClock size={11} />{format(parseISO(p.launchDate), 'd MMM yyyy')}</Badge>}
                </div>
                {p.vision && <p className="relative mb-4 line-clamp-2 text-[13px] text-muted">{p.vision}</p>}
                <div className="relative mt-auto">
                  <div className="mb-1.5 flex justify-between text-[11.5px] text-subtle">
                    <span className="flex items-center gap-1"><SquareCheck size={11} />{s?.done ?? 0}/{total} tasks</span>
                    {!!s?.goals && <span className="flex items-center gap-1"><Target size={11} />{s.goals} goals</span>}
                  </div>
                  <Progress value={total ? ((s?.done ?? 0) / total) * 100 : 0} height={4} color={p.color} />
                  <div className="mt-3 -ml-2 flex items-center">
                    <Button size="sm" variant="ghost" icon={Plus} onClick={() => openQuick('task', { projectId: p.id })}>Add task</Button>
                    <Link to={`/projects/${p.id}`} className="ml-auto text-[12.5px] font-medium text-accent hover:underline">Open workspace →</Link>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New project' : 'Edit project'} size="lg">
        {editing && <ProjectForm key={editing === 'new' ? 'new' : editing.id} project={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

export function ProjectForm({ project, onDone }: { project?: Project; onDone: () => void }) {
  const [v, setV] = useState({
    name: project?.name ?? '', tagline: project?.tagline ?? '', status: project?.status ?? ('idea' as Project['status']), primary: project?.primary ?? false, color: project?.color ?? COLORS[2],
    vision: project?.vision ?? '', problem: project?.problem ?? '', solution: project?.solution ?? '', audience: project?.audience ?? '', businessModel: project?.businessModel ?? '', launchDate: project?.launchDate ?? '', notes: project?.notes ?? '',
  });
  const [err, setErr] = useState('');
  const save = async () => {
    try {
      const data = { ...v, launchDate: v.launchDate || null };
      const saved = project ? await repos.projects.update(project.id, data) : await repos.projects.create(data);
      await syncProjectLaunch(saved.id);
      toast.success(project ? 'Project saved' : 'Project created');
      onDone();
    } catch (e) {
      setErr(e instanceof ValidationError ? e.issues[0].message : (e as Error).message);
    }
  };
  const t = (k: keyof typeof v, label: string, rows = 2) => <Field label={label}><Textarea rows={rows} value={v[k] as string} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Name" error={err}><Input autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Tagline"><Input value={v.tagline} onChange={(e) => setV({ ...v, tagline: e.target.value })} /></Field>
        <Field label="Status"><Select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Project['status'] })}>{PROJECT_STATUS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</Select></Field>
        <Field label="Launch date"><Input type="date" value={v.launchDate} onChange={(e) => setV({ ...v, launchDate: e.target.value })} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex gap-2">{COLORS.map((c) => <button key={c} type="button" onClick={() => setV({ ...v, color: c })} aria-label={`Colour ${c}`} className={cn('h-6 w-6 rounded-full', v.color === c && 'ring-2 ring-fg/70 ring-offset-2 ring-offset-[var(--surface-1)]')} style={{ background: c }} />)}</div>
        <label className="flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" checked={v.primary} onChange={(e) => setV({ ...v, primary: e.target.checked })} className="accent-[var(--accent)]" /> Primary focus</label>
      </div>
      {t('vision', 'Vision')}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {t('problem', 'Problem')}{t('solution', 'Solution')}{t('audience', 'Target audience')}{t('businessModel', 'Business model')}
      </div>
      {t('notes', 'Notes', 3)}
      <div className="-mx-5 -mb-4 mt-2 flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        {project && <Button type="button" variant="ghost" size="sm" className="mr-auto text-danger" onClick={async () => { if (await confirm({ title: `Move ${project.name} to Trash?`, danger: true, confirmLabel: 'Move to Trash', message: 'Linked tasks stay, but lose the project link display.' })) { await repos.projects.remove(project.id); onDone(); } }}>Delete</Button>}
        <Button type="submit" variant="primary" icon={Hammer}>{project ? 'Save' : 'Create project'}</Button>
      </div>
    </form>
  );
}

function FounderStats() {
  const s = useSettings();
  const data = useLiveQuery(async () => {
    const [projects, tasks, tx, entries] = await Promise.all([db.projects.toArray(), db.tasks.toArray(), db.transactions.toArray(), db.projectEntries.toArray()]);
    const active = alive(projects).filter((p) => ['research', 'planning', 'building', 'testing', 'launched'].includes(p.status));
    const ptx = alive(tx).filter((t) => t.projectId);
    const today = new Date().toISOString().slice(0, 10);
    const next = alive(entries).filter((e) => e.kind === 'milestone' && !e.done && e.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
    return {
      active: active.length,
      open: alive(tasks).filter((t) => t.projectId && !['done', 'cancelled'].includes(t.status)).length,
      revenue: ptx.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0),
      spend: ptx.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0),
      next: next ? { title: next.title, date: next.date, project: alive(projects).find((p) => p.id === next.projectId)?.name } : null,
    };
  }, []);
  if (!data) return null;
  const cur = s?.currency ?? 'INR';
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatTile label="Active ventures" value={data.active} icon={Rocket} />
      <StatTile label="Open project tasks" value={data.open} icon={SquareCheck} />
      <StatTile label="Recorded revenue / spend" value={formatMoney(data.revenue, cur)} sub={`${formatMoney(data.spend, cur)} spent`} icon={TrendingUp} />
      <StatTile label="Next milestone" value={data.next ? format(parseISO(data.next.date), 'd MMM') : '—'} sub={data.next ? `${data.next.project} · ${data.next.title}` : 'None scheduled'} icon={Flag} />
    </div>
  );
}

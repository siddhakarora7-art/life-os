import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { addDays, differenceInCalendarDays, eachMonthOfInterval, endOfMonth, format, max as maxDate, min as minDate, parseISO, startOfMonth } from 'date-fns';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Rocket, ChevronLeft, Pencil, Plus, Users, X, Kanban, Flag, NotebookPen, Wallet, LayoutDashboard, Target, TrendingUp, Check, Link2 } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repo } from '@/db/repo';
import { PROJECT_ENTRY_KIND, type ProjectEntry, type Transaction } from '@/db/schema';
import { Badge, Button, Card, Checkbox, EmptyState, Input, Modal, PageHeader, Progress, Segmented, fadeUp, stagger } from '@/design/ui';
import { EntityModal, StatTile, chartTip, useRows, type EditState, type FieldDef } from '@/design/records';
import { ProjectForm } from './Projects';
import { KanbanView } from '@/modules/tasks/Tasks';
import { TaskForm } from '@/modules/forms';
import { useSettings } from '@/hooks';
import { useUI } from '@/stores/ui';
import { award, revoke } from '@/services/xp';
import { cn, dayKey, formatMoney, uid } from '@/lib/utils';

type Tab = 'overview' | 'board' | 'roadmap' | 'log' | 'finance';
type Kind = (typeof PROJECT_ENTRY_KIND)[number];
const KIND_META: Record<Kind, { label: string; plural: string }> = {
  milestone: { label: 'Milestone', plural: 'Milestones' }, meeting: { label: 'Meeting', plural: 'Meeting journal' }, decision: { label: 'Decision', plural: 'Decision log' },
  idea: { label: 'Idea', plural: 'Idea backlog' }, research: { label: 'Research note', plural: 'Research' }, competitor: { label: 'Competitor', plural: 'Competitors' },
  risk: { label: 'Risk', plural: 'Risks' }, document: { label: 'Document', plural: 'Documents' }, kpi: { label: 'KPI reading', plural: 'KPIs' },
};
const LOG_KINDS: Kind[] = ['meeting', 'decision', 'idea', 'research', 'competitor', 'risk', 'document'];

function entryFields(kind: Kind): FieldDef[] {
  const f: FieldDef[] = [
    { key: 'title', label: kind === 'kpi' ? 'Metric name' : 'Title', type: 'text', required: true, span: 2, placeholder: kind === 'kpi' ? 'e.g. Active users, MRR, Pilot hospitals' : undefined },
    { key: 'date', label: 'Date', type: 'date', required: true },
  ];
  if (kind === 'milestone') f.push({ key: 'endDate', label: 'End date (for roadmap bar)', type: 'date' }, { key: 'done', label: 'Status', type: 'bool', placeholder: 'Completed' });
  if (kind === 'kpi') f.push({ key: 'value', label: 'Value', type: 'number', required: true });
  if (kind === 'risk') f.push({ key: 'impact', label: 'Impact', type: 'select', options: ['low', 'medium', 'high'] }, { key: 'status', label: 'Status', type: 'select', options: ['open', 'mitigating', 'resolved'] });
  if (kind === 'idea') f.push({ key: 'status', label: 'Status', type: 'select', options: ['backlog', 'exploring', 'adopted', 'rejected'] });
  if (kind === 'decision') f.push({ key: 'status', label: 'Outcome', type: 'select', options: ['decided', 'revisit', 'reversed'] });
  if (kind === 'meeting') f.push({ key: 'people', label: 'Attendees', type: 'tags', placeholder: 'Add attendee…' });
  if (['document', 'competitor', 'research'].includes(kind)) f.push({ key: 'url', label: 'Link', type: 'url', span: 2 });
  f.push({ key: 'body', label: kind === 'decision' ? 'Context, options and reasoning' : kind === 'meeting' ? 'Notes & action items' : 'Notes', type: 'textarea' });
  return f;
}

export default function ProjectDetail() {
  const { id = '' } = useParams();
  const project = useLiveQuery(() => db.projects.get(id), [id]);
  const tasks = useRows<import('@/db/schema').Task>('tasks', (t) => t.projectId === id, undefined, [id]);
  const entries = useRows<ProjectEntry>('projectEntries', (e) => e.projectId === id, (a, b) => b.date.localeCompare(a.date), [id]);
  const tx = useRows<Transaction>('transactions', (t) => t.projectId === id, (a, b) => b.date.localeCompare(a.date), [id]);
  const goals = useLiveQuery(async () => alive(await db.goals.toArray()).filter((g) => g.projectIds.includes(id)), [id]);
  const s = useSettings();
  const [tab, setTab] = useState<Tab>('overview');
  const [editProject, setEditProject] = useState(false);
  const [entry, setEntry] = useState<{ kind: Kind; state: EditState }>({ kind: 'meeting', state: null });
  const [txEdit, setTxEdit] = useState<EditState>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const openQuick = useUI((u) => u.openQuickAdd);

  if (project === undefined) return null;
  if (!project || project.deletedAt) return <div className="card"><EmptyState icon={Rocket} title="Project not found" action={<Link to="/projects" className="text-accent">Back to projects</Link>} /></div>;
  const cur = s?.currency ?? 'INR';
  const pmap = { [project.id]: { name: project.name, color: project.color } };
  const openEntry = (kind: Kind, state: EditState) => setEntry({ kind, state });
  const editingTask = taskId ? tasks?.find((t) => t.id === taskId) : undefined;

  return (
    <>
      <Link to="/projects" className="mb-3 inline-flex items-center gap-1 text-[12.5px] text-subtle hover:text-fg"><ChevronLeft size={14} /> All projects</Link>
      <PageHeader eyebrow={`${project.status}${project.primary ? ' · primary focus' : ''}`} title={<span className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl text-[16px] font-bold" style={{ background: `color-mix(in oklab, ${project.color} 18%, transparent)`, color: project.color }}>{project.name[0]}</span>{project.name}</span>} description={project.tagline}
        actions={<><Button icon={Pencil} onClick={() => setEditProject(true)}>Edit</Button><Button variant="primary" icon={Plus} onClick={() => openQuick('task', { projectId: id })}>Task</Button></>} />
      <div className="mb-4 overflow-x-auto">
        <Segmented layoutId="proj-tab" value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview', icon: LayoutDashboard }, { value: 'board', label: 'Board', icon: Kanban }, { value: 'roadmap', label: 'Roadmap', icon: Flag }, { value: 'log', label: 'Notes & logs', icon: NotebookPen }, { value: 'finance', label: 'Finance', icon: Wallet }]} />
      </div>

      {tab === 'overview' && <Overview project={project} tasks={tasks ?? []} entries={entries ?? []} tx={tx ?? []} goals={goals ?? []} cur={cur} onEntry={openEntry} />}
      {tab === 'board' && (tasks?.length ? <KanbanView tasks={tasks} onOpen={setTaskId} pmap={pmap} /> : <div className="card"><EmptyState icon={Kanban} title="No tasks for this project" action={<Button variant="primary" icon={Plus} onClick={() => openQuick('task', { projectId: id })}>Add task</Button>} /></div>)}
      {tab === 'roadmap' && <Roadmap entries={(entries ?? []).filter((e) => e.kind === 'milestone')} launch={project.launchDate} onEntry={openEntry} />}
      {tab === 'log' && <Logs entries={entries ?? []} onEntry={openEntry} />}
      {tab === 'finance' && <Finance tx={tx ?? []} cur={cur} onEdit={setTxEdit} />}

      <Modal open={editProject} onClose={() => setEditProject(false)} title="Edit project" size="lg">{editProject && <ProjectForm project={project} onDone={() => setEditProject(false)} />}</Modal>
      <Modal open={!!editingTask} onClose={() => setTaskId(null)} title="Edit task" size="lg">{editingTask && <TaskForm key={editingTask.id} task={editingTask} onDone={() => setTaskId(null)} />}</Modal>
      <EntityModal state={entry.state} onClose={() => setEntry({ ...entry, state: null })} title={KIND_META[entry.kind].label.toLowerCase()} noun={KIND_META[entry.kind].label.toLowerCase()} table="projectEntries" fields={entryFields(entry.kind)}
        defaults={{ projectId: id, kind: entry.kind, date: dayKey(), ...(entry.kind === 'risk' ? { status: 'open' } : entry.kind === 'idea' ? { status: 'backlog' } : {}) }}
        afterSave={async (row) => {
          if (row.kind !== 'milestone') return;
          if (row.done) await award('milestone', `proj:${row.id}`, `${project.name}: ${row.title}`);
          else await revoke('milestone', `proj:${row.id}`);
        }} />
      <EntityModal state={txEdit} onClose={() => setTxEdit(null)} title="transaction" noun="transaction" table="transactions" defaults={{ projectId: id, date: dayKey() }} fields={[
        { key: 'type', label: 'Type', type: 'select', options: [{ value: 'income', label: 'Revenue' }, { value: 'expense', label: 'Expense' }, { value: 'investment', label: 'Investment received' }], required: true },
        { key: 'amount', label: `Amount (${cur})`, type: 'number', required: true, min: 0 },
        { key: 'date', label: 'Date', type: 'date', required: true },
        { key: 'category', label: 'Category', type: 'text', placeholder: 'e.g. Hosting, Pilot fee' },
        { key: 'description', label: 'Description', type: 'text', span: 2 },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]} />
    </>
  );
}

function Section({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <div className="eyebrow mb-1">{title}</div>
      <div className={cn('text-[13.5px] whitespace-pre-wrap', text ? 'text-muted' : 'text-subtle')}>{text || 'Not written yet. Use Edit to add it.'}</div>
    </div>
  );
}

function Overview({ project, tasks, entries, tx, goals, cur, onEntry }: { project: import('@/db/schema').Project; tasks: import('@/db/schema').Task[]; entries: ProjectEntry[]; tx: Transaction[]; goals: import('@/db/schema').Goal[]; cur: string; onEntry: (k: Kind, s: EditState) => void }) {
  const [member, setMember] = useState({ name: '', role: '' });
  const done = tasks.filter((t) => t.status === 'done').length;
  const live = tasks.filter((t) => t.status !== 'cancelled').length;
  const revenue = tx.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
  const spend = tx.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
  const kpis = useMemo(() => {
    const g: Record<string, ProjectEntry[]> = {};
    for (const e of entries.filter((x) => x.kind === 'kpi' && x.value != null)) (g[e.title] ??= []).push(e);
    return Object.entries(g).map(([name, list]) => ({ name, series: [...list].sort((a, b) => a.date.localeCompare(b.date)).map((e) => ({ date: format(parseISO(e.date), 'd MMM'), value: e.value! })) }));
  }, [entries]);
  const milestones = entries.filter((e) => e.kind === 'milestone');
  const days = project.launchDate ? differenceInCalendarDays(parseISO(project.launchDate), new Date()) : null;
  const addMember = async () => {
    if (!member.name.trim()) return;
    await repo('projects').update(project.id, { team: [...project.team, { id: uid(), name: member.name.trim(), role: member.role.trim() }] });
    setMember({ name: '', role: '' });
  };
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="space-y-4">
      <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Task progress" value={live ? `${Math.round((done / live) * 100)}%` : '—'} sub={`${done}/${live} tasks done`} icon={Check} />
        <StatTile label="Milestones" value={`${milestones.filter((m) => m.done).length}/${milestones.length}`} icon={Flag} />
        <StatTile label="Revenue / spend" value={formatMoney(revenue, cur)} sub={`${formatMoney(spend, cur)} spent`} icon={TrendingUp} />
        <StatTile label="Launch" value={project.launchDate ? format(parseISO(project.launchDate), 'd MMM yyyy') : '—'} sub={days != null ? (days >= 0 ? `in ${days} days` : `${-days} days ago`) : 'No date set'} icon={Rocket} />
      </motion.div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <motion.div variants={fadeUp} className="lg:col-span-2">
          <Card title="Venture profile" icon={Rocket}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Section title="Vision" text={project.vision} /></div>
              <Section title="Problem" text={project.problem} />
              <Section title="Solution" text={project.solution} />
              <Section title="Target audience" text={project.audience} />
              <Section title="Business model" text={project.businessModel} />
              {project.notes && <div className="sm:col-span-2"><Section title="Notes" text={project.notes} /></div>}
            </div>
          </Card>
        </motion.div>
        <motion.div variants={fadeUp} className="space-y-4">
          <Card title="Team" icon={Users}>
            {project.team.map((m) => (
              <div key={m.id} className="group flex items-center gap-2.5 py-1.5 text-[13px]">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-s3 text-[11px] font-semibold">{m.name.split(' ').map((x) => x[0]).join('').slice(0, 2)}</span>
                <span className="flex-1">{m.name}<span className="text-subtle">{m.role && ` · ${m.role}`}</span></span>
                <button className="text-subtle opacity-0 group-hover:opacity-100 hover:text-danger" onClick={() => repo('projects').update(project.id, { team: project.team.filter((x) => x.id !== m.id) })} aria-label={`Remove ${m.name}`}><X size={13} /></button>
              </div>
            ))}
            <form onSubmit={(e) => { e.preventDefault(); addMember(); }} className="mt-2 flex gap-1.5">
              <Input value={member.name} onChange={(e) => setMember({ ...member, name: e.target.value })} placeholder="Name" />
              <Input value={member.role} onChange={(e) => setMember({ ...member, role: e.target.value })} placeholder="Role" />
              <Button type="submit" size="icon" icon={Plus} aria-label="Add member" />
            </form>
          </Card>
          <Card title="Linked goals" icon={Target}>
            {!goals.length ? <div className="text-[12.5px] text-subtle">Link goals to this project from the goal editor.</div> : goals.map((g) => (
              <Link key={g.id} to={`/goals?open=${g.id}`} className="mb-2 block"><div className="mb-1 flex justify-between text-[12.5px]"><span>{g.title}</span><span className="num text-subtle">{g.progress}%</span></div><Progress value={g.progress} height={4} /></Link>
            ))}
          </Card>
        </motion.div>
      </div>
      <motion.div variants={fadeUp}>
        <Card title="KPI dashboard" icon={TrendingUp} action={<Button size="sm" variant="ghost" icon={Plus} onClick={() => onEntry('kpi', 'new')}>Record KPI</Button>}>
          {!kpis.length ? <EmptyState icon={TrendingUp} title="No KPIs recorded" body="Record readings of the metrics that matter, like users, pilots signed or MRR, and see their trend." /> : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {kpis.map((k) => (
                <div key={k.name} className="rounded-lg border border-line bg-s2/60 p-3">
                  <div className="flex items-baseline justify-between"><span className="text-[12.5px] text-muted">{k.name}</span><span className="num text-[18px] font-semibold">{k.series[k.series.length - 1].value.toLocaleString()}</span></div>
                  <div className="h-[70px]"><ResponsiveContainer><LineChart data={k.series}><XAxis dataKey="date" hide /><YAxis hide domain={['auto', 'auto']} /><Tooltip {...chartTip} /><Line type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </motion.div>
    </motion.div>
  );
}

function Roadmap({ entries, launch, onEntry }: { entries: ProjectEntry[]; launch?: string | null; onEntry: (k: Kind, s: EditState) => void }) {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length) return <div className="card"><EmptyState icon={Flag} title="No milestones yet" body="Lay out the roadmap: MVP, pilot, launch, fundraise…" action={<Button variant="primary" icon={Plus} onClick={() => onEntry('milestone', 'new')}>Add milestone</Button>} /></div>;
  const starts = sorted.map((e) => parseISO(e.date));
  const ends = sorted.map((e) => parseISO(e.endDate ?? e.date));
  const from = startOfMonth(minDate([...starts, new Date()]));
  const to = endOfMonth(maxDate([...ends, launch ? parseISO(launch) : new Date(), addDays(new Date(), 30)]));
  const total = differenceInCalendarDays(to, from) + 1;
  const x = (d: Date) => (differenceInCalendarDays(d, from) / total) * 100;
  const months = eachMonthOfInterval({ start: from, end: to });
  return (
    <Card title="Roadmap" icon={Flag} action={<Button size="sm" variant="primary" icon={Plus} onClick={() => onEntry('milestone', 'new')}>Milestone</Button>}>
      <div className="overflow-x-auto">
        <div className="relative min-w-[640px]">
          <div className="relative mb-2 ml-[200px] h-6 border-b border-line">
            {months.map((m) => <span key={m.toISOString()} className="absolute top-0 border-l border-line pl-1 text-[10.5px] text-subtle" style={{ left: `${x(m)}%` }}>{format(m, 'MMM yy')}</span>)}
          </div>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 right-0 left-[200px]">
              <div className="absolute inset-y-0 w-px bg-danger/70" style={{ left: `${x(new Date())}%` }} title="Today" />
              {launch && <div className="absolute inset-y-0 w-px bg-success/70" style={{ left: `${x(parseISO(launch))}%` }} title="Launch" />}
            </div>
            {sorted.map((e, i) => {
              const s = parseISO(e.date);
              const en = parseISO(e.endDate ?? e.date);
              return (
                <div key={e.id} className="flex h-9 items-center">
                  <div className="flex w-[200px] shrink-0 items-center gap-2 pr-3">
                    <Checkbox size={16} checked={e.done} label={e.title} onChange={async (v) => { await repo('projectEntries').update(e.id, { done: v }); if (v) await award('milestone', `proj:${e.id}`, e.title); else await revoke('milestone', `proj:${e.id}`); }} />
                    <button onClick={() => onEntry('milestone', e)} className={cn('truncate text-left text-[13px]', e.done && 'text-subtle line-through')}>{e.title}</button>
                  </div>
                  <div className="relative h-full flex-1">
                    <motion.button
                      onClick={() => onEntry('milestone', e)}
                      initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: i * 0.04, duration: 0.5 }}
                      className={cn('absolute top-2 h-5 origin-left rounded-md', e.done ? 'bg-success/60' : 'accent-gradient')}
                      style={{ left: `${x(s)}%`, width: `max(10px, ${(Math.max(1, differenceInCalendarDays(en, s) + 1) / total) * 100}%)` }}
                      title={`${format(s, 'd MMM')}${e.endDate ? ` – ${format(en, 'd MMM')}` : ''}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-3 flex gap-4 text-[11px] text-subtle"><span className="flex items-center gap-1"><span className="h-2 w-px bg-danger" /> Today</span>{launch && <span className="flex items-center gap-1"><span className="h-2 w-px bg-success" /> Launch date</span>}</div>
    </Card>
  );
}

function Logs({ entries, onEntry }: { entries: ProjectEntry[]; onEntry: (k: Kind, s: EditState) => void }) {
  const [kind, setKind] = useState<Kind>('meeting');
  const list = entries.filter((e) => e.kind === kind);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {LOG_KINDS.map((k) => (
          <button key={k} onClick={() => setKind(k)} className={cn('rounded-lg border px-3 py-1.5 text-[12.5px]', kind === k ? 'border-line-strong bg-s3 text-fg' : 'border-line text-muted hover:border-line-strong')}>
            {KIND_META[k].plural} <span className="text-subtle">{entries.filter((e) => e.kind === k).length || ''}</span>
          </button>
        ))}
        <div className="flex-1" />
        <Button variant="primary" icon={Plus} onClick={() => onEntry(kind, 'new')}>{KIND_META[kind].label}</Button>
      </div>
      {!list.length ? <div className="card"><EmptyState icon={NotebookPen} title={`No ${KIND_META[kind].plural.toLowerCase()} yet`} /></div> : (
        <motion.div initial="hidden" animate="show" variants={stagger()} className="space-y-2">
          {list.map((e) => (
            <motion.button key={e.id} variants={fadeUp} onClick={() => onEntry(kind, e)} className="card block w-full p-4 text-left hover:border-line-strong">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-[11.5px] text-subtle">
                <span className="num">{format(parseISO(e.date), 'EEE d MMM yyyy')}</span>
                {e.status && <Badge>{e.status}</Badge>}
                {e.impact && <Badge color={e.impact === 'high' ? 'var(--danger)' : e.impact === 'medium' ? 'var(--warning)' : undefined}>{e.impact} impact</Badge>}
                {e.people.length > 0 && <span>{e.people.join(', ')}</span>}
                {e.url && <a href={e.url} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} className="flex items-center gap-1 text-accent"><Link2 size={11} />link</a>}
              </div>
              <div className="text-[14.5px] font-medium">{e.title}</div>
              {e.body && <p className="mt-1 line-clamp-3 text-[13px] whitespace-pre-wrap text-muted">{e.body}</p>}
            </motion.button>
          ))}
        </motion.div>
      )}
    </div>
  );
}

function Finance({ tx, cur, onEdit }: { tx: Transaction[]; cur: string; onEdit: (s: EditState) => void }) {
  const rev = tx.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
  const exp = tx.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
  const inv = tx.filter((t) => t.type === 'investment').reduce((a, t) => a + t.amount, 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Revenue" value={formatMoney(rev, cur)} tone="good" />
        <StatTile label="Expenses" value={formatMoney(exp, cur)} />
        <StatTile label="Net" value={formatMoney(rev - exp, cur)} tone={rev - exp < 0 ? 'bad' : 'good'} />
        <StatTile label="Investment received" value={formatMoney(inv, cur)} />
      </div>
      <Card title="Transactions" icon={Wallet} action={<Button size="sm" variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add</Button>}>
        {!tx.length ? <EmptyState icon={Wallet} title="No project transactions" body="These also appear in your personal Finance module, tagged to this project." /> : tx.map((t) => (
          <button key={t.id} onClick={() => onEdit(t)} className="flex w-full items-center gap-3 border-b border-line py-2 text-left text-[13px] last:border-0 hover:bg-s2">
            <span className="num w-20 text-subtle">{format(parseISO(t.date), 'd MMM yy')}</span>
            <span className="flex-1 truncate">{t.description || t.category}</span>
            <Badge>{t.type === 'income' ? 'revenue' : t.type}</Badge>
            <span className={cn('num w-28 text-right font-medium', t.type === 'income' || t.type === 'investment' ? 'text-success' : '')}>{t.type === 'expense' ? '−' : '+'}{formatMoney(t.amount, cur)}</span>
          </button>
        ))}
      </Card>
      <div className="text-[11.5px] text-subtle">Only amounts you record here are shown. Nothing is estimated.</div>
    </div>
  );
}

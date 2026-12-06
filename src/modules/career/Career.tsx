import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { format, parseISO } from 'date-fns';
import { Briefcase, Plus, Network, Timer, GraduationCap, FolderOpen, Minus, Pencil, Award, Building2, FileText, Rocket, Flag, Trophy, ExternalLink } from 'lucide-react';
import { repo } from '@/db/repo';
import { PORTFOLIO_KIND, SKILL_CATEGORY, type Learning, type PortfolioItem, type Practice, type Skill } from '@/db/schema';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Progress, Segmented, Select, fadeUp, stagger } from '@/design/ui';
import { DataTable, EntityModal, StatTile, useRows, type EditState, type FieldDef } from '@/design/records';
import { award, revoke } from '@/services/xp';
import { cn, dayKey, minutesToLabel } from '@/lib/utils';
import { toast } from 'sonner';

type Tab = 'skills' | 'practice' | 'courses' | 'portfolio';
const skillFields: FieldDef[] = [
  { key: 'name', label: 'Skill', type: 'text', required: true, span: 2 },
  { key: 'category', label: 'Category', type: 'select', options: SKILL_CATEGORY, required: true },
  { key: 'parentId', label: 'Parent skill (tree)', type: 'ref', ref: { table: 'skills', label: (r) => r.name, none: 'None (root)' } },
  { key: 'level', label: 'Current proficiency (0–10)', type: 'number', min: 0, max: 10, step: 1 },
  { key: 'target', label: 'Target proficiency (0–10)', type: 'number', min: 0, max: 10, step: 1 },
  { key: 'resources', label: 'Learning resources', type: 'textarea' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const learningFields: FieldDef[] = [
  { key: 'title', label: 'Course', type: 'text', required: true, span: 2 },
  { key: 'provider', label: 'Provider', type: 'text', placeholder: 'Coursera, YouTube, book…' },
  { key: 'status', label: 'Status', type: 'select', options: ['planned', 'in_progress', 'completed', 'dropped'], required: true },
  { key: 'progress', label: 'Completion %', type: 'number', min: 0, max: 100 },
  { key: 'url', label: 'Link', type: 'url' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const portfolioFields: FieldDef[] = [
  { key: 'title', label: 'Title', type: 'text', required: true, span: 2 },
  { key: 'kind', label: 'Type', type: 'select', options: PORTFOLIO_KIND, required: true },
  { key: 'org', label: 'Organisation / issuer', type: 'text' },
  { key: 'date', label: 'Date / start', type: 'date' },
  { key: 'endDate', label: 'End', type: 'date' },
  { key: 'url', label: 'Link / file URL', type: 'url', span: 3 },
  { key: 'description', label: 'Description', type: 'textarea' },
];
const KIND_ICON: Record<string, typeof Award> = { project: Rocket, certificate: Award, achievement: Trophy, internship: Building2, work: Briefcase, resume: FileText, milestone: Flag };

export default function Career() {
  const skills = useRows<Skill>('skills', undefined, (a, b) => a.name.localeCompare(b.name));
  const practice = useRows<Practice>('practice', undefined, (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const learning = useRows<Learning>('learning');
  const portfolio = useRows<PortfolioItem>('portfolio', undefined, (a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const [tab, setTab] = useState<Tab>('skills');
  const [editSkill, setEditSkill] = useState<EditState>(null);
  const [editLearning, setEditLearning] = useState<EditState>(null);
  const [editPortfolio, setEditPortfolio] = useState<EditState>(null);
  const hours = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of practice ?? []) m[p.skillId] = (m[p.skillId] ?? 0) + p.minutes;
    return m;
  }, [practice]);
  const totalMin = Object.values(hours).reduce((a, b) => a + b, 0);
  const add = { skills: () => setEditSkill('new'), practice: () => setTab('practice'), courses: () => setEditLearning('new'), portfolio: () => setEditPortfolio('new') }[tab];

  return (
    <>
      <PageHeader eyebrow="Growth" title="Career & Skills" icon={Briefcase} description="Skills you're building, how much you've practised, and what you've shipped."
        actions={<><Segmented layoutId="career-tab" value={tab} onChange={setTab} options={[{ value: 'skills', label: 'Skill tree', icon: Network }, { value: 'practice', label: 'Practice', icon: Timer }, { value: 'courses', label: 'Courses', icon: GraduationCap }, { value: 'portfolio', label: 'Portfolio', icon: FolderOpen }]} />{tab !== 'practice' && <Button variant="primary" icon={Plus} onClick={add}>Add</Button>}</>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Skills tracked" value={skills?.length ?? 0} icon={Network} />
        <StatTile label="Hours invested" value={minutesToLabel(totalMin) === '—' ? '0h' : minutesToLabel(totalMin)} icon={Timer} />
        <StatTile label="Courses" value={`${learning?.filter((l) => l.status === 'completed').length ?? 0}/${learning?.length ?? 0}`} sub="completed" icon={GraduationCap} />
        <StatTile label="Portfolio items" value={portfolio?.length ?? 0} icon={FolderOpen} />
      </div>

      {tab === 'skills' && <SkillTree skills={skills ?? []} hours={hours} onEdit={setEditSkill} />}
      {tab === 'practice' && <PracticeLog skills={skills ?? []} practice={practice ?? []} />}
      {tab === 'courses' && <Courses rows={learning ?? []} onEdit={setEditLearning} />}
      {tab === 'portfolio' && <Portfolio rows={portfolio ?? []} onEdit={setEditPortfolio} />}

      <EntityModal state={editSkill} onClose={() => setEditSkill(null)} title="skill" noun="skill" table="skills" fields={skillFields} defaults={{ level: 0, target: 5 }} />
      <EntityModal state={editLearning} onClose={() => setEditLearning(null)} title="course" noun="course" table="learning" fields={learningFields} defaults={{ status: 'planned', progress: 0 }} afterSave={async (r) => { if (r.status === 'completed') await award('milestone', `course:${r.id}`, `Completed course: ${r.title}`); else await revoke('milestone', `course:${r.id}`); }} />
      <EntityModal state={editPortfolio} onClose={() => setEditPortfolio(null)} title="portfolio item" noun="item" table="portfolio" fields={portfolioFields} defaults={{ kind: 'project' }} />
    </>
  );
}

function SkillTree({ skills, hours, onEdit }: { skills: Skill[]; hours: Record<string, number>; onEdit: (s: EditState) => void }) {
  if (!skills.length) return <div className="card"><EmptyState icon={Network} title="Map your skills" body="Add broad skills like Programming, then branch them: TypeScript → React → Performance." action={<Button variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add skill</Button>} /></div>;
  const ids = new Set(skills.map((s) => s.id));
  const roots = skills.filter((s) => !s.parentId || !ids.has(s.parentId));
  const children = (id: string) => skills.filter((s) => s.parentId === id);
  const subtreeMin = (id: string): number => (hours[id] ?? 0) + children(id).reduce((a, c) => a + subtreeMin(c.id), 0);
  const cats = [...new Set(roots.map((r) => r.category))];
  const node = (s: Skill, depth: number): React.ReactNode => (
    <div key={s.id} className={cn(depth > 0 && 'relative ml-6 before:absolute before:top-0 before:-left-3 before:h-6 before:w-3 before:rounded-bl-md before:border-b before:border-l before:border-line-strong')}>
      <SkillNode s={s} min={subtreeMin(s.id)} onEdit={onEdit} />
      {children(s.id).map((c) => node(c, depth + 1))}
    </div>
  );
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {cats.map((c) => (
        <motion.div key={c} variants={fadeUp}>
          <Card title={c} icon={Network}>{roots.filter((r) => r.category === c).map((r) => node(r, 0))}</Card>
        </motion.div>
      ))}
    </motion.div>
  );
}

function SkillNode({ s, min, onEdit }: { s: Skill; min: number; onEdit: (s: EditState) => void }) {
  const bump = async (d: number) => repo('skills').update(s.id, { level: Math.max(0, Math.min(10, s.level + d)) });
  return (
    <div className="group mb-2 rounded-lg border border-line bg-s2/50 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex-1 text-[14px] font-medium">{s.name}</span>
        {min > 0 && <span className="num text-[11.5px] text-subtle">{minutesToLabel(min)}</span>}
        <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => onEdit(s)} aria-label={`Edit ${s.name}`} />
      </div>
      <div className="flex items-center gap-2">
        <button onClick={() => bump(-1)} className="grid h-6 w-6 place-items-center rounded border border-line text-subtle hover:text-fg" aria-label="Decrease level"><Minus size={12} /></button>
        <div className="relative flex-1">
          <Progress value={s.level * 10} height={8} />
          <div className="absolute top-[-3px] h-[14px] w-0.5 rounded bg-fg/70" style={{ left: `${s.target * 10}%` }} title={`Target ${s.target}`} />
        </div>
        <button onClick={() => bump(1)} className="grid h-6 w-6 place-items-center rounded border border-line text-subtle hover:text-fg" aria-label="Increase level"><Plus size={12} /></button>
        <span className="num w-12 text-right text-[12px] text-muted">{s.level}/{s.target}</span>
      </div>
    </div>
  );
}

function PracticeLog({ skills, practice }: { skills: Skill[]; practice: Practice[] }) {
  const [v, setV] = useState({ skillId: '', minutes: '', notes: '', date: dayKey() });
  const smap = Object.fromEntries(skills.map((s) => [s.id, s]));
  const log = async () => {
    if (!v.skillId) return toast.error('Choose a skill');
    if (!(Number(v.minutes) > 0)) return toast.error('Enter minutes practised');
    const p = await repo('practice').create({ skillId: v.skillId, minutes: Math.round(Number(v.minutes)), notes: v.notes, date: v.date });
    await award('study', `practice:${p.id}`, `Practice: ${smap[v.skillId]?.name}`);
    setV({ ...v, minutes: '', notes: '' });
    toast.success('Practice logged');
  };
  if (!skills.length) return <div className="card"><EmptyState icon={Timer} title="Add a skill first" body="Practice time is logged against a skill." /></div>;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
      <Card title="Log practice" icon={Timer}>
        <form onSubmit={(e) => { e.preventDefault(); log(); }} className="space-y-2.5">
          <Select value={v.skillId} onChange={(e) => setV({ ...v, skillId: e.target.value })} aria-label="Skill"><option value="">Choose skill…</option>{skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <div className="grid grid-cols-2 gap-2"><Input type="number" min={1} value={v.minutes} onChange={(e) => setV({ ...v, minutes: e.target.value })} placeholder="Minutes" /><Input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></div>
          <Input value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} placeholder="What did you work on?" />
          <Button type="submit" variant="primary" className="w-full">Log practice</Button>
        </form>
      </Card>
      <Card title="Practice sessions" icon={Timer}>
        <DataTable rows={practice.slice(0, 80)} icon={Timer} empty="No practice logged yet" columns={[
          { label: 'Date', render: (p) => <span className="num">{format(parseISO(p.date), 'd MMM yyyy')}</span> },
          { label: 'Skill', render: (p) => smap[p.skillId]?.name ?? <span className="text-subtle">Deleted skill</span> },
          { label: 'Time', render: (p) => <span className="num">{minutesToLabel(p.minutes)}</span> },
          { label: 'Notes', render: (p) => <span className="text-muted">{p.notes || '—'}</span>, hideMobile: true },
          { label: '', render: (p) => <button className="text-[11.5px] text-subtle hover:text-danger" onClick={async () => { await repo('practice').remove(p.id); await revoke('study', `practice:${p.id}`); }}>Remove</button> },
        ]} />
      </Card>
    </div>
  );
}

function Courses({ rows, onEdit }: { rows: Learning[]; onEdit: (s: EditState) => void }) {
  if (!rows.length) return <div className="card"><EmptyState icon={GraduationCap} title="No courses tracked" action={<Button variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add course</Button>} /></div>;
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {rows.map((l) => (
        <motion.div key={l.id} variants={fadeUp} className="card p-4">
          <div className="mb-1 flex items-start gap-2">
            <div className="min-w-0 flex-1"><div className="text-[14.5px] font-medium">{l.title}</div><div className="text-[12px] text-subtle">{l.provider || ' '}</div></div>
            {l.url && <a href={l.url} target="_blank" rel="noreferrer" className="p-1 text-subtle hover:text-accent" aria-label="Open course"><ExternalLink size={14} /></a>}
            <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => onEdit(l)} aria-label="Edit course" />
          </div>
          <div className="mt-3 flex items-center gap-2"><Progress value={l.progress} height={5} color={l.status === 'completed' ? 'var(--success)' : undefined} /><span className="num w-10 text-right text-[12px] text-muted">{l.progress}%</span></div>
          <input type="range" min={0} max={100} step={5} value={l.progress} aria-label="Completion" className="mt-2 w-full accent-[var(--accent)]"
            onChange={async (e) => {
              const progress = +e.target.value;
              const status = progress === 100 ? 'completed' : progress > 0 && l.status === 'planned' ? 'in_progress' : l.status === 'completed' && progress < 100 ? 'in_progress' : l.status;
              await repo('learning').update(l.id, { progress, status });
              if (status === 'completed') await award('milestone', `course:${l.id}`, `Completed course: ${l.title}`);
              else await revoke('milestone', `course:${l.id}`);
            }} />
          <Badge className="mt-1">{l.status.replace('_', ' ')}</Badge>
        </motion.div>
      ))}
    </motion.div>
  );
}

function Portfolio({ rows, onEdit }: { rows: PortfolioItem[]; onEdit: (s: EditState) => void }) {
  const [kind, setKind] = useState('all');
  const list = rows.filter((r) => kind === 'all' || r.kind === kind);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {['all', ...PORTFOLIO_KIND].map((k) => (
          <button key={k} onClick={() => setKind(k)} className={cn('rounded-lg border px-3 py-1.5 text-[12.5px] capitalize', kind === k ? 'border-line-strong bg-s3 text-fg' : 'border-line text-muted hover:border-line-strong')}>{k === 'resume' ? 'Resume versions' : k}</button>
        ))}
      </div>
      {!list.length ? <div className="card"><EmptyState icon={FolderOpen} title="Nothing here yet" body="Projects, certificates, internships, work experience, resume versions. Only what you add." action={<Button variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add item</Button>} /></div> : (
        <motion.div initial="hidden" animate="show" variants={stagger()} className="space-y-2">
          {list.map((p) => {
            const Icon = KIND_ICON[p.kind] ?? Award;
            return (
              <motion.button key={p.id} variants={fadeUp} onClick={() => onEdit(p)} className="card flex w-full items-start gap-3 p-4 text-left hover:border-line-strong">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-s3"><Icon size={16} className="text-accent" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="text-[14.5px] font-medium">{p.title}</span><Badge>{p.kind}</Badge></div>
                  <div className="text-[12px] text-subtle">{[p.org, p.date && format(parseISO(p.date), 'MMM yyyy') + (p.endDate ? ` – ${format(parseISO(p.endDate), 'MMM yyyy')}` : '')].filter(Boolean).join(' · ')}</div>
                  {p.description && <p className="mt-1 line-clamp-2 text-[13px] text-muted">{p.description}</p>}
                </div>
                {p.url && <a href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="p-1 text-subtle hover:text-accent" aria-label="Open link"><ExternalLink size={14} /></a>}
              </motion.button>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}

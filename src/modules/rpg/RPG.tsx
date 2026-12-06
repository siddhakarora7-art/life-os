import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { Bar, BarChart, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Swords, Flame, Zap, Trophy, Lock, Crown, Sparkles, Target, Check, Plus, Minus, Compass, ScrollText, Info } from 'lucide-react';
import { repo } from '@/db/repo';
import { XP_ACTIONS, type Quest } from '@/db/schema';
import { useProgression, useSettings } from '@/hooks';
import { AnimatedNumber, Badge, Button, Card, EmptyState, PageHeader, Progress, Ring, Segmented, fadeUp, stagger } from '@/design/ui';
import { EntityModal, chartTip, useRows, type EditState, type FieldDef } from '@/design/records';
import { computeAchievements } from '@/services/achievements';
import { computeQuests, computeStats, type QuestProgress } from '@/services/quests';
import { award, longestStreak, revoke, xpForLevel } from '@/services/xp';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const TIER = { bronze: '#c08457', silver: '#b8c0d0', gold: '#f5b44a', mythic: '#a78bfa' };
const TITLES = ['Initiate', 'Apprentice', 'Builder', 'Strategist', 'Architect', 'Vanguard', 'Luminary', 'Sovereign'];
const titleFor = (level: number) => TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 5))];
const missionFields: FieldDef[] = [
  { key: 'title', label: 'Mission', type: 'text', required: true, span: 2, placeholder: 'e.g. Read 12 books this year' },
  { key: 'cadence', label: 'Type', type: 'select', options: [{ value: 'mission', label: 'Long-term mission' }, { value: 'monthly', label: 'Monthly challenge' }], required: true },
  { key: 'target', label: 'Target', type: 'number', min: 1, required: true },
  { key: 'unit', label: 'Unit', type: 'text', placeholder: 'books, km, hours…' },
  { key: 'dueDate', label: 'Deadline', type: 'date' },
  { key: 'reward', label: 'XP reward', type: 'number', min: 0, max: 5000 },
  { key: 'goalId', label: 'Linked goal', type: 'ref', ref: { table: 'goals', label: (r) => r.title } },
  { key: 'description', label: 'Why it matters', type: 'textarea' },
];

export default function RPG() {
  const s = useSettings();
  const prog = useProgression();
  const quests = useLiveQuery(() => computeQuests(), []);
  const stats = useLiveQuery(() => computeStats(), []);
  const achievements = useLiveQuery(() => computeAchievements(), []);
  const missions = useRows<Quest>('quests', undefined, (a, b) => Number(a.status !== 'active') - Number(b.status !== 'active') || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const [edit, setEdit] = useState<EditState>(null);
  const [achFilter, setAchFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const bySource = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of prog?.events ?? []) m[e.source] = (m[e.source] ?? 0) + e.amount;
    return Object.entries(m).map(([k, v]) => ({ name: (XP_ACTIONS as Record<string, { label: string }>)[k]?.label.replace(/^(Complete|Write|Record|Reach|Finish) (a |an )?/i, '').replace(/ \(.*\)$/, '') ?? k, xp: v })).sort((a, b) => b.xp - a.xp);
  }, [prog?.events]);
  const best = prog ? longestStreak(prog.activeDays) : 0;
  const unlocked = achievements?.filter((a) => a.unlocked).length ?? 0;
  const level = prog?.level ?? 1;

  const step = async (q: Quest, d: number) => {
    const progress = Math.max(0, Math.min(q.target, q.progress + d));
    const status = progress >= q.target ? 'completed' : 'active';
    await repo('quests').update(q.id, { progress, status });
    if (status === 'completed' && q.status !== 'completed') { await award('quest', `mission:${q.id}`, `Mission: ${q.title}`, q.reward); toast.success(`Mission complete: ${q.title} · +${q.reward} XP`); }
    if (status !== 'completed' && q.status === 'completed') await revoke('quest', `mission:${q.id}`);
  };

  return (
    <>
      <PageHeader eyebrow="Insight" title="Life RPG" icon={Swords} description="XP rewards consistency, not perfection. Missing a day costs nothing, and you never lose XP for resting." />
      <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Character */}
        <motion.div variants={fadeUp} className="card relative overflow-hidden p-6">
          <div className="pointer-events-none absolute -top-20 left-1/2 h-60 w-60 -translate-x-1/2 rounded-full opacity-25 blur-3xl accent-gradient" />
          <div className="relative flex flex-col items-center text-center">
            <Ring value={prog?.progress ?? 0} size={150} stroke={8}>
              <div className="flex flex-col items-center">
                {s?.photo ? <img src={s.photo} alt="" className="mb-1 h-14 w-14 rounded-full object-cover" /> : <Crown size={26} className="mb-1 text-accent" />}
                <div className="eyebrow">Level</div>
                <AnimatedNumber value={level} className="text-[30px] leading-none font-bold" />
              </div>
            </Ring>
            <div className="mt-4 text-[20px] font-semibold">{s?.name}</div>
            <div className="text-[12.5px] text-accent">{titleFor(level)}</div>
            <div className="mt-5 w-full">
              <div className="mb-1.5 flex justify-between text-[12px] text-muted"><span>{prog?.intoLevel ?? 0} / {prog?.levelSize ?? 100} XP</span><span>{prog?.toNext ?? 0} to level {level + 1}</span></div>
              <Progress value={(prog?.progress ?? 0) * 100} height={8} />
              <div className="mt-1 text-right text-[10.5px] text-subtle">Level {level + 5} at {xpForLevel(level + 5).toLocaleString()} XP</div>
            </div>
            <div className="mt-4 grid w-full grid-cols-3 gap-2">
              {[{ l: 'Total XP', v: prog?.total ?? 0, i: Zap }, { l: 'Streak', v: prog?.streak ?? 0, i: Flame }, { l: 'Best', v: best, i: Sparkles }].map((x) => (
                <div key={x.l} className="rounded-lg border border-line bg-s2 p-2.5"><x.i size={14} className="mx-auto mb-1 text-accent" /><AnimatedNumber value={x.v} className="block text-[17px] font-semibold" /><div className="text-[10.5px] text-subtle">{x.l}</div></div>
              ))}
            </div>
          </div>
        </motion.div>

        {/* Attributes */}
        <motion.div variants={fadeUp}>
          <Card title="Attributes · last 30 days" icon={Compass}>
            <div className="h-[230px]">
              <ResponsiveContainer>
                <RadarChart data={stats ?? []} outerRadius="72%">
                  <PolarGrid stroke="var(--line-strong)" />
                  <PolarAngleAxis dataKey="label" tick={{ fill: 'var(--fg-muted)', fontSize: 11 }} />
                  <Radar dataKey="value" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.3} animationDuration={900} />
                  <Tooltip {...chartTip} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1">{stats?.map((st) => <div key={st.key} className="flex items-center gap-2 text-[11.5px]" title={st.formula}><span className="w-20 text-muted">{st.label}</span><Progress value={st.value} height={4} /><span className="num w-7 text-right">{st.value}</span></div>)}</div>
            <div className="mt-2 flex items-start gap-1 text-[10.5px] text-subtle"><Info size={10} className="mt-0.5 shrink-0" />Hover a row to see its formula. These reflect what you've logged, not your worth.</div>
          </Card>
        </motion.div>

        {/* Quests */}
        <motion.div variants={fadeUp}>
          <Card title="Quests" icon={ScrollText}>
            <QuestList title="Today" list={quests?.daily ?? []} />
            <div className="mt-4" />
            <QuestList title="This week" list={quests?.weekly ?? []} />
          </Card>
        </motion.div>

        {/* Missions */}
        <motion.div variants={fadeUp} className="lg:col-span-3">
          <Card title="Monthly challenges & long-term missions" icon={Target} action={<Button size="sm" variant="primary" icon={Plus} onClick={() => setEdit('new')}>Mission</Button>}>
            {!missions?.length ? <EmptyState icon={Target} title="No missions yet" body="Set your own challenges, like reading 12 books, running a half marathon or shipping your first product. You advance them yourself." /> : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {missions.map((q) => {
                  const days = q.dueDate ? differenceInCalendarDays(parseISO(q.dueDate), new Date()) : null;
                  return (
                    <div key={q.id} className={cn('rounded-lg border p-3.5', q.status === 'completed' ? 'border-success/30 bg-success/5' : 'border-line bg-s2/50')}>
                      <div className="mb-1 flex items-center gap-2"><Badge>{q.cadence === 'monthly' ? 'Monthly' : 'Mission'}</Badge>{q.status === 'completed' && <Check size={14} className="text-success" />}<span className="ml-auto text-[11px] text-subtle">+{q.reward} XP</span></div>
                      <button onClick={() => setEdit(q)} className="text-left text-[14px] font-medium hover:text-accent">{q.title}</button>
                      <div className="mt-2 flex items-center gap-2">
                        <button onClick={() => step(q, -1)} className="grid h-6 w-6 place-items-center rounded border border-line text-subtle hover:text-fg" aria-label="Decrease"><Minus size={12} /></button>
                        <Progress value={(q.progress / q.target) * 100} height={6} color={q.status === 'completed' ? 'var(--success)' : undefined} />
                        <button onClick={() => step(q, 1)} className="grid h-6 w-6 place-items-center rounded border border-line text-subtle hover:text-fg" aria-label="Increase"><Plus size={12} /></button>
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-subtle"><span className="num">{q.progress}/{q.target} {q.unit}</span>{days != null && q.status === 'active' && <span className={days < 0 ? 'text-danger' : ''}>{days < 0 ? `${-days}d overdue` : `${days}d left`}</span>}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </motion.div>

        {/* Achievements */}
        <motion.div variants={fadeUp} className="lg:col-span-2">
          <Card title={`Achievements · ${unlocked}/${achievements?.length ?? 0}`} icon={Trophy} action={<Segmented layoutId="ach" value={achFilter} onChange={setAchFilter} options={[{ value: 'all', label: 'All' }, { value: 'unlocked', label: 'Unlocked' }, { value: 'locked', label: 'Locked' }]} />}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {achievements?.filter((a) => achFilter === 'all' || (achFilter === 'unlocked' ? a.unlocked : !a.unlocked)).map((a, i) => (
                <motion.div key={a.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.015 }} whileHover={a.unlocked ? { y: -2 } : undefined}
                  className={cn('relative rounded-lg border p-3', a.unlocked ? 'border-transparent' : 'border-line bg-s2/50')}
                  style={a.unlocked ? { background: `linear-gradient(135deg, color-mix(in oklab, ${TIER[a.tier]} 22%, transparent), transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${TIER[a.tier]} 35%, transparent)` } : undefined}>
                  <div className="mb-1.5 flex items-center justify-between">{a.unlocked ? <Trophy size={16} style={{ color: TIER[a.tier] }} /> : <Lock size={14} className="text-subtle" />}<span className="text-[9.5px] font-semibold tracking-wider uppercase" style={{ color: TIER[a.tier] }}>{a.tier}</span></div>
                  <div className={cn('text-[13px] font-semibold', !a.unlocked && 'text-muted')}>{a.title}</div>
                  <div className="text-[11px] leading-snug text-subtle">{a.desc}</div>
                  {!a.unlocked && <div className="mt-2"><Progress value={(a.current / a.target) * 100} height={3} /><div className="num mt-1 text-[10px] text-subtle">{Math.floor(a.current).toLocaleString()}/{a.target.toLocaleString()}</div></div>}
                </motion.div>
              ))}
            </div>
          </Card>
        </motion.div>

        <motion.div variants={fadeUp} className="space-y-4">
          <Card title="Where your XP comes from" icon={Zap}>
            {!bySource.length ? <EmptyState icon={Zap} title="No XP yet" /> : (
              <div className="h-[200px]"><ResponsiveContainer><BarChart data={bySource} layout="vertical" margin={{ left: 8, right: 16 }}><XAxis type="number" hide /><YAxis type="category" dataKey="name" width={110} tick={{ fill: 'var(--fg-muted)', fontSize: 11 }} axisLine={false} tickLine={false} /><Tooltip {...chartTip} /><Bar dataKey="xp" fill="var(--accent)" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div>
            )}
          </Card>
          <Card title="Recent XP" icon={Swords}>
            <div className="max-h-[200px] overflow-y-auto">
              {!prog?.events.length ? <div className="py-4 text-center text-[12.5px] text-subtle">Empty, for now.</div> : [...prog.events].sort((a, b) => b.at - a.at).slice(0, 40).map((e) => (
                <div key={e.id} className="flex items-center gap-3 border-b border-line py-1.5 text-[12.5px] last:border-0"><span className="num w-10 font-semibold text-accent">+{e.amount}</span><span className="flex-1 truncate text-muted">{e.label}</span><span className="num text-[11px] text-subtle">{format(e.at, 'd MMM')}</span></div>
              ))}
            </div>
          </Card>
        </motion.div>
      </motion.div>
      <EntityModal state={edit} onClose={() => setEdit(null)} title="mission" noun="mission" table="quests" fields={missionFields} defaults={{ cadence: 'mission', target: 1, reward: 200, progress: 0 }} />
    </>
  );
}

function QuestList({ title, list }: { title: string; list: QuestProgress[] }) {
  const done = list.filter((q) => q.done).length;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between"><span className="eyebrow">{title}</span><span className="num text-[11px] text-subtle">{done}/{list.length}</span></div>
      <div className="space-y-2">
        {list.map((q) => (
          <div key={q.id} className={cn('rounded-lg border px-3 py-2', q.done ? 'border-success/25 bg-success/5' : 'border-line')}>
            <div className="flex items-center gap-2 text-[13px]">
              {q.done ? <Check size={14} className="text-success" /> : <span className="h-3.5 w-3.5 rounded-full border border-line-strong" />}
              <span className={cn('flex-1', q.done && 'text-muted')}>{q.title}</span>
              <span className="text-[10.5px] text-subtle">+{q.reward}</span>
            </div>
            <div className="mt-1 pl-5.5 text-[11px] text-subtle">{q.hint}</div>
            {!q.done && q.target > 1 && <div className="mt-1.5 pl-5.5"><Progress value={(q.current / q.target) * 100} height={3} /></div>}
          </div>
        ))}
      </div>
    </div>
  );
}

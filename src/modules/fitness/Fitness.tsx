import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { addDays, format, parseISO, startOfWeek, subDays, subWeeks } from 'date-fns';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Dumbbell, Plus, LayoutDashboard, ListChecks, Library, Ruler, Apple, Flame, Trophy, Activity, Check, X, Pencil, Play, Copy, Droplets, ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { db } from '@/db/db';
import { repo } from '@/db/repo';
import { MUSCLES, ROUTINE_KIND, type BodyMetric, type Exercise, type Meal, type Routine, type Workout } from '@/db/schema';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Progress, Segmented, Select, TagInput, Textarea, confirm, fadeUp, stagger } from '@/design/ui';
import { DataTable, EntityModal, StatTile, chartAxis, chartTip, useRows, type EditState, type FieldDef } from '@/design/records';
import { saveSettings, useSettings, useToday } from '@/hooks';
import { award, revoke } from '@/services/xp';
import { TEMPLATES, createFromTemplate, e1rm, ensureExerciseLibrary, personalRecords, volume, weekStreak } from '@/services/fitness';
import { cn, dayKey, uid } from '@/lib/utils';
import { toast } from 'sonner';

type Tab = 'dashboard' | 'log' | 'routines' | 'exercises' | 'body' | 'nutrition';
const exerciseFields: FieldDef[] = [
  { key: 'name', label: 'Exercise', type: 'text', required: true, span: 2 },
  { key: 'muscle', label: 'Muscle group', type: 'select', options: MUSCLES, required: true },
  { key: 'equipment', label: 'Equipment', type: 'text' },
  { key: 'media', label: 'Image / video URL', type: 'url', span: 2 },
  { key: 'notes', label: 'Form cues & notes', type: 'textarea' },
];
const bodyFields = (u: string): FieldDef[] => [
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'weight', label: `Weight (${u})`, type: 'number', min: 0 },
  { key: 'bodyFat', label: 'Body fat % (estimate)', type: 'number', min: 0, max: 70 },
  { key: 'height', label: 'Height (cm)', type: 'number', min: 0 },
  { key: 'waist', label: 'Waist (cm)', type: 'number', min: 0 },
  { key: 'chest', label: 'Chest (cm)', type: 'number', min: 0 },
  { key: 'arm', label: 'Arm (cm)', type: 'number', min: 0 },
  { key: 'hips', label: 'Hips (cm)', type: 'number', min: 0 },
  { key: 'photo', label: 'Progress photo (stays on this device)', type: 'image', span: 3 },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const mealFields: FieldDef[] = [
  { key: 'name', label: 'Food', type: 'text', required: true, span: 2 },
  { key: 'meal', label: 'Meal', type: 'select', options: ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Pre-workout', 'Post-workout'], required: true },
  { key: 'calories', label: 'Calories (kcal)', type: 'number', min: 0 },
  { key: 'protein', label: 'Protein (g)', type: 'number', min: 0 },
  { key: 'carbs', label: 'Carbs (g)', type: 'number', min: 0 },
  { key: 'fat', label: 'Fat (g)', type: 'number', min: 0 },
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

export default function Fitness() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'dashboard');
  const s = useSettings();
  const exercises = useRows<Exercise>('exercises', undefined, (a, b) => a.name.localeCompare(b.name));
  const routines = useRows<Routine>('routines');
  const workouts = useRows<Workout>('workouts', undefined, (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const [logging, setLogging] = useState<Workout | 'new' | null>(params.get('log') === '1' ? 'new' : null);
  const [logRoutine, setLogRoutine] = useState<Routine | null>(null);
  useEffect(() => {
    ensureExerciseLibrary();
  }, []);
  useEffect(() => {
    if (params.get('log') === '1') { setTab('log'); setParams((p) => { p.delete('log'); return p; }, { replace: true }); }
  }, [params, setParams]);
  const units = s?.fitness?.units ?? 'kg';
  const exMap = useMemo(() => Object.fromEntries((exercises ?? []).map((e) => [e.id, e])), [exercises]);
  const startLog = (r: Routine | null) => { setLogRoutine(r); setLogging('new'); setTab('log'); };

  return (
    <>
      <PageHeader eyebrow="Growth" title="Fitness & Gym" icon={Dumbbell} description="Training, strength and nutrition. Every number here is one you logged."
        actions={<Button variant="primary" icon={Play} onClick={() => startLog(null)}>Log workout</Button>} />
      <div className="mb-4 overflow-x-auto">
        <Segmented layoutId="fit-tab" value={tab} onChange={(t) => { setTab(t); if (t !== 'log') setLogging(null); }} options={[
          { value: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }, { value: 'log', label: 'Workouts', icon: ListChecks }, { value: 'routines', label: 'Routines', icon: Copy },
          { value: 'exercises', label: 'Exercises', icon: Library }, { value: 'body', label: 'Body', icon: Ruler }, { value: 'nutrition', label: 'Nutrition', icon: Apple },
        ]} />
      </div>
      {tab === 'dashboard' && <Dashboard workouts={workouts ?? []} exMap={exMap} units={units} target={s?.fitness?.weeklyWorkoutTarget ?? 4} />}
      {tab === 'log' && (logging ? <Logger key={logging === 'new' ? 'new' + (logRoutine?.id ?? '') : logging.id} initial={logging === 'new' ? null : logging} routine={logRoutine} exercises={exercises ?? []} exMap={exMap} units={units} workouts={workouts ?? []} onDone={() => { setLogging(null); setLogRoutine(null); }} /> : <History workouts={workouts ?? []} routines={routines ?? []} exMap={exMap} units={units} onOpen={(w) => setLogging(w)} onStart={startLog} />)}
      {tab === 'routines' && <Routines routines={routines ?? []} exercises={exercises ?? []} exMap={exMap} units={units} onStart={startLog} />}
      {tab === 'exercises' && <Exercises exercises={exercises ?? []} workouts={workouts ?? []} units={units} />}
      {tab === 'body' && <Body units={units} />}
      {tab === 'nutrition' && <Nutrition />}
    </>
  );
}

/* ───────────────────────── Dashboard ───────────────────────── */
function Dashboard({ workouts, exMap, units, target }: { workouts: Workout[]; exMap: Record<string, Exercise>; units: string; target: number }) {
  const done = workouts.filter((w) => w.completed);
  const weekStart = dayKey(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const thisWeek = done.filter((w) => w.date >= weekStart);
  const prs = personalRecords(done);
  const [exId, setExId] = useState<string>('');
  const weeks = Array.from({ length: 10 }, (_, i) => {
    const st = startOfWeek(subWeeks(new Date(), 9 - i), { weekStartsOn: 1 });
    const k = dayKey(st), e = dayKey(addDays(st, 7));
    const ws = done.filter((w) => w.date >= k && w.date < e);
    return { label: format(st, 'd MMM'), volume: Math.round(ws.reduce((a, w) => a + volume(w), 0)), sessions: ws.length };
  });
  const since = dayKey(subDays(new Date(), 30));
  const muscle: Record<string, number> = {};
  for (const w of done.filter((x) => x.date >= since)) for (const st of w.sets.filter((x) => x.done)) { const m = exMap[st.exerciseId]?.muscle ?? 'Other'; muscle[m] = (muscle[m] ?? 0) + 1; }
  const muscleData = Object.entries(muscle).sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ m, sets: n }));
  const trained = [...new Set(done.flatMap((w) => w.sets.map((x) => x.exerciseId)))].filter((id) => exMap[id]);
  const sel = exId || trained[0] || '';
  const progression = [...done].reverse().map((w) => ({ date: format(parseISO(w.date), 'd MMM'), e1rm: Math.round(Math.max(0, ...w.sets.filter((x) => x.exerciseId === sel && x.done).map((x) => e1rm(x.weight, x.reps)))) })).filter((p) => p.e1rm > 0);
  const lastWeekVol = weeks[weeks.length - 1].volume;

  if (!done.length) return <div className="card"><EmptyState icon={Dumbbell} title="No workouts logged yet" body="Start a workout from a routine or from scratch. Strength, volume and PRs build up from your sets." className="py-14" /></div>;
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="space-y-4">
      <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="This week" value={`${thisWeek.length}/${target}`} sub="workouts vs your target" icon={Activity} tone={thisWeek.length >= target ? 'good' : undefined} />
        <StatTile label="Week streak" value={weekStreak(done, target)} sub={`weeks hitting ${target}+`} icon={Flame} />
        <StatTile label="Total workouts" value={done.length} icon={Dumbbell} />
        <StatTile label="Volume this week" value={`${lastWeekVol.toLocaleString()} ${units}`} sub="weight × reps" icon={Activity} />
      </motion.div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <motion.div variants={fadeUp}><Card title="Weekly training volume" icon={Activity}><div className="h-[200px]"><ResponsiveContainer><BarChart data={weeks}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} /><YAxis width={44} {...chartAxis} /><Tooltip {...chartTip} /><Bar dataKey="volume" name={`Volume (${units})`} fill="var(--accent)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card></motion.div>
        <motion.div variants={fadeUp}><Card title="Training frequency" icon={ListChecks}><div className="h-[200px]"><ResponsiveContainer><BarChart data={weeks}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} /><YAxis allowDecimals={false} width={24} {...chartAxis} /><Tooltip {...chartTip} /><Bar dataKey="sessions" name="Workouts" fill="var(--accent-2)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card></motion.div>
        <motion.div variants={fadeUp}>
          <Card title="Strength progression (est. 1RM)" icon={Trophy} action={trained.length > 0 && <Select value={sel} onChange={(e) => setExId(e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Exercise">{trained.map((id) => <option key={id} value={id}>{exMap[id].name}</option>)}</Select>}>
            {progression.length < 2 ? <EmptyState icon={Trophy} title="Log this exercise in two or more sessions to see a trend" /> : <div className="h-[200px]"><ResponsiveContainer><LineChart data={progression}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" {...chartAxis} /><YAxis width={36} domain={['auto', 'auto']} {...chartAxis} /><Tooltip {...chartTip} /><Line type="monotone" dataKey="e1rm" name={`e1RM (${units})`} stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div>}
            <div className="mt-1 flex items-center gap-1 text-[11px] text-subtle"><Info size={11} /> Estimated with the Epley formula. It's a rough guide, not a tested max.</div>
          </Card>
        </motion.div>
        <motion.div variants={fadeUp}>
          <Card title="Muscle group distribution (sets, 30 days)" icon={Dumbbell}>
            {!muscleData.length ? <EmptyState icon={Dumbbell} title="No sets in the last 30 days" /> : muscleData.map((d) => (
              <div key={d.m} className="mb-2"><div className="mb-1 flex justify-between text-[12.5px]"><span>{d.m}</span><span className="num text-subtle">{d.sets} sets</span></div><Progress value={(d.sets / muscleData[0].sets) * 100} height={4} /></div>
            ))}
          </Card>
        </motion.div>
      </div>
      <motion.div variants={fadeUp}>
        <Card title="Personal records" icon={Trophy}>
          {!Object.keys(prs).length ? <EmptyState icon={Trophy} title="No PRs yet" /> : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(prs).filter(([id]) => exMap[id]).sort((a, b) => b[1].e1rm - a[1].e1rm).slice(0, 12).map(([id, p]) => (
                <div key={id} className="rounded-lg border border-line bg-s2/60 p-3"><div className="truncate text-[12.5px] text-muted">{exMap[id].name}</div><div className="num text-[17px] font-semibold">{p.weight} {units} × {p.reps}</div><div className="text-[11px] text-subtle">e1RM {Math.round(p.e1rm)} · {format(parseISO(p.date), 'd MMM')}</div></div>
              ))}
            </div>
          )}
        </Card>
      </motion.div>
    </motion.div>
  );
}

/* ───────────────────────── Logger ───────────────────────── */
function Logger({ initial, routine, exercises, exMap, units, workouts, onDone }: { initial: Workout | null; routine: Routine | null; exercises: Exercise[]; exMap: Record<string, Exercise>; units: string; workouts: Workout[]; onDone: () => void }) {
  const today = useToday();
  const [w, setW] = useState(() => initial ? { ...initial } : {
    date: today, name: routine?.name ?? 'Workout', routineId: routine?.id ?? null, kind: routine?.kind ?? ('Custom' as Routine['kind']), durationMin: null as number | null, notes: '', completed: false,
    sets: (routine?.items ?? []).flatMap((it) => Array.from({ length: it.sets }, () => ({ id: uid(), exerciseId: it.exerciseId, weight: it.weight ?? 0, reps: parseInt(it.reps) || 0, done: false }))),
  });
  const [addEx, setAddEx] = useState('');
  const prs = useMemo(() => personalRecords(workouts.filter((x) => x.id !== initial?.id)), [workouts, initial?.id]);
  const groups = [...new Set(w.sets.map((s) => s.exerciseId))];
  const upd = (id: string, patch: Partial<Workout['sets'][number]>) => setW({ ...w, sets: w.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const lastFor = (exId: string) => workouts.find((x) => x.id !== initial?.id && x.sets.some((s) => s.exerciseId === exId && s.done));
  const save = async (complete: boolean) => {
    if (!w.sets.length && complete) return toast.error('Add at least one exercise');
    const data = { ...w, completed: complete || w.completed, name: w.name.trim() || 'Workout' };
    const saved = initial ? await repo('workouts').update(initial.id, data) : await repo('workouts').create(data);
    if (saved.completed) await award('workout', saved.id, `Workout: ${saved.name}`);
    else await revoke('workout', saved.id);
    const newPRs = saved.completed ? saved.sets.filter((s) => s.done && e1rm(s.weight, s.reps) > (prs[s.exerciseId]?.e1rm ?? 0) && prs[s.exerciseId]).map((s) => exMap[s.exerciseId]?.name) : [];
    toast.success(complete ? `Workout logged${newPRs.length ? ` · new PR: ${[...new Set(newPRs)].join(', ')} 🏆` : ''}` : 'Saved as in progress');
    onDone();
  };
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        <div className="card flex flex-wrap items-end gap-3 p-4">
          <Field label="Workout" className="min-w-[180px] flex-1"><Input value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} /></Field>
          <Field label="Date"><Input type="date" value={w.date} onChange={(e) => setW({ ...w, date: e.target.value })} /></Field>
          <Field label="Type"><Select value={w.kind} onChange={(e) => setW({ ...w, kind: e.target.value as Routine['kind'] })}>{ROUTINE_KIND.map((k) => <option key={k}>{k}</option>)}</Select></Field>
          <Field label="Duration (min)"><Input type="number" min={0} className="w-24" value={w.durationMin ?? ''} onChange={(e) => setW({ ...w, durationMin: e.target.value ? +e.target.value : null })} /></Field>
        </div>
        <AnimatePresence initial={false}>
          {groups.map((exId) => {
            const sets = w.sets.filter((s) => s.exerciseId === exId);
            const last = lastFor(exId);
            const lastSets = last?.sets.filter((s) => s.exerciseId === exId && s.done) ?? [];
            return (
              <motion.div key={exId} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="card p-4">
                <div className="mb-2 flex items-center gap-2">
                  <span className="flex-1 text-[14.5px] font-semibold">{exMap[exId]?.name ?? 'Exercise'}</span>
                  {exMap[exId] && <Badge>{exMap[exId].muscle}</Badge>}
                  {prs[exId] && <span className="text-[11px] text-subtle">PR {prs[exId].weight}×{prs[exId].reps}</span>}
                  <Button size="icon-sm" variant="ghost" icon={X} aria-label="Remove exercise" onClick={() => setW({ ...w, sets: w.sets.filter((s) => s.exerciseId !== exId) })} />
                </div>
                {lastSets.length > 0 && <div className="mb-2 text-[11.5px] text-subtle">Last time ({format(parseISO(last!.date), 'd MMM')}): {lastSets.map((s) => `${s.weight}×${s.reps}`).join(', ')}</div>}
                <div className="grid grid-cols-[28px_1fr_1fr_36px_28px] items-center gap-2 text-[11px] text-subtle"><span>Set</span><span>{units}</span><span>Reps</span><span>Done</span><span /></div>
                {sets.map((st, i) => (
                  <div key={st.id} className={cn('mt-1.5 grid grid-cols-[28px_1fr_1fr_36px_28px] items-center gap-2 rounded-md', st.done && 'bg-success/5')}>
                    <span className="num text-center text-[12.5px] text-muted">{i + 1}</span>
                    <Input type="number" inputMode="decimal" min={0} step="any" value={st.weight || ''} onChange={(e) => upd(st.id, { weight: Math.max(0, +e.target.value) })} aria-label="Weight" className="h-8 py-1" />
                    <Input type="number" inputMode="numeric" min={0} value={st.reps || ''} onChange={(e) => upd(st.id, { reps: Math.max(0, Math.round(+e.target.value)) })} aria-label="Reps" className="h-8 py-1" />
                    <button onClick={() => upd(st.id, { done: !st.done })} className={cn('grid h-8 w-9 place-items-center rounded-md border transition-colors', st.done ? 'border-transparent bg-success/80 text-white' : 'border-line text-subtle hover:border-line-strong')} aria-label="Mark set done" aria-pressed={st.done}><Check size={15} /></button>
                    <button onClick={() => setW({ ...w, sets: w.sets.filter((x) => x.id !== st.id) })} className="text-subtle hover:text-danger" aria-label="Remove set"><X size={14} /></button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" icon={Plus} className="mt-2" onClick={() => { const prev = sets[sets.length - 1]; setW({ ...w, sets: [...w.sets, { id: uid(), exerciseId: exId, weight: prev?.weight ?? 0, reps: prev?.reps ?? 0, done: false }] }); }}>Add set</Button>
              </motion.div>
            );
          })}
        </AnimatePresence>
        <div className="card flex gap-2 p-3">
          <Select value={addEx} onChange={(e) => setAddEx(e.target.value)} aria-label="Add exercise"><option value="">Add exercise…</option>{exercises.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.muscle}</option>)}</Select>
          <Button icon={Plus} disabled={!addEx} onClick={() => { setW({ ...w, sets: [...w.sets, { id: uid(), exerciseId: addEx, weight: 0, reps: 0, done: false }] }); setAddEx(''); }}>Add</Button>
        </div>
      </div>
      <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <Card title="Session" icon={Activity}>
          <div className="mb-3 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-md bg-s2 p-2"><div className="eyebrow">Sets done</div><div className="num text-[17px] font-semibold">{w.sets.filter((s) => s.done).length}/{w.sets.length}</div></div>
            <div className="rounded-md bg-s2 p-2"><div className="eyebrow">Volume</div><div className="num text-[17px] font-semibold">{Math.round(volume(w as Workout)).toLocaleString()}</div></div>
          </div>
          <Textarea rows={3} value={w.notes} onChange={(e) => setW({ ...w, notes: e.target.value })} placeholder="How did it feel?" />
          <div className="mt-3 flex flex-col gap-2">
            <Button variant="primary" icon={Check} onClick={() => save(true)}>Finish workout</Button>
            <Button onClick={() => save(false)}>Save, finish later</Button>
            <Button variant="ghost" onClick={onDone}>Cancel</Button>
            {initial && <Button variant="ghost" className="text-danger" onClick={async () => { if (await confirm({ title: 'Move workout to Trash?', danger: true, confirmLabel: 'Move to Trash' })) { await repo('workouts').remove(initial.id); await revoke('workout', initial.id); onDone(); } }}>Delete workout</Button>}
          </div>
        </Card>
      </div>
    </div>
  );
}

function History({ workouts, routines, exMap, units, onOpen, onStart }: { workouts: Workout[]; routines: Routine[]; exMap: Record<string, Exercise>; units: string; onOpen: (w: Workout) => void; onStart: (r: Routine | null) => void }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={Play} onClick={() => onStart(null)}>Empty workout</Button>
        {routines.map((r) => <Button key={r.id} icon={Play} onClick={() => onStart(r)}>{r.name}</Button>)}
      </div>
      {!workouts.length ? <div className="card"><EmptyState icon={ListChecks} title="No workouts yet" /></div> : (
        <div className="space-y-2">
          {workouts.slice(0, 60).map((w) => {
            const exIds = [...new Set(w.sets.map((s) => s.exerciseId))];
            return (
              <button key={w.id} onClick={() => onOpen(w)} className="card flex w-full items-center gap-4 p-3.5 text-left hover:border-line-strong">
                <div className="w-12 text-center"><div className="text-[18px] leading-none font-semibold">{format(parseISO(w.date), 'd')}</div><div className="text-[10.5px] text-subtle uppercase">{format(parseISO(w.date), 'MMM')}</div></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[14px] font-medium">{w.name}{!w.completed && <Badge color="var(--warning)">in progress</Badge>}</div>
                  <div className="truncate text-[12px] text-subtle">{exIds.map((id) => exMap[id]?.name).filter(Boolean).join(' · ') || 'No exercises'}</div>
                </div>
                <div className="hidden text-right text-[12px] text-muted sm:block"><div className="num">{w.sets.filter((s) => s.done).length} sets</div><div className="num text-subtle">{Math.round(volume(w)).toLocaleString()} {units}</div></div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── Routines ───────────────────────── */
function Routines({ routines, exercises, exMap, units, onStart }: { routines: Routine[]; exercises: Exercise[]; exMap: Record<string, Exercise>; units: string; onStart: (r: Routine) => void }) {
  const [edit, setEdit] = useState<Routine | 'new' | null>(null);
  return (
    <div className="space-y-4">
      <Card title="Start from a template" icon={Copy}>
        <div className="flex flex-wrap gap-2">
          {TEMPLATES.map((t) => <Button key={t.name} size="sm" icon={Plus} onClick={async () => { const r = await createFromTemplate(t); toast.success(`${r.name} routine created. Edit it to fit you.`); }}>{t.name}</Button>)}
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setEdit('new')}>Custom routine</Button>
        </div>
        <p className="mt-2 text-[11.5px] text-subtle">Templates are generic starting points, not training advice. Adjust sets and reps to suit you.</p>
      </Card>
      {!routines.length ? <div className="card"><EmptyState icon={Copy} title="No routines yet" /></div> : (
        <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {routines.map((r) => (
            <motion.div key={r.id} variants={fadeUp} className="card p-4">
              <div className="mb-2 flex items-center gap-2"><span className="flex-1 text-[15px] font-semibold">{r.name}</span><Badge>{r.kind}</Badge><Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => setEdit(r)} aria-label="Edit routine" /></div>
              <div className="mb-3 space-y-1">{r.items.map((it) => <div key={it.id} className="flex justify-between text-[12.5px]"><span className="truncate text-muted">{exMap[it.exerciseId]?.name ?? 'Deleted exercise'}</span><span className="num text-subtle">{it.sets}×{it.reps}{it.weight ? ` @ ${it.weight}${units}` : ''}</span></div>)}</div>
              <Button size="sm" variant="primary" icon={Play} onClick={() => onStart(r)}>Start</Button>
            </motion.div>
          ))}
        </motion.div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'New routine' : 'Edit routine'} size="lg">{edit && <RoutineEditor key={edit === 'new' ? 'n' : edit.id} routine={edit === 'new' ? null : edit} exercises={exercises} units={units} onDone={() => setEdit(null)} />}</Modal>
    </div>
  );
}

function RoutineEditor({ routine, exercises, units, onDone }: { routine: Routine | null; exercises: Exercise[]; units: string; onDone: () => void }) {
  const [r, setR] = useState({ name: routine?.name ?? '', kind: routine?.kind ?? ('Custom' as Routine['kind']), items: routine?.items ?? [], notes: routine?.notes ?? '' });
  const upd = (id: string, p: Partial<Routine['items'][number]>) => setR({ ...r, items: r.items.map((i) => (i.id === id ? { ...i, ...p } : i)) });
  const save = async () => {
    if (!r.name.trim()) return toast.error('Name your routine');
    if (routine) await repo('routines').update(routine.id, r); else await repo('routines').create(r);
    toast.success('Routine saved');
    onDone();
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3"><Field label="Name"><Input autoFocus value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field><Field label="Type"><Select value={r.kind} onChange={(e) => setR({ ...r, kind: e.target.value as Routine['kind'] })}>{ROUTINE_KIND.map((k) => <option key={k}>{k}</option>)}</Select></Field></div>
      <div className="grid grid-cols-[1fr_56px_70px_70px_60px_24px] gap-2 text-[11px] text-subtle"><span>Exercise</span><span>Sets</span><span>Reps</span><span>{units}</span><span>Rest s</span><span /></div>
      {r.items.map((it) => (
        <div key={it.id} className="grid grid-cols-[1fr_56px_70px_70px_60px_24px] items-center gap-2">
          <Select value={it.exerciseId} onChange={(e) => upd(it.id, { exerciseId: e.target.value })} className="h-8 py-1 text-[12.5px]">{exercises.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select>
          <Input type="number" min={1} max={20} value={it.sets} onChange={(e) => upd(it.id, { sets: Math.max(1, Math.min(20, +e.target.value || 1)) })} className="h-8 py-1" />
          <Input value={it.reps} onChange={(e) => upd(it.id, { reps: e.target.value })} className="h-8 py-1" />
          <Input type="number" min={0} value={it.weight ?? ''} onChange={(e) => upd(it.id, { weight: e.target.value ? +e.target.value : null })} className="h-8 py-1" />
          <Input type="number" min={0} value={it.rest} onChange={(e) => upd(it.id, { rest: Math.max(0, +e.target.value || 0) })} className="h-8 py-1" />
          <button onClick={() => setR({ ...r, items: r.items.filter((x) => x.id !== it.id) })} className="text-subtle hover:text-danger" aria-label="Remove"><X size={14} /></button>
        </div>
      ))}
      <Button size="sm" icon={Plus} disabled={!exercises.length} onClick={() => setR({ ...r, items: [...r.items, { id: uid(), exerciseId: exercises[0].id, sets: 3, reps: '8-12', weight: null, rest: 90, notes: '' }] })}>Add exercise</Button>
      <Field label="Notes"><Textarea rows={2} value={r.notes} onChange={(e) => setR({ ...r, notes: e.target.value })} /></Field>
      <div className="-mx-5 -mb-4 flex justify-end gap-2 border-t border-line px-5 py-3">
        {routine && <Button variant="ghost" size="sm" className="mr-auto text-danger" onClick={async () => { if (await confirm({ title: 'Move routine to Trash?', danger: true, confirmLabel: 'Move to Trash' })) { await repo('routines').remove(routine.id); onDone(); } }}>Delete</Button>}
        <Button variant="primary" onClick={save}>Save routine</Button>
      </div>
    </div>
  );
}

/* ───────────────────────── Exercises ───────────────────────── */
function Exercises({ exercises, workouts, units }: { exercises: Exercise[]; workouts: Workout[]; units: string }) {
  const [edit, setEdit] = useState<EditState>(null);
  const [muscle, setMuscle] = useState('all');
  const prs = personalRecords(workouts);
  const list = exercises.filter((e) => muscle === 'all' || e.muscle === muscle);
  return (
    <Card title={`Exercise library · ${exercises.length}`} icon={Library} action={<div className="flex gap-2"><Select value={muscle} onChange={(e) => setMuscle(e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Muscle"><option value="all">All muscles</option>{MUSCLES.map((m) => <option key={m}>{m}</option>)}</Select><Button size="sm" variant="primary" icon={Plus} onClick={() => setEdit('new')}>Add</Button></div>}>
      <DataTable rows={list} icon={Library} empty="No exercises" onOpen={setEdit} columns={[
        { label: 'Exercise', render: (e) => <div className="flex items-center gap-2">{e.media && /\.(png|jpe?g|gif|webp)$/i.test(e.media) && <img src={e.media} alt="" className="h-8 w-8 rounded object-cover" />}<span className="font-medium">{e.name}</span></div> },
        { label: 'Muscle', render: (e) => <Badge>{e.muscle}</Badge> },
        { label: 'Equipment', render: (e) => e.equipment || '—', hideMobile: true },
        { label: 'Best', render: (e) => (prs[e.id] ? <span className="num">{prs[e.id].weight}{units} × {prs[e.id].reps}</span> : <span className="text-subtle">—</span>) },
      ]} />
      <EntityModal state={edit} onClose={() => setEdit(null)} title="exercise" noun="exercise" table="exercises" fields={exerciseFields} />
    </Card>
  );
}

/* ───────────────────────── Body ───────────────────────── */
function Body({ units }: { units: string }) {
  const rows = useRows<BodyMetric>('bodyMetrics', undefined, (a, b) => b.date.localeCompare(a.date));
  const [edit, setEdit] = useState<EditState>(null);
  const series = [...(rows ?? [])].reverse().filter((r) => r.weight != null).map((r) => ({ date: format(parseISO(r.date), 'd MMM'), weight: r.weight }));
  const photos = (rows ?? []).filter((r) => r.photo);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-lg border border-line bg-s1/70 px-3.5 py-2.5 text-[12.5px] text-muted"><Info size={14} className="shrink-0" /> Body tracking is optional and entirely yours. Nothing is required, and nothing is judged.</div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Weight trend" icon={Ruler}>{series.length < 2 ? <EmptyState icon={Ruler} title="Log weight twice to see a trend" /> : <div className="h-[200px]"><ResponsiveContainer><LineChart data={series}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" {...chartAxis} /><YAxis width={36} domain={['auto', 'auto']} {...chartAxis} /><Tooltip {...chartTip} /><Line type="monotone" dataKey="weight" name={units} stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div>}</Card>
        <Card title="Progress photos" icon={Ruler}>{!photos.length ? <EmptyState icon={Ruler} title="No photos" body="Add one to any measurement entry. It's stored only on this device." /> : <div className="grid grid-cols-3 gap-2">{photos.slice(0, 9).map((p) => <button key={p.id} onClick={() => setEdit(p)} className="relative overflow-hidden rounded-lg"><img src={p.photo!} alt={`Progress ${p.date}`} className="aspect-square w-full object-cover" /><span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px]">{format(parseISO(p.date), 'd MMM yy')}</span></button>)}</div>}</Card>
      </div>
      <Card title="Measurements" icon={Ruler} action={<Button size="sm" variant="primary" icon={Plus} onClick={() => setEdit('new')}>Add entry</Button>}>
        <DataTable rows={rows} icon={Ruler} empty="No measurements logged" onOpen={setEdit} columns={[
          { label: 'Date', render: (r) => <span className="num">{format(parseISO(r.date), 'd MMM yyyy')}</span> },
          { label: 'Weight', render: (r) => (r.weight != null ? `${r.weight} ${units}` : '—') },
          { label: 'Body fat', render: (r) => (r.bodyFat != null ? `${r.bodyFat}%` : '—') },
          { label: 'Waist', render: (r) => (r.waist != null ? `${r.waist} cm` : '—'), hideMobile: true },
          { label: 'Arm', render: (r) => (r.arm != null ? `${r.arm} cm` : '—'), hideMobile: true },
          { label: 'Notes', render: (r) => <span className="text-muted">{r.notes || '—'}</span>, hideMobile: true },
        ]} />
      </Card>
      <EntityModal state={edit} onClose={() => setEdit(null)} title="measurement" noun="measurement" table="bodyMetrics" fields={bodyFields(units)} defaults={{ date: dayKey() }} />
    </div>
  );
}

/* ───────────────────────── Nutrition ───────────────────────── */
function Nutrition() {
  const s = useSettings();
  const [date, setDate] = useState(dayKey());
  const meals = useRows<Meal>('meals', (m) => m.date === date, (a, b) => a.createdAt - b.createdAt, [date]);
  const life = useLiveQuery(() => db.lifestyle.get(date), [date]);
  const [edit, setEdit] = useState<EditState>(null);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const f = s?.fitness;
  const sum = (k: 'calories' | 'protein' | 'carbs' | 'fat') => (meals ?? []).reduce((a, m) => a + (m[k] ?? 0), 0);
  const water = life?.waterMl ?? 0;
  const addWater = async (ml: number) => {
    const now = Date.now();
    if (life) await repo('lifestyle').update(date, { waterMl: Math.max(0, water + ml) });
    else await repo('lifestyle').put({ id: date, createdAt: now, updatedAt: now, waterMl: Math.max(0, ml) });
  };
  const macro = (label: string, val: number, target: number | null | undefined, unit: string) => (
    <div key={label} className="rounded-lg border border-line bg-s2/60 p-3">
      <div className="eyebrow">{label}</div>
      <div className="num text-[18px] font-semibold">{Math.round(val)}<span className="text-[12px] text-subtle">{target ? ` / ${target}` : ''} {unit}</span></div>
      {target ? <Progress value={(val / target) * 100} height={4} className="mt-1.5" color={val > target * 1.1 ? 'var(--warning)' : undefined} /> : <div className="mt-1 text-[10.5px] text-subtle">No target set</div>}
    </div>
  );
  const byMeal = (meals ?? []).reduce<Record<string, Meal[]>>((a, m) => ((a[m.meal] ??= []).push(m), a), {});
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-line bg-s1">
          <Button variant="ghost" size="icon" icon={ChevronLeft} onClick={() => setDate(dayKey(addDays(parseISO(date), -1)))} aria-label="Previous day" />
          <span className="px-2 text-[13px] font-medium">{date === dayKey() ? 'Today' : format(parseISO(date), 'EEE d MMM')}</span>
          <Button variant="ghost" size="icon" icon={ChevronRight} onClick={() => setDate(dayKey(addDays(parseISO(date), 1)))} aria-label="Next day" />
        </div>
        <div className="flex-1" />
        <Button variant="ghost" size="sm" onClick={() => setTargetsOpen(true)}>Targets & preferences</Button>
        <Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>Add food</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {macro('Calories', sum('calories'), f?.calories, 'kcal')}
        {macro('Protein', sum('protein'), f?.protein, 'g')}
        {macro('Carbs', sum('carbs'), f?.carbs, 'g')}
        {macro('Fat', sum('fat'), f?.fat, 'g')}
        <div className="rounded-lg border border-line bg-s2/60 p-3">
          <div className="eyebrow flex items-center gap-1"><Droplets size={10} /> Water</div>
          <div className="num text-[18px] font-semibold">{(water / 1000).toFixed(2)}<span className="text-[12px] text-subtle">{f?.waterMl ? ` / ${(f.waterMl / 1000).toFixed(1)}` : ''} L</span></div>
          <div className="mt-1.5 flex gap-1"><button onClick={() => addWater(250)} className="rounded border border-line px-1.5 text-[11px] hover:border-line-strong">+250</button><button onClick={() => addWater(500)} className="rounded border border-line px-1.5 text-[11px] hover:border-line-strong">+500</button><button onClick={() => addWater(-250)} className="rounded border border-line px-1.5 text-[11px] text-subtle hover:border-line-strong">−</button></div>
        </div>
      </div>
      {(f?.exclusions?.length ?? 0) > 0 && <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-subtle">Excluding: {f!.exclusions.map((x) => <Badge key={x}>{x}</Badge>)}</div>}
      {!meals?.length ? <div className="card"><EmptyState icon={Apple} title="Nothing logged for this day" /></div> : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {Object.entries(byMeal).map(([meal, list]) => (
            <Card key={meal} title={meal} icon={Apple}>
              {list.map((m) => (
                <button key={m.id} onClick={() => setEdit(m)} className="flex w-full items-center gap-2 border-b border-line py-1.5 text-left text-[13px] last:border-0 hover:bg-s2">
                  <span className="flex-1 truncate">{m.name}</span>
                  <span className="num text-[11.5px] text-subtle">{m.calories != null ? `${m.calories} kcal` : ''}{m.protein != null ? ` · ${m.protein}g P` : ''}</span>
                </button>
              ))}
            </Card>
          ))}
        </div>
      )}
      <EntityModal state={edit} onClose={() => setEdit(null)} title="food" noun="food" table="meals" fields={mealFields} defaults={{ date, meal: new Date().getHours() < 11 ? 'Breakfast' : new Date().getHours() < 16 ? 'Lunch' : new Date().getHours() < 22 ? 'Dinner' : 'Snack' }} />
      <Modal open={targetsOpen} onClose={() => setTargetsOpen(false)} title="Nutrition targets & preferences">{targetsOpen && s && <Targets onDone={() => setTargetsOpen(false)} />}</Modal>
    </div>
  );
}

function Targets({ onDone }: { onDone: () => void }) {
  const s = useSettings()!;
  const [v, setV] = useState(s.fitness);
  const n = (k: 'calories' | 'protein' | 'carbs' | 'fat' | 'waterMl', label: string) => <Field label={label}><Input type="number" min={0} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value ? Math.max(0, +e.target.value) : null })} placeholder="No target" /></Field>;
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] leading-relaxed text-subtle">LIFE OS never prescribes a diet or calculates targets for you. Leave these blank, or enter numbers you've chosen yourself or with a professional.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{n('calories', 'Calories (kcal)')}{n('protein', 'Protein (g)')}{n('carbs', 'Carbs (g)')}{n('fat', 'Fat (g)')}{n('waterMl', 'Water (ml)')}
        <Field label="Weight units"><Select value={v.units} onChange={(e) => setV({ ...v, units: e.target.value as 'kg' | 'lb' })}><option value="kg">kg</option><option value="lb">lb</option></Select></Field>
        <Field label="Weekly workout target"><Input type="number" min={0} max={14} value={v.weeklyWorkoutTarget} onChange={(e) => setV({ ...v, weeklyWorkoutTarget: Math.max(0, Math.min(14, Math.round(+e.target.value || 0))) })} /></Field>
      </div>
      <Field label="Dietary preferences"><Input value={v.preferences} onChange={(e) => setV({ ...v, preferences: e.target.value })} placeholder="e.g. Vegetarian, high-protein" /></Field>
      <Field label="Food exclusions"><TagInput value={v.exclusions} onChange={(x) => setV({ ...v, exclusions: x })} placeholder="Add exclusion…" /></Field>
      <div className="flex justify-end"><Button variant="primary" onClick={async () => { await saveSettings({ fitness: v }); toast.success('Saved'); onDone(); }}>Save</Button></div>
    </div>
  );
}

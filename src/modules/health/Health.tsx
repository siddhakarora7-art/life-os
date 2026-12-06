import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { addDays, eachDayOfInterval, format, parseISO, subDays } from 'date-fns';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { HeartPulse, ChevronLeft, ChevronRight, Settings2, Moon, Zap, Smile, Brain, Droplets, Sun, Flower2, MonitorSmartphone, BatteryCharging, Sparkles, Info } from 'lucide-react';
import { db } from '@/db/db';
import { repo } from '@/db/repo';
import type { Lifestyle } from '@/db/schema';
import { Button, Card, EmptyState, Input, Modal, PageHeader, Segmented, Textarea, fadeUp, stagger } from '@/design/ui';
import { Rating, StatTile, chartAxis, chartTip, useRows } from '@/design/records';
import { saveSettings, useSettings } from '@/hooks';
import { dayKey } from '@/lib/utils';
import { toast } from 'sonner';

type Key = Exclude<keyof Lifestyle, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'notes'>;
export const METRICS: { key: Key; label: string; kind: 'rating' | 'hours' | 'minutes' | 'ml'; icon: typeof Moon; color: string; hint?: string }[] = [
  { key: 'sleepHours', label: 'Sleep', kind: 'hours', icon: Moon, color: '#8b7cff' },
  { key: 'sleepQuality', label: 'Sleep quality', kind: 'rating', icon: Moon, color: '#a78bfa' },
  { key: 'energy', label: 'Energy', kind: 'rating', icon: Zap, color: '#f5b44a' },
  { key: 'mood', label: 'Mood', kind: 'rating', icon: Smile, color: '#3ccf91' },
  { key: 'stress', label: 'Stress', kind: 'rating', icon: Brain, color: '#ff7a59', hint: '1 = calm, 5 = very stressed' },
  { key: 'waterMl', label: 'Water', kind: 'ml', icon: Droplets, color: '#4fb8ff' },
  { key: 'outdoorMin', label: 'Outdoors', kind: 'minutes', icon: Sun, color: '#34d399' },
  { key: 'meditationMin', label: 'Meditation', kind: 'minutes', icon: Flower2, color: '#e879f9' },
  { key: 'screenMin', label: 'Screen time', kind: 'minutes', icon: MonitorSmartphone, color: '#9298a8' },
  { key: 'recovery', label: 'Recovery', kind: 'rating', icon: BatteryCharging, color: '#22d3ee' },
  { key: 'wellbeing', label: 'General wellbeing', kind: 'rating', icon: Sparkles, color: '#4f8cff' },
];
const fmt = (kind: string, v: number) => (kind === 'hours' ? `${v.toFixed(1)}h` : kind === 'minutes' ? `${Math.round(v)}m` : kind === 'ml' ? `${(v / 1000).toFixed(1)}L` : v.toFixed(1));

export default function Health() {
  const s = useSettings();
  const enabled = METRICS.filter((m) => (s?.lifestyleMetrics ?? METRICS.map((x) => x.key)).includes(m.key));
  const [date, setDate] = useState(dayKey());
  const [range, setRange] = useState<'7' | '30' | '90'>('30');
  const [config, setConfig] = useState(false);
  const rows = useRows<Lifestyle>('lifestyle');
  const today = dayKey();

  return (
    <>
      <PageHeader eyebrow="Growth" title="Health & Lifestyle" icon={HeartPulse} description="A quick daily check-in. Track only what's useful to you."
        actions={<Button variant="ghost" icon={Settings2} onClick={() => setConfig(true)}>Customize</Button>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[400px_1fr]">
        <div>
          <div className="mb-3 flex items-center rounded-lg border border-line bg-s1">
            <Button variant="ghost" size="icon" icon={ChevronLeft} onClick={() => setDate(dayKey(addDays(parseISO(date), -1)))} aria-label="Previous day" />
            <span className="flex-1 text-center text-[13.5px] font-medium">{date === today ? 'Today' : format(parseISO(date), 'EEEE d MMM')}</span>
            <Button variant="ghost" size="icon" icon={ChevronRight} disabled={date >= today} onClick={() => setDate(dayKey(addDays(parseISO(date), 1)))} aria-label="Next day" />
          </div>
          <CheckIn key={date} date={date} metrics={enabled} />
        </div>
        <Trends rows={rows ?? []} metrics={enabled} range={+range} setRange={setRange} rangeStr={range} />
      </div>
      <Modal open={config} onClose={() => setConfig(false)} title="Choose what to track">
        <p className="mb-3 text-[12.5px] text-subtle">Disabled metrics are hidden from the check-in and charts. Past data is kept.</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {METRICS.map((m) => {
            const on = enabled.some((e) => e.key === m.key);
            return (
              <label key={m.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-s2 px-3 py-2 text-[13px]">
                <input type="checkbox" checked={on} className="accent-[var(--accent)]" onChange={() => saveSettings({ lifestyleMetrics: on ? enabled.filter((e) => e.key !== m.key).map((e) => e.key) : [...enabled.map((e) => e.key), m.key] })} />
                <m.icon size={14} style={{ color: m.color }} /> {m.label}
              </label>
            );
          })}
        </div>
      </Modal>
    </>
  );
}

function CheckIn({ date, metrics }: { date: string; metrics: typeof METRICS }) {
  const rec = useLiveQuery(() => db.lifestyle.get(date), [date]);
  const [notes, setNotes] = useState<string | null>(null);
  useEffect(() => { if (notes === null && rec !== undefined) setNotes(rec?.notes ?? ''); }, [rec, notes]);
  const set = async (patch: Partial<Lifestyle>) => {
    const now = Date.now();
    try {
      if (await db.lifestyle.get(date)) await repo('lifestyle').update(date, patch);
      else await repo('lifestyle').put({ id: date, createdAt: now, updatedAt: now, ...patch });
    } catch (e) { toast.error((e as Error).message); }
  };
  useEffect(() => {
    if (notes === null || notes === (rec?.notes ?? '')) return;
    const h = setTimeout(() => set({ notes }), 600);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);
  if (!metrics.length) return <div className="card"><EmptyState icon={HeartPulse} title="All metrics are disabled" body="Use Customize to choose what to track." /></div>;
  return (
    <Card title="Daily check-in" icon={HeartPulse}>
      <div className="space-y-3.5">
        {metrics.map((m) => {
          const v = rec?.[m.key] as number | null | undefined;
          return (
            <div key={m.key} className="flex items-center gap-3">
              <m.icon size={16} style={{ color: m.color }} className="shrink-0" />
              <div className="min-w-0 flex-1"><div className="text-[13px]">{m.label}</div>{m.hint && <div className="text-[10.5px] text-subtle">{m.hint}</div>}</div>
              {m.kind === 'rating' ? <Rating value={v} onChange={(x) => set({ [m.key]: x })} size={17} /> : (
                <div className="flex items-center gap-1.5">
                  <Input type="number" inputMode="decimal" min={0} step={m.kind === 'hours' ? 0.25 : m.kind === 'ml' ? 250 : 5} className="h-8 w-20 py-1 text-right" value={v ?? ''} aria-label={m.label}
                    onChange={(e) => set({ [m.key]: e.target.value === '' ? null : m.kind === 'hours' ? +e.target.value : Math.round(+e.target.value) })} />
                  <span className="w-6 text-[11px] text-subtle">{m.kind === 'hours' ? 'h' : m.kind === 'ml' ? 'ml' : 'min'}</span>
                </div>
              )}
            </div>
          );
        })}
        <Textarea rows={2} value={notes ?? ''} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth noting about today's health?" aria-label="Notes" />
        <div className="text-[11px] text-subtle">Saves as you go.</div>
      </div>
    </Card>
  );
}

function Trends({ rows, metrics, range, setRange, rangeStr }: { rows: Lifestyle[]; metrics: typeof METRICS; range: number; setRange: (r: '7' | '30' | '90') => void; rangeStr: '7' | '30' | '90' }) {
  const days = useMemo(() => eachDayOfInterval({ start: subDays(new Date(), range - 1), end: new Date() }).map(dayKey), [range]);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const data = days.map((d) => ({ label: format(parseISO(d), range > 30 ? 'd MMM' : 'EEE d'), ...Object.fromEntries(metrics.map((m) => [m.key, (byId[d]?.[m.key] as number | null | undefined) ?? null])) }));
  const avg = (k: Key) => { const v = days.map((d) => byId[d]?.[k] as number | null | undefined).filter((x): x is number => x != null); return v.length ? { v: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : null; };
  const logged = days.filter((d) => byId[d]).length;
  const ratingMetrics = metrics.filter((m) => m.kind === 'rating');
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="space-y-4">
      <div className="flex items-center justify-between"><div className="text-[13px] text-muted">{logged} of {range} days checked in</div><Segmented layoutId="h-range" value={rangeStr} onChange={setRange} options={[{ value: '7', label: 'Week' }, { value: '30', label: 'Month' }, { value: '90', label: '90d' }]} /></div>
      <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.slice(0, 8).map((m) => { const a = avg(m.key); return <StatTile key={m.key} label={`Avg ${m.label.toLowerCase()}`} value={a ? fmt(m.kind, a.v) : '—'} sub={a ? `${a.n} day${a.n === 1 ? '' : 's'} logged` : 'No data'} icon={m.icon} />; })}
      </motion.div>
      {!logged ? <div className="card"><EmptyState icon={HeartPulse} title="No check-ins in this range" /></div> : (
        <>
          {metrics.some((m) => m.key === 'sleepHours') && (
            <motion.div variants={fadeUp}><Card title="Sleep duration" icon={Moon}><div className="h-[180px]"><ResponsiveContainer><LineChart data={data}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} interval="preserveStartEnd" minTickGap={16} /><YAxis width={24} domain={[0, 'auto']} {...chartAxis} /><Tooltip {...chartTip} /><Line type="monotone" dataKey="sleepHours" name="Hours" stroke="#8b7cff" strokeWidth={2} connectNulls dot={range <= 30} /></LineChart></ResponsiveContainer></div></Card></motion.div>
          )}
          {ratingMetrics.length > 0 && (
            <motion.div variants={fadeUp}><Card title="Ratings (1–5)" icon={Smile}>
              <div className="h-[200px]"><ResponsiveContainer><LineChart data={data}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} interval="preserveStartEnd" minTickGap={16} /><YAxis width={20} domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} {...chartAxis} /><Tooltip {...chartTip} />{ratingMetrics.map((m) => <Line key={m.key} type="monotone" dataKey={m.key} name={m.label} stroke={m.color} strokeWidth={2} connectNulls dot={false} />)}</LineChart></ResponsiveContainer></div>
              <div className="mt-2 flex flex-wrap gap-3 text-[11.5px]">{ratingMetrics.map((m) => <span key={m.key} className="flex items-center gap-1.5 text-muted"><span className="h-2 w-2 rounded-full" style={{ background: m.color }} />{m.label}</span>)}</div>
            </Card></motion.div>
          )}
          <div className="flex items-start gap-1.5 text-[11px] text-subtle"><Info size={11} className="mt-0.5 shrink-0" />Lines moving together doesn't mean one causes the other.</div>
        </>
      )}
    </motion.div>
  );
}


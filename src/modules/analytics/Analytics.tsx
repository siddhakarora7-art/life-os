import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartColumn, ChevronLeft, ChevronRight, Download, Lightbulb, Info, Clock, Grid3x3, TrendingUp, SquareCheck, Zap, Dumbbell, GraduationCap, NotebookPen, Moon, Wallet, Target } from 'lucide-react';
import { Button, Card, EmptyState, PageHeader, Progress, Segmented, fadeUp, stagger } from '@/design/ui';
import { StatTile, chartAxis, chartTip, SERIES } from '@/design/records';
import { buildReport, reportMarkdown, shiftPeriod, type Period } from '@/services/reports';
import { useSettings } from '@/hooks';
import { cn, formatMoney, minutesToLabel } from '@/lib/utils';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const OBS_ICON: Record<string, typeof Info> = { postponed: Clock, stale: TrendingUp, overrun: Clock, habit: Target, attention: Lightbulb, goal: Target, money: Wallet, academic: GraduationCap, info: Info };

export default function Analytics() {
  const s = useSettings();
  const cur = s?.currency ?? 'INR';
  const [period, setPeriod] = useState<Period>('week');
  const [anchor, setAnchor] = useState(() => new Date());
  const rep = useLiveQuery(() => buildReport(period, anchor), [period, anchor.getTime()]);
  const isCurrent = rep && rep.range.to >= new Date().toISOString().slice(0, 10) && rep.range.from <= new Date().toISOString().slice(0, 10);
  const exportMd = () => {
    if (!rep) return;
    const blob = new Blob([reportMarkdown(rep, cur)], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `life-os-report-${period}-${rep.range.from}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const k = rep?.kpis;
  const totalAlloc = rep?.allocation.reduce((a, x) => a + x.minutes, 0) ?? 0;
  const heatMax = Math.max(1, ...(rep?.heat.flat() ?? [1]));
  const empty = k && !k.tasksDone && !k.xp && !k.journal && !k.workouts && !k.studyHours;

  return (
    <>
      <PageHeader eyebrow="Insight" title="Analytics" icon={ChartColumn} description="Reports computed from what you've recorded. Nothing is estimated or invented."
        actions={<Button icon={Download} onClick={exportMd} disabled={!rep}>Export report (.md)</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Segmented layoutId="an-period" value={period} onChange={(p) => { setPeriod(p); setAnchor(new Date()); }} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'quarter', label: 'Quarter' }, { value: 'year', label: 'Year' }]} />
        <div className="flex items-center rounded-lg border border-line bg-s1">
          <Button variant="ghost" size="icon" icon={ChevronLeft} onClick={() => setAnchor(shiftPeriod(period, anchor, -1))} aria-label="Previous period" />
          <span className="min-w-40 px-2 text-center text-[13px] font-medium">{rep?.range.label ?? ' '}</span>
          <Button variant="ghost" size="icon" icon={ChevronRight} onClick={() => setAnchor(shiftPeriod(period, anchor, 1))} disabled={!!isCurrent} aria-label="Next period" />
        </div>
        {!isCurrent && <Button variant="ghost" size="sm" onClick={() => setAnchor(new Date())}>Current</Button>}
      </div>

      {rep && k && (
        <motion.div key={period + rep.range.from} initial="hidden" animate="show" variants={stagger()} className="space-y-4">
          <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <StatTile label="Tasks done" value={k.tasksDone} sub={k.completionRate != null ? `${k.completionRate}% of due` : undefined} icon={SquareCheck} />
            <StatTile label="XP" value={k.xp.toLocaleString()} sub={`${k.activeDays} active day${k.activeDays === 1 ? '' : 's'}`} icon={Zap} />
            <StatTile label="Goals achieved" value={k.goalsAchieved} icon={Target} />
            <StatTile label="Workouts" value={k.workouts} icon={Dumbbell} />
            <StatTile label="Study" value={`${k.studyHours}h`} sub={k.practiceHours ? `+${k.practiceHours}h practice` : undefined} icon={GraduationCap} />
            <StatTile label="Journal" value={k.journal} icon={NotebookPen} />
            <StatTile label="Avg sleep" value={k.avgSleep != null ? `${k.avgSleep}h` : '—'} icon={Moon} />
            <StatTile label="Spent" value={formatMoney(k.expenses, cur)} sub={`${formatMoney(k.income, cur)} in`} icon={Wallet} />
          </motion.div>

          {empty ? <div className="card"><EmptyState icon={ChartColumn} title="Nothing recorded in this period" body="Switch periods, or come back once you've logged some activity." /></div> : (
            <>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <motion.div variants={fadeUp} className="lg:col-span-2">
                  <Card title="Activity over the period" icon={TrendingUp}>
                    <div className="h-[220px]"><ResponsiveContainer><AreaChart data={rep.series}><defs><linearGradient id="axp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity={0.4} /><stop offset="1" stopColor="var(--accent)" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} interval="preserveStartEnd" minTickGap={12} /><YAxis width={34} {...chartAxis} /><Tooltip {...chartTip} /><Area type="monotone" dataKey="xp" name="XP" stroke="var(--accent)" strokeWidth={2} fill="url(#axp)" /><Area type="monotone" dataKey="tasks" name="Tasks done" stroke="var(--accent-2)" strokeWidth={2} fillOpacity={0} /></AreaChart></ResponsiveContainer></div>
                  </Card>
                </motion.div>
                <motion.div variants={fadeUp}>
                  <Card title="Observations" icon={Lightbulb}>
                    {!rep.observations.length ? <div className="py-4 text-[12.5px] text-subtle">Nothing stands out in this period.</div> : (
                      <ul className="max-h-[260px] space-y-2 overflow-y-auto">{rep.observations.map((o, i) => { const I = OBS_ICON[o.kind] ?? Info; return <li key={i}><Link to={o.href} className="flex gap-2 rounded-md border border-line bg-s2/60 px-3 py-2 text-[12.5px] leading-relaxed text-muted hover:border-line-strong hover:text-fg"><I size={13} className="mt-0.5 shrink-0 text-accent" />{o.text}</Link></li>; })}</ul>
                    )}
                    <div className="mt-3 flex items-start gap-1.5 text-[11px] text-subtle"><Info size={11} className="mt-0.5 shrink-0" />Facts from your records, not explanations. A pattern is not proof of a cause.</div>
                  </Card>
                </motion.div>
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <motion.div variants={fadeUp}>
                  <Card title={`Where your time went · ${minutesToLabel(totalAlloc) === '—' ? '0m' : minutesToLabel(totalAlloc)} tracked`} icon={Clock}>
                    {!rep.allocation.length ? <EmptyState icon={Clock} title="No tracked time" body="Time comes from task actual/estimated minutes, study sessions, skill practice and workout durations." /> : (
                      <>
                        <div className="mb-3 flex h-3 overflow-hidden rounded-full">{rep.allocation.map((a, i) => <motion.div key={a.name} initial={{ width: 0 }} animate={{ width: `${(a.minutes / totalAlloc) * 100}%` }} transition={{ duration: 0.8, delay: i * 0.05 }} style={{ background: SERIES[i % SERIES.length] }} title={a.name} />)}</div>
                        {rep.allocation.slice(0, 8).map((a, i) => <div key={a.name} className="flex items-center gap-2 py-1 text-[12.5px]"><span className="h-2 w-2 rounded-full" style={{ background: SERIES[i % SERIES.length] }} /><span className="flex-1">{a.name}</span><span className="num text-subtle">{minutesToLabel(a.minutes)} · {Math.round((a.minutes / totalAlloc) * 100)}%</span></div>)}
                      </>
                    )}
                  </Card>
                </motion.div>
                <motion.div variants={fadeUp}>
                  <Card title="Productivity heatmap (when you get things done)" icon={Grid3x3}>
                    <div className="overflow-x-auto">
                      <div className="min-w-[520px]">
                        <div className="ml-9 grid grid-cols-[repeat(24,1fr)] gap-[2px] text-center text-[9px] text-subtle">{Array.from({ length: 24 }, (_, h) => <span key={h}>{h % 3 === 0 ? h : ''}</span>)}</div>
                        {rep.heat.map((row, d) => (
                          <div key={d} className="mt-[2px] flex items-center gap-1">
                            <span className="w-8 text-[10.5px] text-subtle">{DOW[d]}</span>
                            <div className="grid flex-1 grid-cols-[repeat(24,1fr)] gap-[2px]">{row.map((v, h) => <div key={h} title={`${DOW[d]} ${h}:00 · ${v} completions`} className="aspect-square rounded-[2px]" style={{ background: v ? `color-mix(in oklab, var(--accent) ${20 + (v / heatMax) * 80}%, var(--surface-3))` : 'var(--surface-3)' }} />)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="mt-2 text-[11px] text-subtle">Tasks, habits, workouts, study and journal entries by the hour you completed them.</div>
                  </Card>
                </motion.div>
              </div>
              {rep.series.some((x) => x.minutes) && (
                <motion.div variants={fadeUp}>
                  <Card title="Study minutes" icon={GraduationCap}><div className="h-[160px]"><ResponsiveContainer><BarChart data={rep.series}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} interval="preserveStartEnd" minTickGap={12} /><YAxis width={30} {...chartAxis} /><Tooltip {...chartTip} /><Bar dataKey="minutes" name="Minutes" fill="var(--accent-2)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
                </motion.div>
              )}
            </>
          )}
          <div className={cn('flex justify-center text-[11px] text-subtle')}>{rep.range.from} → {rep.range.to}</div>
        </motion.div>
      )}
      {!rep && <div className="h-40"><Progress value={30} /></div>}
    </>
  );
}

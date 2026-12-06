import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { format, parseISO } from 'date-fns';
import { ClockArrowLeft, Plus, Search, MapPin, Users, Star, Sparkles, Baby, Trophy, GraduationCap, Rocket, Heart, Plane, Lightbulb, Flag, Cake, Swords, CalendarDays, type LucideIcon } from 'lucide-react';
import { db } from '@/db/db';
import { alive } from '@/db/repo';
import { TIMELINE_CATEGORY, type TimelineEntry } from '@/db/schema';
import { useSettings } from '@/hooks';
import { Badge, Button, EmptyState, Input, Modal, PageHeader, Select, AnimatedNumber } from '@/design/ui';
import { TimelineForm } from '@/modules/forms';
import { useUI } from '@/stores/ui';
import { cn } from '@/lib/utils';

const CAT: Record<string, { icon: LucideIcon; color: string }> = {
  'Life event': { icon: Flag, color: '#8b7cff' }, Academic: { icon: GraduationCap, color: '#4f8cff' }, 'Business launch': { icon: Rocket, color: '#3ccf91' },
  'Business failure': { icon: Rocket, color: '#ff7a59' }, Achievement: { icon: Trophy, color: '#f5b44a' }, Friendship: { icon: Users, color: '#22d3ee' },
  Relationship: { icon: Heart, color: '#fb7185' }, Travel: { icon: Plane, color: '#34d399' }, Birthday: { icon: Cake, color: '#e879f9' },
  Competition: { icon: Swords, color: '#ff5d6c' }, Event: { icon: CalendarDays, color: '#a78bfa' }, Transformation: { icon: Sparkles, color: '#8b7cff' },
  Decision: { icon: Flag, color: '#4fb8ff' }, Lesson: { icon: Lightbulb, color: '#f5b44a' }, Memory: { icon: Heart, color: '#e879f9' },
};

export default function Timeline() {
  const [params, setParams] = useSearchParams();
  const s = useSettings();
  const entries = useLiveQuery(async () => alive(await db.timeline.toArray()).sort((a, b) => b.date.localeCompare(a.date)), []);
  const openQuick = useUI((u) => u.openQuickAdd);
  const [year, setYear] = useState('all');
  const [cat, setCat] = useState('all');
  const [person, setPerson] = useState('all');
  const [q, setQ] = useState('');
  const [review, setReview] = useState<string | null>(null);
  const openId = params.get('open');
  const editing = openId ? entries?.find((e) => e.id === openId) : undefined;
  const close = () => setParams((p) => { p.delete('open'); return p; }, { replace: true });

  const years = useMemo(() => [...new Set((entries ?? []).map((e) => e.date.slice(0, 4)))].sort().reverse(), [entries]);
  const people = useMemo(() => [...new Set((entries ?? []).flatMap((e) => e.people))].sort(), [entries]);
  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return (entries ?? []).filter((e) => (year === 'all' || e.date.startsWith(year)) && (cat === 'all' || e.category === cat) && (person === 'all' || e.people.includes(person)) && (!ql || `${e.title} ${e.description} ${e.location} ${e.tags.join(' ')}`.toLowerCase().includes(ql)));
  }, [entries, year, cat, person, q]);
  const grouped = useMemo(() => {
    const g: Record<string, TimelineEntry[]> = {};
    for (const e of filtered) (g[e.date.slice(0, 4)] ??= []).push(e);
    return Object.entries(g).sort(([a], [b]) => b.localeCompare(a));
  }, [filtered]);
  const birthYear = s?.dob?.slice(0, 4);
  const showBirth = !!s?.dob && (year === 'all' || year === birthYear) && cat === 'all' && person === 'all' && !q;

  return (
    <>
      <PageHeader
        eyebrow="Past"
        title="Life Timeline"
        icon={ClockArrowLeft}
        description="Your personal history: the moments that made you."
        actions={
          <>
            <Select value={review ?? ''} onChange={(e) => setReview(e.target.value || null)} className="w-auto" aria-label="Year in review">
              <option value="">Year in review…</option>
              {[...new Set([String(new Date().getFullYear()), ...years])].sort().reverse().map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
            <Button variant="primary" icon={Plus} onClick={() => openQuick('timeline')}>Add moment</Button>
          </>
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your history" className="pl-8" />
        </div>
        <Select value={year} onChange={(e) => setYear(e.target.value)} className="w-auto" aria-label="Year"><option value="all">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</Select>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto" aria-label="Category"><option value="all">All categories</option>{TIMELINE_CATEGORY.map((c) => <option key={c}>{c}</option>)}</Select>
        {people.length > 0 && <Select value={person} onChange={(e) => setPerson(e.target.value)} className="w-auto" aria-label="Person"><option value="all">Everyone</option>{people.map((p) => <option key={p}>{p}</option>)}</Select>}
      </div>

      {entries && !entries.length && !showBirth ? (
        <div className="card"><EmptyState icon={ClockArrowLeft} title="Your story starts here" body="Record important moments: launches, milestones, lessons, travel, people. Completed goals are added automatically." action={<Button variant="primary" icon={Plus} onClick={() => openQuick('timeline')}>Add your first moment</Button>} className="py-14" /></div>
      ) : (
        <div className="relative mx-auto max-w-4xl">
          <div className="absolute top-0 bottom-0 left-[19px] w-px bg-gradient-to-b from-accent/60 via-line-strong to-transparent md:left-1/2" />
          {grouped.map(([y, list]) => (
            <div key={y} className="mb-6">
              <div className="sticky top-12 z-10 mb-4 flex md:top-2 md:justify-center">
                <span className="glass rounded-full px-3.5 py-1 text-[13px] font-bold tracking-wide">{y}</span>
              </div>
              {list.map((e, i) => <Node key={e.id} e={e} side={i % 2 ? 'right' : 'left'} onOpen={() => setParams((p) => { p.set('open', e.id); return p; })} />)}
            </div>
          ))}
          {showBirth && (
            <div className="mb-6">
              <div className="mb-4 flex md:justify-center"><span className="glass rounded-full px-3.5 py-1 text-[13px] font-bold">{birthYear}</span></div>
              <div className="relative flex pl-12 md:justify-end md:pl-0">
                <div className="absolute top-2.5 left-2 grid h-[22px] w-[22px] place-items-center rounded-full accent-gradient md:left-1/2 md:-translate-x-1/2"><Baby size={12} className="text-white" /></div>
                <div className="card w-full px-4 py-2.5 text-[13.5px] md:w-[calc(50%-36px)]">Born · {format(parseISO(s!.dob!), 'd MMMM yyyy')} <span className="text-[11.5px] text-subtle">(from your profile)</span></div>
              </div>
            </div>
          )}
          {entries && entries.length > 0 && !filtered.length && <div className="card"><EmptyState icon={Search} title="Nothing matches these filters" /></div>}
        </div>
      )}

      <Modal open={!!editing} onClose={close} title="Edit moment">{editing && <TimelineForm key={editing.id} entry={editing} onDone={close} />}</Modal>
      <YearReview year={review} onClose={() => setReview(null)} />
    </>
  );
}

function Node({ e, side, onOpen }: { e: TimelineEntry; side: 'left' | 'right'; onOpen: () => void }) {
  const c = CAT[e.category] ?? CAT['Life event'];
  return (
    <div className={cn('relative mb-4 flex pl-12 md:pl-0', side === 'left' ? 'md:justify-start' : 'md:justify-end')}>
      <motion.div initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} className="absolute top-4 left-2 z-[1] grid h-[22px] w-[22px] place-items-center rounded-full border-2 bg-bg md:left-1/2 md:-translate-x-1/2" style={{ borderColor: c.color }}>
        <c.icon size={11} style={{ color: c.color }} />
      </motion.div>
      <motion.button
        initial={{ opacity: 0, x: side === 'left' ? -24 : 24 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        whileHover={{ y: -2 }}
        onClick={onOpen}
        className="card w-full p-4 text-left md:w-[calc(50%-36px)]"
      >
        <div className="mb-1 flex flex-wrap items-center gap-2 text-[11.5px] text-subtle">
          <span className="num">{format(parseISO(e.date), 'd MMM yyyy')}</span>
          <Badge color={c.color}>{e.category}</Badge>
          {e.significance && <span className="flex text-warning">{Array.from({ length: e.significance }, (_, i) => <Star key={i} size={10} fill="currentColor" />)}</span>}
        </div>
        <div className="text-[15px] font-semibold">{e.title}</div>
        {e.description && <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-muted">{e.description}</p>}
        {(e.people.length > 0 || e.location) && (
          <div className="mt-2.5 flex flex-wrap gap-3 text-[11.5px] text-subtle">
            {e.people.length > 0 && <span className="flex items-center gap-1"><Users size={11} />{e.people.join(', ')}</span>}
            {e.location && <span className="flex items-center gap-1"><MapPin size={11} />{e.location}</span>}
          </div>
        )}
      </motion.button>
    </div>
  );
}

function YearReview({ year, onClose }: { year: string | null; onClose: () => void }) {
  const data = useLiveQuery(async () => {
    if (!year) return null;
    const inYear = (ms?: number | null) => !!ms && new Date(ms).getFullYear() === +year;
    const [tl, tasks, journal, goals, xp, habits] = await Promise.all([db.timeline.toArray(), db.tasks.toArray(), db.journal.toArray(), db.goals.toArray(), db.xp.toArray(), db.habitLogs.toArray()]);
    const moments = alive(tl).filter((e) => e.date.startsWith(year));
    const cats: Record<string, number> = {};
    for (const m of moments) cats[m.category] = (cats[m.category] ?? 0) + 1;
    const people: Record<string, number> = {};
    for (const m of moments) for (const p of m.people) people[p] = (people[p] ?? 0) + 1;
    const j = alive(journal).filter((e) => e.date.startsWith(year));
    return {
      moments,
      cats: Object.entries(cats).sort((a, b) => b[1] - a[1]),
      people: Object.entries(people).sort((a, b) => b[1] - a[1]).slice(0, 6),
      tasks: alive(tasks).filter((t) => t.status === 'done' && inYear(t.completedAt)).length,
      journal: j.length,
      words: j.reduce((a, e) => a + (e.body.trim() ? e.body.trim().split(/\s+/).length : 0), 0),
      goals: alive(goals).filter((g) => g.status === 'completed' && inYear(g.completedAt)),
      xp: xp.filter((e) => e.day.startsWith(year)).reduce((a, e) => a + e.amount, 0),
      habits: habits.filter((h) => h.date.startsWith(year)).length,
    };
  }, [year]);
  return (
    <Modal open={!!year} onClose={onClose} title={`${year} in review`} size="lg">
      {data && (
        <div>
          <p className="mb-4 text-[12.5px] text-subtle">Computed from what you recorded in LIFE OS. Nothing is inferred or invented.</p>
          <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[['Moments', data.moments.length], ['Tasks done', data.tasks], ['Journal entries', data.journal], ['Words written', data.words], ['Goals achieved', data.goals.length], ['Habit check-ins', data.habits], ['XP earned', data.xp]].map(([l, v]) => (
              <div key={l as string} className="rounded-lg border border-line bg-s2 p-3">
                <div className="eyebrow">{l}</div>
                <AnimatedNumber value={v as number} className="mt-1 block text-[20px] font-semibold" />
              </div>
            ))}
          </div>
          {data.goals.length > 0 && <><div className="eyebrow mb-2">Goals achieved</div><ul className="mb-4 space-y-1 text-[13.5px]">{data.goals.map((g) => <li key={g.id} className="flex items-center gap-2"><Trophy size={13} className="text-warning" />{g.title}</li>)}</ul></>}
          {data.cats.length > 0 && <><div className="eyebrow mb-2">What the year was about</div><div className="mb-4 flex flex-wrap gap-1.5">{data.cats.map(([c, n]) => <Badge key={c} color={CAT[c]?.color}>{c} · {n}</Badge>)}</div></>}
          {data.people.length > 0 && <><div className="eyebrow mb-2">People in your story</div><div className="mb-4 flex flex-wrap gap-1.5">{data.people.map(([p, n]) => <Badge key={p}>{p} · {n}</Badge>)}</div></>}
          {data.moments.length > 0 && <><div className="eyebrow mb-2">Highlights</div><ul className="space-y-1.5 text-[13.5px]">{[...data.moments].sort((a, b) => (b.significance ?? 0) - (a.significance ?? 0)).slice(0, 8).map((m) => <li key={m.id}><span className="num mr-2 text-subtle">{format(parseISO(m.date), 'd MMM')}</span>{m.title}</li>)}</ul></>}
          {!data.moments.length && !data.tasks && !data.journal && <EmptyState icon={ClockArrowLeft} title={`Nothing recorded for ${year} yet`} />}
        </div>
      )}
    </Modal>
  );
}

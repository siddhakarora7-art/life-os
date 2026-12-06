import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfMonth, startOfWeek, subDays } from 'date-fns';
import { NotebookPen, Lock, Plus, Search, Shuffle, Eye, Pencil, ChevronLeft, ChevronRight, ShieldCheck, Trash } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repos } from '@/db/repo';
import { JOURNAL_KIND, JOURNAL_KIND_LABEL, type JournalEntry } from '@/db/schema';
import { useSettings, useToday } from '@/hooks';
import { Badge, Button, EmptyState, Input, PageHeader, Segmented, Select, TagInput, confirm } from '@/design/ui';
import { MoodPicker, MOODS } from '@/modules/forms';
import { award } from '@/services/xp';
import { useUI } from '@/stores/ui';
import { cn, dayKey, sha256 } from '@/lib/utils';
import { toast } from 'sonner';

const PROMPTS = [
  'What is occupying my mind?', 'What am I avoiding?', 'What made me happy today?', 'What frustrated me?', 'What did I learn?',
  'What am I grateful for?', 'What should I change?', 'What would my future self thank me for doing this week?', 'Where did my energy go today?',
  'What is one decision I keep postponing, and why?', 'Who did I appreciate today?', 'What would make tomorrow great?',
];

export default function Journal() {
  const s = useSettings();
  const { journalUnlocked, setJournalUnlocked } = useUI();
  if (!s) return null;
  if (s.journalPinHash && !journalUnlocked) return <LockScreen hash={s.journalPinHash} onUnlock={() => setJournalUnlocked(true)} />;
  return <JournalInner />;
}

function LockScreen({ hash, onUnlock }: { hash: string; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  const check = async (p: string) => {
    if ((await sha256('lifeos:' + p)) === hash) onUnlock();
    else {
      setErr(true);
      setPin('');
      setTimeout(() => setErr(false), 600);
    }
  };
  return (
    <div className="grid min-h-[70vh] place-items-center">
      <motion.div animate={err ? { x: [0, -10, 10, -6, 6, 0] } : {}} transition={{ duration: 0.4 }} className="card w-full max-w-xs p-7 text-center">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-s3"><Lock size={20} className="text-accent" /></div>
        <div className="text-[16px] font-semibold">Journal locked</div>
        <p className="mt-1 text-[12.5px] text-subtle">Enter your PIN to continue</p>
        <form onSubmit={(e) => { e.preventDefault(); check(pin); }} className="mt-5">
          <Input autoFocus type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} className="text-center text-[20px] tracking-[0.5em]" aria-label="PIN" />
          <Button type="submit" variant="primary" className="mt-3 w-full" disabled={pin.length < 4}>Unlock</Button>
        </form>
      </motion.div>
    </div>
  );
}

function JournalInner() {
  const [params, setParams] = useSearchParams();
  const today = useToday();
  const entries = useLiveQuery(async () => alive(await db.journal.toArray()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt), []);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [day, setDay] = useState<string | null>(null);
  const openId = params.get('open');
  const isNew = params.get('new') === '1';
  const selected = openId ? entries?.find((e) => e.id === openId) : undefined;
  // Editor identity: changes on explicit navigation, NOT when a draft gets its id (avoids remount mid-typing)
  const [session, setSession] = useState(() => openId ?? 'new-0');
  const createdId = useRef<string | null>(null);
  // external navigation (search, dashboard links) to a different entry → new editor session
  useEffect(() => {
    if (openId && openId !== session && openId !== createdId.current) setSession(openId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  const select = (id: string | null, asNew = false, keepSession = false) => {
    if (!keepSession) setSession(id ?? `new-${Date.now()}`);
    setParams((p) => {
      p.delete('open');
      p.delete('new');
      if (id) p.set('open', id);
      if (asNew) p.set('new', '1');
      return p;
    });
  };

  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return (entries ?? []).filter((e) => (kind === 'all' || e.kind === kind) && (!day || e.date === day) && (!ql || `${e.title} ${e.body} ${e.tags.join(' ')}`.toLowerCase().includes(ql)));
  }, [entries, q, kind, day]);

  const showEditor = isNew || !!selected;
  return (
    <>
      <PageHeader
        eyebrow="Past · Present"
        title="Journal"
        icon={NotebookPen}
        description={<span className="flex items-center gap-1.5"><ShieldCheck size={13} className="text-success" /> Stored only on this device. Never sent to any AI service.</span>}
        actions={<Button variant="primary" icon={Plus} onClick={() => select(null, true)}>New entry</Button>}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className={cn('space-y-4', showEditor && 'hidden lg:block')}>
          <MiniCalendar entries={entries ?? []} selected={day} onSelect={(d) => setDay(d === day ? null : d)} today={today} />
          <Heatmap entries={entries ?? []} />
          <div className="card p-3">
            <div className="relative mb-2">
              <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search entries" className="pl-8" />
            </div>
            <Select value={kind} onChange={(e) => setKind(e.target.value)} className="mb-2" aria-label="Entry type">
              <option value="all">All types</option>
              {JOURNAL_KIND.map((k) => <option key={k} value={k}>{JOURNAL_KIND_LABEL[k]}</option>)}
            </Select>
            {day && <button onClick={() => setDay(null)} className="mb-2 text-[12px] text-accent">Showing {format(parseISO(day), 'd MMM yyyy')} · clear</button>}
            <div className="-mx-1 max-h-[420px] overflow-y-auto">
              {!filtered.length ? <div className="px-2 py-6 text-center text-[12.5px] text-subtle">{entries?.length ? 'No matching entries' : 'Your first entry is waiting.'}</div> : filtered.map((e) => (
                <button key={e.id} onClick={() => select(e.id)} className={cn('block w-full rounded-md px-2.5 py-2 text-left', selected?.id === e.id ? 'bg-s3' : 'hover:bg-s2')}>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-subtle">
                    {format(parseISO(e.date), 'EEE, d MMM yyyy')}
                    {e.mood && <span>{MOODS[e.mood - 1].e}</span>}
                    <span className="ml-auto">{JOURNAL_KIND_LABEL[e.kind]}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[13.5px]">{e.title || e.body.split('\n')[0].replace(/^#+\s*/, '') || 'Untitled'}</div>
                </button>
              ))}
            </div>
          </div>
        </aside>
        <section className={cn(!showEditor && 'hidden lg:block')}>
          <AnimatePresence mode="wait">
            {showEditor ? (
              <motion.div key={session} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                <Editor entry={selected} defaultDate={day ?? today} onCreated={(id) => { createdId.current = id; select(id, false, true); }} onBack={() => select(null)} />
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card">
                <EmptyState icon={NotebookPen} title="Select an entry or start writing" body="Prompts are optional. Write as much or as little as you like." action={<Button variant="primary" icon={Plus} onClick={() => select(null, true)}>Write today's entry</Button>} className="py-16" />
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
    </>
  );
}

function Editor({ entry, defaultDate, onCreated, onBack }: { entry?: JournalEntry; defaultDate: string; onCreated: (id: string) => void; onBack: () => void }) {
  const [v, setV] = useState(() => ({
    date: entry?.date ?? defaultDate,
    title: entry?.title ?? '',
    body: entry?.body ?? '',
    kind: entry?.kind ?? ('daily' as JournalEntry['kind']),
    mood: entry?.mood ?? null,
    tags: entry?.tags ?? [],
    prompt: entry?.prompt ?? null,
    private: entry?.private ?? false,
  }));
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [status, setStatus] = useState<'saved' | 'saving' | 'idle'>('idle');
  const idRef = useRef(entry?.id ?? null);
  const creating = useRef(false);
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) return;
    const h = setTimeout(async () => {
      if (!v.body.trim() && !v.title.trim()) return;
      setStatus('saving');
      try {
        if (idRef.current) await repos.journal.update(idRef.current, v);
        else if (!creating.current) {
          creating.current = true;
          const e = await repos.journal.create(v);
          idRef.current = e.id;
          await award('journal', e.id, 'Journal entry');
          onCreated(e.id);
        }
        setStatus('saved');
      } catch (err) {
        toast.error((err as Error).message);
        setStatus('idle');
      }
    }, 700);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    dirty.current = true;
    setV((p) => ({ ...p, [k]: val }));
  };
  const words = v.body.trim() ? v.body.trim().split(/\s+/).length : 0;
  const shuffle = () => {
    const p = PROMPTS[Math.floor(Math.random() * PROMPTS.length)];
    set('prompt', p);
  };

  return (
    <div className="card flex min-h-[70vh] flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <Button size="icon-sm" variant="ghost" icon={ChevronLeft} onClick={onBack} className="lg:hidden" aria-label="Back to list" />
        <Input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Entry date" />
        <Select value={v.kind} onChange={(e) => set('kind', e.target.value as JournalEntry['kind'])} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Entry type">
          {JOURNAL_KIND.map((k) => <option key={k} value={k}>{JOURNAL_KIND_LABEL[k]}</option>)}
        </Select>
        <MoodPicker value={v.mood} onChange={(m) => set('mood', m)} />
        <div className="flex-1" />
        <span className="text-[11.5px] text-subtle">{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : ''} · {words} words</span>
        <Segmented layoutId="jmode" value={mode} onChange={setMode} options={[{ value: 'write', label: 'Write', icon: Pencil }, { value: 'preview', label: 'Preview', icon: Eye }]} />
        {entry && (
          <Button size="icon-sm" variant="ghost" icon={Trash} aria-label="Delete entry" onClick={async () => {
            if (await confirm({ title: 'Move entry to Trash?', message: 'You can restore it from Settings → Trash.', danger: true, confirmLabel: 'Move to Trash' })) {
              await repos.journal.remove(entry.id);
              onBack();
            }
          }} />
        )}
      </div>
      <div className="flex flex-1 flex-col px-5 py-4 md:px-8">
        <div className="mb-3 flex items-center gap-2">
          {v.prompt ? (
            <div className="flex flex-1 items-center gap-2 rounded-lg border border-accent/25 bg-accent/5 px-3 py-2 text-[13.5px] text-muted">
              <span className="flex-1 italic">{v.prompt}</span>
              <button onClick={shuffle} className="text-subtle hover:text-fg" aria-label="Another prompt"><Shuffle size={14} /></button>
              <button onClick={() => set('prompt', null)} className="text-[11.5px] text-subtle hover:text-fg">clear</button>
            </div>
          ) : (
            <button onClick={shuffle} className="flex items-center gap-1.5 text-[12.5px] text-subtle hover:text-accent"><Shuffle size={13} /> Need a prompt?</button>
          )}
        </div>
        <input value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="Title (optional)" className="mb-2 bg-transparent text-[22px] font-semibold tracking-tight outline-none placeholder:text-subtle/60" />
        {mode === 'write' ? (
          <textarea autoFocus={!entry} value={v.body} onChange={(e) => set('body', e.target.value)} placeholder="Write freely. Markdown works: **bold**, # headings, - lists, > quotes" className="min-h-[340px] flex-1 resize-none bg-transparent text-[15.5px] leading-[1.8] outline-none placeholder:text-subtle/70" aria-label="Journal body" />
        ) : (
          <div className="prose-life min-h-[340px] flex-1">{v.body ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{v.body}</ReactMarkdown> : <p className="text-subtle">Nothing written yet.</p>}</div>
        )}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_auto]">
          <TagInput value={v.tags} onChange={(t) => set('tags', t)} placeholder="Add tags…" />
          <label className="flex items-center gap-2 text-[12.5px] text-muted">
            <input type="checkbox" checked={v.private} onChange={(e) => set('private', e.target.checked)} className="accent-[var(--accent)]" />
            Extra private (hidden from search & dashboard)
          </label>
        </div>
      </div>
    </div>
  );
}

function MiniCalendar({ entries, selected, onSelect, today }: { entries: JournalEntry[]; selected: string | null; onSelect: (d: string) => void; today: string }) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const days = eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const have = new Set(entries.map((e) => e.date));
  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-[13px] font-semibold">{format(month, 'MMMM yyyy')}</span>
        <div className="flex">
          <Button size="icon-sm" variant="ghost" icon={ChevronLeft} onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month" />
          <Button size="icon-sm" variant="ghost" icon={ChevronRight} onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month" />
        </div>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10.5px] text-subtle">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i} className="py-1">{d}</div>)}</div>
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((d) => {
          const k = dayKey(d);
          return (
            <button key={k} onClick={() => onSelect(k)} className={cn('relative grid h-8 place-items-center rounded-md text-[12px]', !isSameMonth(d, month) && 'text-subtle/50', k === selected ? 'bg-accent text-white' : 'hover:bg-s3', k === today && k !== selected && 'text-accent font-semibold')}>
              {format(d, 'd')}
              {have.has(k) && <span className={cn('absolute bottom-1 h-1 w-1 rounded-full', k === selected ? 'bg-white' : 'bg-accent')} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Heatmap({ entries }: { entries: JournalEntry[] }) {
  const weeks = 26;
  const end = new Date();
  const start = startOfWeek(subDays(end, weeks * 7 - 1), { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start, end: addDays(start, weeks * 7 - 1) });
  const count: Record<string, number> = {};
  for (const e of entries) count[e.date] = (count[e.date] ?? 0) + Math.max(1, Math.round(e.body.split(/\s+/).length / 150));
  const n = Object.keys(count).filter((d) => d >= dayKey(start)).length;
  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between px-1 text-[12px]"><span className="font-semibold">Writing streak</span><Badge>{n} days in 6 months</Badge></div>
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
        {days.map((d) => {
          const k = dayKey(d);
          const c = count[k] ?? 0;
          return <div key={k} title={`${k}${c ? ' · written' : ''}`} className="aspect-square rounded-[2px]" style={{ background: c ? `color-mix(in oklab, var(--accent) ${Math.min(100, 35 + c * 20)}%, var(--surface-3))` : d > end ? 'transparent' : 'var(--surface-3)' }} />;
        })}
      </div>
    </div>
  );
}

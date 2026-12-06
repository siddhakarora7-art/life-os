import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { format, parseISO } from 'date-fns';
import { Images, Plus, Upload, LayoutGrid, Rows3, FolderHeart, Users, CalendarHeart, X, ChevronLeft, ChevronRight, Download, FileText, Music, Play, MapPin, Star, Pencil, HardDrive } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repo, ValidationError } from '@/db/repo';
import { MEMORY_CATEGORY, type Media, type Memory, type Person } from '@/db/schema';
import { Badge, Button, EmptyState, Field, Input, Modal, PageHeader, Segmented, Select, TagInput, Textarea, confirm, fadeUp, stagger } from '@/design/ui';
import { useRows } from '@/design/records';
import { addFiles, downloadMedia, formatBytes, mediaUrl } from '@/services/media';
import { useSettings } from '@/hooks';
import { useUI } from '@/stores/ui';
import { cn, dayKey } from '@/lib/utils';
import { toast } from 'sonner';

type View = 'gallery' | 'memories' | 'albums' | 'people' | 'onthisday';

export default function Memories() {
  const [params, setParams] = useSearchParams();
  const memories = useRows<Memory>('memories', undefined, (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const people = useRows<Person>('people', undefined, (a, b) => a.name.localeCompare(b.name));
  const mediaMap = useLiveQuery(async () => new Map((await db.media.toArray()).filter((m) => !m.deletedAt).map((m) => [m.id, m])), []);
  const [view, setView] = useState<View>('gallery');
  const [year, setYear] = useState('all');
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Memory | 'new' | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [lightbox, setLightbox] = useState<{ list: Media[]; i: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (params.get('new') === '1') { setEdit('new'); setParams((p) => { p.delete('new'); return p; }, { replace: true }); }
  }, [params, setParams]);

  const years = useMemo(() => [...new Set((memories ?? []).map((m) => m.date.slice(0, 4)))].sort().reverse(), [memories]);
  const list = useMemo(() => (memories ?? []).filter((m) => (year === 'all' || m.date.startsWith(year)) && (cat === 'all' || m.category === cat) && (!q || `${m.title} ${m.description} ${m.location} ${m.album} ${m.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [memories, year, cat, q]);
  const totalBytes = useMemo(() => [...(mediaMap?.values() ?? [])].reduce((a, m) => a + m.size, 0), [mediaMap]);
  const mediaOf = (m: Memory) => m.mediaIds.map((id) => mediaMap?.get(id)).filter(Boolean) as Media[];

  const upload = async (files: FileList | File[]) => {
    if (!files.length) return;
    const t = toast.loading(`Saving ${files.length} file${files.length > 1 ? 's' : ''}…`);
    const r = await addFiles(files);
    toast.dismiss(t);
    if (r.skipped.length) toast.error(`Skipped: ${r.skipped.join(', ')}`);
    if (r.ids.length) { setPending(r.ids); setEdit('new'); }
  };

  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }} onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files); }}>
      <PageHeader eyebrow="Past" title="Memories" icon={Images} description={<span className="flex items-center gap-1.5"><HardDrive size={12} /> {formatBytes(totalBytes)} stored on this device · originals, never uploaded</span>}
        actions={<><Button icon={Upload} onClick={() => fileRef.current?.click()}>Upload</Button><Button variant="primary" icon={Plus} onClick={() => { setPending([]); setEdit('new'); }}>Memory</Button></>} />
      <input ref={fileRef} type="file" multiple accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt" hidden onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ''; }} />
      <AnimatePresence>{dragging && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-accent/10 backdrop-blur-sm"><div className="glass rounded-2xl px-8 py-6 text-center"><Upload className="mx-auto mb-2 text-accent" /><div className="text-[15px] font-semibold">Drop to add memories</div></div></motion.div>}</AnimatePresence>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="overflow-x-auto"><Segmented layoutId="mem-view" value={view} onChange={setView} options={[{ value: 'gallery', label: 'Gallery', icon: LayoutGrid }, { value: 'memories', label: 'Timeline', icon: Rows3 }, { value: 'albums', label: 'Albums', icon: FolderHeart }, { value: 'people', label: 'People', icon: Users }, { value: 'onthisday', label: 'On this day', icon: CalendarHeart }]} /></div>
        {view !== 'onthisday' && (
          <>
            <div className="flex-1" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-8 w-40 py-1 text-[12.5px]" />
            <Select value={year} onChange={(e) => setYear(e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Year"><option value="all">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</Select>
            <Select value={cat} onChange={(e) => setCat(e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Category"><option value="all">All categories</option>{MEMORY_CATEGORY.map((c) => <option key={c}>{c === 'Travel' ? 'Travel journal' : c}</option>)}</Select>
          </>
        )}
      </div>

      {memories && !memories.length && view !== 'onthisday' ? (
        <div className="card"><EmptyState icon={Images} title="Your memory gallery is empty" body="Drop photos, videos, voice notes or documents anywhere on this page. Everything stays on this device." action={<Button variant="primary" icon={Upload} onClick={() => fileRef.current?.click()}>Upload files</Button>} className="py-16" /></div>
      ) : view === 'gallery' ? <Gallery list={list} mediaOf={mediaOf} onOpen={(l, i) => setLightbox({ list: l, i })} onEdit={setEdit} />
        : view === 'memories' ? <TimelineView list={list} mediaOf={mediaOf} people={people ?? []} onOpen={(l, i) => setLightbox({ list: l, i })} onEdit={setEdit} />
        : view === 'albums' ? <Albums list={list} mediaOf={mediaOf} onEdit={setEdit} onOpen={(l, i) => setLightbox({ list: l, i })} />
        : view === 'people' ? <PeopleView list={list} people={people ?? []} mediaOf={mediaOf} onEdit={setEdit} />
        : <OnThisDay memories={memories ?? []} mediaOf={mediaOf} onOpen={(l, i) => setLightbox({ list: l, i })} onEdit={setEdit} />}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'New memory' : 'Edit memory'} size="lg">
        {edit && <MemoryForm key={edit === 'new' ? 'n' + pending.join() : edit.id} memory={edit === 'new' ? null : edit} initialMedia={pending} people={people ?? []} albums={[...new Set((memories ?? []).map((m) => m.album).filter(Boolean))]} onDone={() => { setEdit(null); setPending([]); }} />}
      </Modal>
      <Lightbox state={lightbox} onClose={() => setLightbox(null)} onMove={(i) => setLightbox((l) => (l ? { ...l, i } : l))} />
    </div>
  );
}

function Thumb({ m, className, onClick }: { m: Media; className?: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className={cn('group relative overflow-hidden rounded-lg bg-s3', className)} aria-label={`Open ${m.name}`}>
      {m.thumb ? <img src={m.thumb} alt={m.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" /> : (
        <div className="grid h-full w-full place-items-center text-subtle">{m.kind === 'audio' ? <Music size={22} /> : m.kind === 'video' ? <Play size={22} /> : <FileText size={22} />}<span className="absolute bottom-1.5 left-2 right-2 truncate text-[10.5px]">{m.name}</span></div>
      )}
      {m.kind === 'video' && m.thumb && <span className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/60"><Play size={12} className="text-white" /></span>}
    </button>
  );
}

function Gallery({ list, mediaOf, onOpen, onEdit }: { list: Memory[]; mediaOf: (m: Memory) => Media[]; onOpen: (l: Media[], i: number) => void; onEdit: (m: Memory) => void }) {
  const all = list.flatMap((m) => mediaOf(m).map((x) => ({ x, m })));
  if (!all.length) return <div className="card"><EmptyState icon={LayoutGrid} title="No media in this view" body="Memories without files appear in Timeline." /></div>;
  const media = all.map((a) => a.x);
  return (
    <motion.div initial="hidden" animate="show" variants={stagger(0.015)} className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7">
      {all.map(({ x, m }, i) => (
        <motion.div key={x.id + m.id} variants={fadeUp} className="relative aspect-square">
          <Thumb m={x} className="h-full w-full" onClick={() => onOpen(media, i)} />
          {i === 0 || all[i - 1].m.id !== m.id ? <button onClick={() => onEdit(m)} className="absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white hover:bg-black/80">{m.title}</button> : null}
        </motion.div>
      ))}
    </motion.div>
  );
}

function MemoryCard({ m, media, people, onOpen, onEdit }: { m: Memory; media: Media[]; people?: Person[]; onOpen: (l: Media[], i: number) => void; onEdit: (m: Memory) => void }) {
  const names = people ? m.personIds.map((id) => people.find((p) => p.id === id)?.name).filter(Boolean) : [];
  return (
    <motion.div variants={fadeUp} className="card overflow-hidden">
      {media.length > 0 && (
        <div className={cn('grid gap-0.5', media.length === 1 ? 'grid-cols-1' : media.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
          {media.slice(0, 3).map((x, i) => <div key={x.id} className="relative aspect-[4/3]"><Thumb m={x} className="h-full w-full rounded-none" onClick={() => onOpen(media, i)} />{i === 2 && media.length > 3 && <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/50 text-[15px] font-semibold text-white">+{media.length - 3}</span>}</div>)}
        </div>
      )}
      <div className="p-3.5">
        <div className="mb-0.5 flex items-center gap-2 text-[11.5px] text-subtle"><span className="num">{format(parseISO(m.date), 'd MMM yyyy')}</span><Badge>{m.category}</Badge>{m.favorite && <Star size={11} className="fill-warning text-warning" />}<button onClick={() => onEdit(m)} className="ml-auto hover:text-fg" aria-label="Edit memory"><Pencil size={12} /></button></div>
        <div className="text-[14.5px] font-medium">{m.title}</div>
        {m.description && <p className="mt-1 line-clamp-3 text-[12.5px] text-muted">{m.description}</p>}
        <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11.5px] text-subtle">{m.location && <span className="flex items-center gap-1"><MapPin size={10} />{m.location}</span>}{names.length > 0 && <span className="flex items-center gap-1"><Users size={10} />{names.join(', ')}</span>}{m.album && <span className="flex items-center gap-1"><FolderHeart size={10} />{m.album}</span>}</div>
      </div>
    </motion.div>
  );
}

function TimelineView({ list, mediaOf, people, onOpen, onEdit }: { list: Memory[]; mediaOf: (m: Memory) => Media[]; people: Person[]; onOpen: (l: Media[], i: number) => void; onEdit: (m: Memory) => void }) {
  const groups: [string, Memory[]][] = [];
  for (const m of list) { const k = format(parseISO(m.date), 'MMMM yyyy'); const last = groups[groups.length - 1]; if (last && last[0] === k) last[1].push(m); else groups.push([k, [m]]); }
  if (!list.length) return <div className="card"><EmptyState icon={Rows3} title="Nothing matches" /></div>;
  return (
    <div className="space-y-6">
      {groups.map(([k, ms]) => (
        <div key={k}><div className="eyebrow mb-2">{k}</div>
          <motion.div initial="hidden" whileInView="show" viewport={{ once: true }} variants={stagger(0.04)} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{ms.map((m) => <MemoryCard key={m.id} m={m} media={mediaOf(m)} people={people} onOpen={onOpen} onEdit={onEdit} />)}</motion.div>
        </div>
      ))}
    </div>
  );
}

function Albums({ list, mediaOf, onEdit, onOpen }: { list: Memory[]; mediaOf: (m: Memory) => Media[]; onEdit: (m: Memory) => void; onOpen: (l: Media[], i: number) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const albums = new Map<string, Memory[]>();
  for (const m of list) { const k = m.album || (m.category === 'Travel' ? `Travel · ${m.location || 'Unknown place'}` : ''); if (k) albums.set(k, [...(albums.get(k) ?? []), m]); }
  if (open && albums.has(open)) return (
    <div><button onClick={() => setOpen(null)} className="mb-3 flex items-center gap-1 text-[12.5px] text-subtle hover:text-fg"><ChevronLeft size={14} /> All albums</button><h2 className="mb-3 text-[18px] font-semibold">{open}</h2>
      <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{albums.get(open)!.map((m) => <MemoryCard key={m.id} m={m} media={mediaOf(m)} onOpen={onOpen} onEdit={onEdit} />)}</motion.div></div>
  );
  if (!albums.size) return <div className="card"><EmptyState icon={FolderHeart} title="No albums yet" body="Give memories an album name (an event, a trip, a semester) to group them. Travel memories group by place." /></div>;
  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
      {[...albums.entries()].map(([name, ms]) => {
        const cover = ms.flatMap(mediaOf).find((x) => x.thumb);
        return (
          <motion.button key={name} variants={fadeUp} whileHover={{ y: -3 }} onClick={() => setOpen(name)} className="card overflow-hidden text-left">
            <div className="aspect-[4/3] bg-s3">{cover ? <img src={cover.thumb!} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-subtle"><FolderHeart size={26} /></div>}</div>
            <div className="p-3"><div className="truncate text-[14px] font-medium">{name}</div><div className="text-[11.5px] text-subtle">{ms.length} memor{ms.length === 1 ? 'y' : 'ies'} · {format(parseISO(ms[ms.length - 1].date), 'MMM yyyy')}</div></div>
          </motion.button>
        );
      })}
    </motion.div>
  );
}

function PeopleView({ list, people, mediaOf, onEdit }: { list: Memory[]; people: Person[]; mediaOf: (m: Memory) => Media[]; onEdit: (m: Memory) => void }) {
  const withPeople = people.map((p) => ({ p, ms: list.filter((m) => m.personIds.includes(p.id)) })).filter((x) => x.ms.length);
  if (!withPeople.length) return <div className="card"><EmptyState icon={Users} title="No memories tagged with people" body="Tag people (from Relationships) on a memory to see them here." /></div>;
  return (
    <div className="space-y-5">
      {withPeople.map(({ p, ms }) => (
        <div key={p.id}>
          <div className="mb-2 flex items-center gap-2">{p.photo ? <img src={p.photo} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="grid h-7 w-7 place-items-center rounded-full bg-s3 text-[11px] font-semibold">{p.name[0]}</span>}<span className="text-[14px] font-medium">{p.name}</span><span className="text-[12px] text-subtle">{ms.length}</span></div>
          <div className="flex gap-2 overflow-x-auto pb-1">{ms.map((m) => { const c = mediaOf(m).find((x) => x.thumb); return <button key={m.id} onClick={() => onEdit(m)} className="w-40 shrink-0 overflow-hidden rounded-lg border border-line bg-s2 text-left"><div className="aspect-[4/3] bg-s3">{c && <img src={c.thumb!} alt="" className="h-full w-full object-cover" />}</div><div className="truncate p-2 text-[12px]">{m.title}</div></button>; })}</div>
        </div>
      ))}
    </div>
  );
}

function OnThisDay({ memories, mediaOf, onOpen, onEdit }: { memories: Memory[]; mediaOf: (m: Memory) => Media[]; onOpen: (l: Media[], i: number) => void; onEdit: (m: Memory) => void }) {
  const s = useSettings();
  const unlocked = useUI((u) => u.journalUnlocked);
  const today = dayKey();
  const md = today.slice(5);
  const thisYear = today.slice(0, 4);
  const extra = useLiveQuery(async () => {
    const [tl, j] = await Promise.all([db.timeline.toArray(), db.journal.toArray()]);
    return { timeline: alive(tl).filter((t) => t.date.slice(5) === md && t.date.slice(0, 4) < thisYear), journal: alive(j).filter((e) => e.date.slice(5) === md && e.date.slice(0, 4) < thisYear) };
  }, [md]);
  const mems = memories.filter((m) => m.date.slice(5) === md && m.date.slice(0, 4) < thisYear);
  const locked = !!s?.journalPinHash && !unlocked;
  const total = mems.length + (extra?.timeline.length ?? 0) + (extra?.journal.length ?? 0);
  return (
    <div>
      <div className="card relative mb-4 overflow-hidden p-6 text-center">
        <div className="pointer-events-none absolute -top-20 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full opacity-25 blur-3xl accent-gradient" />
        <div className="eyebrow">On this day</div>
        <div className="text-gradient mt-1 text-[30px] font-semibold">{format(new Date(), 'd MMMM')}</div>
        <div className="text-[13px] text-muted">{total ? `${total} thing${total > 1 ? 's' : ''} from previous years` : 'Nothing from previous years yet. Check back as your history grows.'}</div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {mems.map((m) => <div key={m.id}><div className="eyebrow mb-1">{+thisYear - +m.date.slice(0, 4)} year{+thisYear - +m.date.slice(0, 4) > 1 ? 's' : ''} ago</div><MemoryCard m={m} media={mediaOf(m)} onOpen={onOpen} onEdit={onEdit} /></div>)}
        {extra?.timeline.map((t) => <div key={t.id} className="card p-4"><div className="eyebrow mb-1">{t.date.slice(0, 4)} · Life timeline</div><div className="text-[14px] font-medium">{t.title}</div>{t.description && <p className="mt-1 line-clamp-3 text-[12.5px] text-muted">{t.description}</p>}</div>)}
        {extra?.journal.map((e) => <div key={e.id} className="card p-4"><div className="eyebrow mb-1">{e.date.slice(0, 4)} · Journal</div><div className="text-[13.5px] text-muted">{locked || e.private ? 'Locked entry' : e.title || e.body.slice(0, 160)}</div></div>)}
      </div>
    </div>
  );
}

function MemoryForm({ memory, initialMedia, people, albums, onDone }: { memory: Memory | null; initialMedia: string[]; people: Person[]; albums: string[]; onDone: () => void }) {
  const [v, setV] = useState({
    title: memory?.title ?? '', date: memory?.date ?? dayKey(), description: memory?.description ?? '', category: memory?.category ?? ('Moment' as Memory['category']),
    personIds: memory?.personIds ?? [], location: memory?.location ?? '', album: memory?.album ?? '', tags: memory?.tags ?? [], mediaIds: memory?.mediaIds ?? initialMedia, favorite: memory?.favorite ?? false,
  });
  const [err, setErr] = useState('');
  const [toTimeline, setToTimeline] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const media = useLiveQuery(async () => (await db.media.bulkGet(v.mediaIds)).filter(Boolean) as Media[], [v.mediaIds.join()]);
  const save = async () => {
    try {
      const saved = memory ? await repo('memories').update(memory.id, v) : await repo('memories').create(v);
      if (toTimeline) await repo('timeline').create({ title: saved.title, date: saved.date, description: saved.description, category: 'Memory', location: saved.location, tags: saved.tags, source: `memory:${saved.id}` });
      toast.success(memory ? 'Memory saved' : 'Memory added');
      onDone();
    } catch (e) { setErr(e instanceof ValidationError ? e.issues[0].message : (e as Error).message); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Title *" error={err} className="sm:col-span-2"><Input autoFocus value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="e.g. First hackathon win" /></Field>
        <Field label="Date *"><Input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></Field>
        <Field label="Category"><Select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as Memory['category'] })}>{MEMORY_CATEGORY.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Album / event"><Input list="albums" value={v.album} onChange={(e) => setV({ ...v, album: e.target.value })} placeholder="e.g. Goa trip 2026" /><datalist id="albums">{albums.map((a) => <option key={a} value={a} />)}</datalist></Field>
        <Field label="Location"><Input value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} /></Field>
      </div>
      <Field label="Story"><Textarea rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
      {people.length > 0 && (
        <div><div className="mb-1.5 text-[12px] font-medium text-muted">People</div><div className="flex flex-wrap gap-1.5">{people.map((p) => { const on = v.personIds.includes(p.id); return <button key={p.id} type="button" onClick={() => setV({ ...v, personIds: on ? v.personIds.filter((x) => x !== p.id) : [...v.personIds, p.id] })} className={cn('rounded-md border px-2 py-1 text-[12.5px]', on ? 'border-accent/50 bg-accent/15 text-fg' : 'border-line text-muted')}>{p.name}</button>; })}</div></div>
      )}
      <Field label="Tags"><TagInput value={v.tags} onChange={(t) => setV({ ...v, tags: t })} /></Field>
      <div>
        <div className="mb-1.5 flex items-center justify-between"><span className="text-[12px] font-medium text-muted">Files · {v.mediaIds.length}</span><button type="button" onClick={() => fileRef.current?.click()} className="text-[12.5px] text-accent">+ Add files</button></div>
        <input ref={fileRef} type="file" multiple accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt" hidden onChange={async (e) => { if (!e.target.files?.length) return; const r = await addFiles(e.target.files); if (r.skipped.length) toast.error(`Skipped: ${r.skipped.join(', ')}`); setV((x) => ({ ...x, mediaIds: [...x.mediaIds, ...r.ids] })); e.target.value = ''; }} />
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">{media?.map((m) => <div key={m.id} className="relative aspect-square"><Thumb m={m} className="h-full w-full" /><button type="button" onClick={() => setV({ ...v, mediaIds: v.mediaIds.filter((x) => x !== m.id) })} className="absolute top-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-white" aria-label="Remove file"><X size={11} /></button></div>)}</div>
      </div>
      <div className="flex flex-wrap gap-4 text-[13px] text-muted">
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.favorite} onChange={(e) => setV({ ...v, favorite: e.target.checked })} className="accent-[var(--accent)]" /> Favourite</label>
        {!memory && <label className="flex items-center gap-2"><input type="checkbox" checked={toTimeline} onChange={(e) => setToTimeline(e.target.checked)} className="accent-[var(--accent)]" /> Also add to Life Timeline</label>}
      </div>
      <div className="-mx-5 -mb-4 mt-2 flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        {memory && <Button type="button" variant="ghost" size="sm" className="mr-auto text-danger" onClick={async () => { if (await confirm({ title: 'Move memory to Trash?', message: 'Its files stay stored until you empty Trash.', danger: true, confirmLabel: 'Move to Trash' })) { await repo('memories').remove(memory.id); onDone(); } }}>Delete</Button>}
        <Button type="submit" variant="primary">{memory ? 'Save' : 'Add memory'}</Button>
      </div>
    </form>
  );
}

function Lightbox({ state, onClose, onMove }: { state: { list: Media[]; i: number } | null; onClose: () => void; onMove: (i: number) => void }) {
  useEffect(() => {
    if (!state) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') onMove(Math.min(state.list.length - 1, state.i + 1)); if (e.key === 'ArrowLeft') onMove(Math.max(0, state.i - 1)); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [state, onClose, onMove]);
  const m = state?.list[state.i];
  return (
    <AnimatePresence>
      {state && m && (
        <motion.div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <div className="absolute top-4 right-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
            <Button size="icon" variant="ghost" icon={Download} onClick={() => downloadMedia(m)} aria-label="Download" className="text-white" />
            <Button size="icon" variant="ghost" icon={X} onClick={onClose} aria-label="Close" className="text-white" />
          </div>
          {state.i > 0 && <button className="absolute left-3 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" onClick={(e) => { e.stopPropagation(); onMove(state.i - 1); }} aria-label="Previous"><ChevronLeft /></button>}
          {state.i < state.list.length - 1 && <button className="absolute right-3 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" onClick={(e) => { e.stopPropagation(); onMove(state.i + 1); }} aria-label="Next"><ChevronRight /></button>}
          <motion.div key={m.id} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="max-h-full max-w-full" onClick={(e) => e.stopPropagation()}>
            {m.kind === 'image' ? <img src={mediaUrl(m)} alt={m.name} className="max-h-[86vh] max-w-[92vw] rounded-lg object-contain" />
              : m.kind === 'video' ? <video src={mediaUrl(m)} controls autoPlay className="max-h-[86vh] max-w-[92vw] rounded-lg" />
              : m.kind === 'audio' ? <div className="glass rounded-xl p-6"><div className="mb-3 text-white">{m.name}</div><audio src={mediaUrl(m)} controls autoPlay /></div>
              : <div className="glass rounded-xl p-6 text-center text-white"><FileText className="mx-auto mb-2" /><div className="mb-3">{m.name} · {formatBytes(m.size)}</div><Button variant="primary" icon={Download} onClick={() => downloadMedia(m)}>Download</Button></div>}
          </motion.div>
          <div className="absolute bottom-4 text-[12px] text-white/60">{state.i + 1} / {state.list.length} · {m.name}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

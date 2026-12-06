import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { addYears, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { Users, Plus, Cake, Heart, Lock, Pencil, CalendarHeart, History, Gift, X, MessageCircle, Sparkles, Star } from 'lucide-react';
import { repo } from '@/db/repo';
import { INTERACTION_KIND, PERSON_CATEGORY, PERSON_CATEGORY_LABEL, type Interaction, type Person } from '@/db/schema';
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Segmented, fadeUp, stagger } from '@/design/ui';
import { EntityModal, useRows, type EditState, type FieldDef } from '@/design/records';
import { useSettings } from '@/hooks';
import { cn, dayKey, uid } from '@/lib/utils';
import { toast } from 'sonner';

type Tab = 'people' | 'calendar' | 'timeline';
const personFields: FieldDef[] = [
  { key: 'name', label: 'Name', type: 'text', required: true, span: 2 },
  { key: 'category', label: 'Category', type: 'select', options: PERSON_CATEGORY.map((c) => ({ value: c, label: PERSON_CATEGORY_LABEL[c].replace(/s$/, '') })), required: true },
  { key: 'photo', label: 'Photo', type: 'image', span: 2 },
  { key: 'birthday', label: 'Birthday', type: 'date' },
  { key: 'howWeMet', label: 'How we met', type: 'textarea' },
  { key: 'remember', label: 'Things I want to remember', type: 'textarea' },
  { key: 'observations', label: 'Personal observations', type: 'textarea' },
  { key: 'giftIdeas', label: 'Gift ideas', type: 'tags', placeholder: 'Add idea…' },
  { key: 'tags', label: 'Tags', type: 'tags' },
  { key: 'relStatus', label: 'Relationship status', type: 'text', placeholder: 'e.g. Together, Long-distance', show: (v) => v.category === 'romantic' },
  { key: 'relStart', label: 'Together since', type: 'date', show: (v) => v.category === 'romantic' },
  { key: 'futurePlans', label: 'Future plans', type: 'textarea', show: (v) => v.category === 'romantic' },
];
const interactionFields: FieldDef[] = [
  { key: 'title', label: 'What happened', type: 'text', required: true, span: 2 },
  { key: 'kind', label: 'Type', type: 'select', options: INTERACTION_KIND, required: true },
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const KIND_ICON: Record<string, typeof Heart> = { experience: Sparkles, conversation: MessageCircle, date: Heart, gift: Gift, memory: Star, milestone: Star, reflection: Sparkles };

/** Next occurrence of a yyyy-mm-dd anniversary, from today. */
export function nextOccurrence(date: string, from = new Date()) {
  const d = parseISO(date);
  let n = new Date(from.getFullYear(), d.getMonth(), d.getDate());
  if (dayKey(n) < dayKey(from)) n = addYears(n, 1);
  return { date: n, days: differenceInCalendarDays(n, from), years: n.getFullYear() - d.getFullYear() };
}
const initials = (n: string) => n.split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();

export default function Relationships() {
  const s = useSettings();
  const [params, setParams] = useSearchParams();
  const people = useRows<Person>('people', undefined, (a, b) => a.name.localeCompare(b.name));
  const interactions = useRows<Interaction>('interactions', undefined, (a, b) => b.date.localeCompare(a.date));
  const [tab, setTab] = useState<Tab>('people');
  const [cat, setCat] = useState<string>('all');
  const [edit, setEdit] = useState<EditState>(null);
  useEffect(() => {
    if (params.get('new') === '1') { setEdit('new'); setParams((p) => { p.delete('new'); return p; }, { replace: true }); }
  }, [params, setParams]);
  const openId = params.get('open');
  const open = openId ? people?.find((p) => p.id === openId) : undefined;
  const setOpen = (id: string | null) => setParams((p) => { if (id) p.set('open', id); else p.delete('open'); return p; });
  const list = (people ?? []).filter((p) => cat === 'all' || p.category === cat);
  const romantic = (people ?? []).filter((p) => p.category === 'romantic');

  return (
    <>
      <PageHeader eyebrow="Life" title="Relationships" icon={Users} description={<span className="flex items-center gap-1.5"><Lock size={12} className="text-success" /> Private to this device. Never scored, never sent to AI.</span>}
        actions={<><Segmented layoutId="rel-tab" value={tab} onChange={setTab} options={[{ value: 'people', label: 'People', icon: Users }, { value: 'calendar', label: 'Social calendar', icon: CalendarHeart }, { value: 'timeline', label: 'Timeline', icon: History }]} /><Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>Person</Button></>} />

      {tab === 'people' && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            {['all', ...PERSON_CATEGORY].map((c) => (
              <button key={c} onClick={() => setCat(c)} className={cn('rounded-lg border px-3 py-1.5 text-[12.5px]', cat === c ? 'border-line-strong bg-s3 text-fg' : 'border-line text-muted hover:border-line-strong')}>
                {c === 'all' ? 'Everyone' : PERSON_CATEGORY_LABEL[c as Person['category']]} <span className="text-subtle">{c === 'all' ? people?.length || '' : people?.filter((p) => p.category === c).length || ''}</span>
              </button>
            ))}
          </div>
          {cat === 'romantic' && !romantic.length && (
            <div className="card mb-4 p-5 text-[13.5px] text-muted">
              <div className="mb-1 flex items-center gap-2 font-medium text-fg"><Heart size={15} className="text-accent" /> Relationship status: {s?.relationshipStatus || 'Not set'}</div>
              This space is ready whenever you want it. Crushes and dating are kept separate and never treated as a relationship automatically. <Link to="/settings" className="text-accent">Edit status</Link>
            </div>
          )}
          {!list.length ? (cat !== 'romantic' && <div className="card"><EmptyState icon={Users} title={cat === 'all' ? 'Nobody added yet' : `No ${PERSON_CATEGORY_LABEL[cat as Person['category']].toLowerCase()} added`} body="Add the people who matter: birthdays, how you met, things to remember, gift ideas." action={<Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>Add person</Button>} /></div>) : (
            <motion.div initial="hidden" animate="show" variants={stagger(0.03)} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {list.map((p) => {
                const b = p.birthday ? nextOccurrence(p.birthday) : null;
                return (
                  <motion.button key={p.id} variants={fadeUp} whileHover={{ y: -3 }} onClick={() => setOpen(p.id)} className="card flex flex-col items-center p-4 text-center">
                    {p.photo ? <img src={p.photo} alt="" className="mb-2 h-16 w-16 rounded-full object-cover" /> : <div className="mb-2 grid h-16 w-16 place-items-center rounded-full bg-s3 text-[18px] font-semibold text-muted">{initials(p.name)}</div>}
                    <div className="w-full truncate text-[14px] font-medium">{p.name}</div>
                    <div className="text-[11.5px] text-subtle">{PERSON_CATEGORY_LABEL[p.category].replace(/s$/, '')}</div>
                    {b && b.days <= 30 && <Badge color="var(--accent)" className="mt-2"><Cake size={10} />{b.days === 0 ? 'Today!' : `in ${b.days}d`}</Badge>}
                  </motion.button>
                );
              })}
            </motion.div>
          )}
        </>
      )}
      {tab === 'calendar' && <SocialCalendar people={people ?? []} onOpen={setOpen} />}
      {tab === 'timeline' && <RelTimeline interactions={interactions ?? []} people={people ?? []} onOpen={setOpen} />}

      <EntityModal state={edit} onClose={() => setEdit(null)} title="person" noun="person" table="people" fields={personFields} defaults={{ category: cat !== 'all' ? cat : 'friend' }} />
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name} size="lg">{open && <PersonDetail key={open.id} p={open} interactions={(interactions ?? []).filter((i) => i.personIds.includes(open.id))} onEdit={() => { setEdit(open); setOpen(null); }} />}</Modal>
    </>
  );
}

function PersonDetail({ p, interactions, onEdit }: { p: Person; interactions: Interaction[]; onEdit: () => void }) {
  const [log, setLog] = useState<EditState>(null);
  const [dateDraft, setDateDraft] = useState({ label: '', date: '' });
  const b = p.birthday ? nextOccurrence(p.birthday) : null;
  const sec = (label: string, text: string) => text ? <div><div className="eyebrow mb-0.5">{label}</div><p className="text-[13.5px] whitespace-pre-wrap text-muted">{text}</p></div> : null;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        {p.photo ? <img src={p.photo} alt="" className="h-20 w-20 rounded-full object-cover" /> : <div className="grid h-20 w-20 place-items-center rounded-full bg-s3 text-[22px] font-semibold text-muted">{initials(p.name)}</div>}
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2"><Badge>{PERSON_CATEGORY_LABEL[p.category].replace(/s$/, '')}</Badge>{p.tags.map((t) => <Badge key={t}>#{t}</Badge>)}</div>
          {b && <div className="mt-1.5 flex items-center gap-1.5 text-[13px] text-muted"><Cake size={13} /> {format(parseISO(p.birthday!), 'd MMMM')} · {b.days === 0 ? 'today!' : `in ${b.days} days`}{parseISO(p.birthday!).getFullYear() > 1900 ? ` (turns ${b.years})` : ''}</div>}
          {p.category === 'romantic' && (p.relStatus || p.relStart) && <div className="mt-1 flex items-center gap-1.5 text-[13px] text-muted"><Heart size={13} /> {p.relStatus}{p.relStart ? ` · since ${format(parseISO(p.relStart), 'd MMM yyyy')}` : ''}</div>}
        </div>
        <Button icon={Pencil} onClick={onEdit}>Edit</Button>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {sec('How we met', p.howWeMet)}
        {sec('Things to remember', p.remember)}
        {sec('Personal observations', p.observations)}
        {p.category === 'romantic' && sec('Future plans', p.futurePlans)}
      </div>
      {p.giftIdeas.length > 0 && <div><div className="eyebrow mb-1">Gift ideas</div><div className="flex flex-wrap gap-1.5">{p.giftIdeas.map((g) => <Badge key={g}><Gift size={10} />{g}</Badge>)}</div></div>}
      <div>
        <div className="eyebrow mb-1.5">Important dates</div>
        {p.importantDates.map((d) => (
          <div key={d.id} className="group flex items-center gap-2 py-1 text-[13px]">
            <span className="num w-24 text-subtle">{format(parseISO(d.date), 'd MMM yyyy')}</span><span className="flex-1">{d.label}</span>
            <button className="text-subtle opacity-0 group-hover:opacity-100 hover:text-danger" onClick={() => repo('people').update(p.id, { importantDates: p.importantDates.filter((x) => x.id !== d.id) })} aria-label="Remove date"><X size={13} /></button>
          </div>
        ))}
        <form className="mt-1 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!dateDraft.label || !dateDraft.date) return toast.error('Add a label and a date'); await repo('people').update(p.id, { importantDates: [...p.importantDates, { id: uid(), ...dateDraft }] }); setDateDraft({ label: '', date: '' }); }}>
          <Input value={dateDraft.label} onChange={(e) => setDateDraft({ ...dateDraft, label: e.target.value })} placeholder="e.g. Anniversary, first met" />
          <Input type="date" value={dateDraft.date} onChange={(e) => setDateDraft({ ...dateDraft, date: e.target.value })} className="w-40" />
          <Button type="submit" size="icon" icon={Plus} aria-label="Add date" />
        </form>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between"><span className="eyebrow">Shared experiences & notes</span><Button size="sm" icon={Plus} onClick={() => setLog('new')}>Log</Button></div>
        {!interactions.length ? <div className="text-[12.5px] text-subtle">Nothing logged yet: conversations, experiences, gifts, memories.</div> : interactions.map((i) => {
          const Icon = KIND_ICON[i.kind] ?? Sparkles;
          return (
            <button key={i.id} onClick={() => setLog(i)} className="flex w-full items-start gap-2.5 border-b border-line py-2 text-left last:border-0 hover:bg-s2">
              <Icon size={14} className="mt-0.5 text-accent" />
              <div className="min-w-0 flex-1"><div className="text-[13.5px]">{i.title}</div>{i.notes && <div className="line-clamp-2 text-[12px] text-subtle">{i.notes}</div>}</div>
              <span className="num shrink-0 text-[11.5px] text-subtle">{format(parseISO(i.date), 'd MMM yy')}</span>
            </button>
          );
        })}
      </div>
      <EntityModal state={log} onClose={() => setLog(null)} title="entry" noun="entry" table="interactions" fields={interactionFields} defaults={{ personIds: log && log !== 'new' ? log.personIds : [p.id], date: dayKey(), kind: p.category === 'romantic' || p.category === 'dating' ? 'date' : 'experience' }} size="md" />
    </div>
  );
}

function SocialCalendar({ people, onOpen }: { people: Person[]; onOpen: (id: string) => void }) {
  const items = useMemo(() => {
    const out: { id: string; personId: string; name: string; label: string; date: Date; days: number; photo?: string | null }[] = [];
    for (const p of people) {
      if (p.birthday) { const n = nextOccurrence(p.birthday); out.push({ id: p.id + 'b', personId: p.id, name: p.name, label: 'Birthday', date: n.date, days: n.days, photo: p.photo }); }
      for (const d of p.importantDates) { const n = nextOccurrence(d.date); out.push({ id: d.id, personId: p.id, name: p.name, label: d.label, date: n.date, days: n.days, photo: p.photo }); }
    }
    return out.sort((a, b) => a.days - b.days);
  }, [people]);
  if (!items.length) return <div className="card"><EmptyState icon={CalendarHeart} title="No birthdays or dates yet" body="Add birthdays and important dates to people. They show up here and on your Calendar." /></div>;
  const byMonth: [string, typeof items][] = [];
  for (const i of items) { const k = format(i.date, 'MMMM yyyy'); const last = byMonth[byMonth.length - 1]; if (last && last[0] === k) last[1].push(i); else byMonth.push([k, [i]]); }
  return (
    <div className="space-y-4">
      {byMonth.map(([m, list]) => (
        <Card key={m} title={m} icon={CalendarHeart}>
          {list.map((i) => (
            <button key={i.id} onClick={() => onOpen(i.personId)} className="flex w-full items-center gap-3 border-b border-line py-2 text-left last:border-0 hover:bg-s2">
              <span className="num w-12 text-center"><span className="block text-[17px] leading-none font-semibold">{format(i.date, 'd')}</span><span className="text-[10.5px] text-subtle uppercase">{format(i.date, 'EEE')}</span></span>
              {i.photo ? <img src={i.photo} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-s3 text-[11px] font-semibold">{initials(i.name)}</span>}
              <span className="flex-1 text-[13.5px]">{i.name} <span className="text-subtle">· {i.label}</span></span>
              <Badge color={i.days <= 7 ? 'var(--accent)' : undefined}>{i.days === 0 ? 'Today' : `${i.days}d`}</Badge>
            </button>
          ))}
        </Card>
      ))}
    </div>
  );
}

function RelTimeline({ interactions, people, onOpen }: { interactions: Interaction[]; people: Person[]; onOpen: (id: string) => void }) {
  const pmap = Object.fromEntries(people.map((p) => [p.id, p]));
  if (!interactions.length) return <div className="card"><EmptyState icon={History} title="No shared moments logged" body="Open a person and log experiences, conversations or memories." /></div>;
  return (
    <div className="relative ml-3 border-l border-line-strong pl-6">
      {interactions.map((i) => {
        const Icon = KIND_ICON[i.kind] ?? Sparkles;
        return (
          <motion.div key={i.id} initial={{ opacity: 0, x: -10 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} className="relative mb-4">
            <span className="absolute top-3 -left-[34px] grid h-5 w-5 place-items-center rounded-full border border-line-strong bg-bg"><Icon size={10} className="text-accent" /></span>
            <div className="card p-3.5">
              <div className="mb-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-subtle"><span className="num">{format(parseISO(i.date), 'd MMM yyyy')}</span><Badge>{i.kind}</Badge>{i.personIds.map((id) => pmap[id] && <button key={id} onClick={() => onOpen(id)} className="text-accent hover:underline">{pmap[id].name}</button>)}</div>
              <div className="text-[14px]">{i.title}</div>
              {i.notes && <p className="mt-1 text-[12.5px] whitespace-pre-wrap text-muted">{i.notes}</p>}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}


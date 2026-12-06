import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { formatDistanceToNow } from 'date-fns';
import { Library, Plus, Search, Star, ChevronRight, FileText, Link2, Eye, Pencil, Columns2, Paperclip, Download, X, Trash, CornerDownRight, LayoutTemplate, Inbox, ChevronLeft } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repo } from '@/db/repo';
import { NOTE_KIND, NOTE_KIND_LABEL, type Note } from '@/db/schema';
import { Badge, Button, EmptyState, Input, Modal, PageHeader, Segmented, Select, TagInput, confirm } from '@/design/ui';
import { useRows } from '@/design/records';
import { backlinks, linkify } from '@/lib/wikilinks';
import { addFiles, downloadMedia, formatBytes } from '@/services/media';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';

const TEMPLATES: { kind: Note['kind']; title: string; body: string }[] = [
  { kind: 'book', title: 'Book: ', body: '**Author:** \n**Started:** \n**Rating:** /5\n\n## Big ideas\n- \n\n## Quotes\n> \n\n## How I’ll apply this\n- \n' },
  { kind: 'course', title: 'Course: ', body: '**Provider:** \n**Link:** \n\n## Key concepts\n- \n\n## Notes by lesson\n### Lesson 1\n\n## Questions\n- \n' },
  { kind: 'meeting', title: 'Meeting: ', body: '**Date:** \n**People:** \n\n## Agenda\n- \n\n## Notes\n\n## Decisions\n- \n\n## Action items\n- [ ] \n' },
  { kind: 'idea', title: 'Idea: ', body: '## The idea\n\n## Why it could matter\n\n## Who it’s for\n\n## Riskiest assumption\n\n## Next small test\n- [ ] \n' },
  { kind: 'research', title: 'Research: ', body: '## Question\n\n## Sources\n- \n\n## Findings\n\n## So what?\n' },
  { kind: 'concept', title: 'Concept: ', body: '## Definition\n\n## Example\n\n## Where it applies\n\n## Related\n- [[ ]]\n' },
  { kind: 'snippet', title: 'Snippet: ', body: '```ts\n\n```\n\n**What it does:** \n**Gotchas:** \n' },
  { kind: 'quote', title: 'Quote', body: '> \n\n— \n\n**Why it resonates:** \n' },
  { kind: 'insight', title: 'Insight: ', body: '## What I noticed\n\n## Why it matters to me\n\n## What I’ll do differently\n' },
  { kind: 'article', title: 'Article: ', body: '**Link:** \n\n## Summary\n\n## Takeaways\n- \n' },
];

export default function Knowledge() {
  const [params, setParams] = useSearchParams();
  const notes = useRows<Note>('notes', undefined, (a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [tag, setTag] = useState('all');
  const [tplOpen, setTplOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const openId = params.get('open');
  const current = openId ? notes?.find((n) => n.id === openId) : undefined;
  const open = (id: string | null) => setParams((p) => { if (id) p.set('open', id); else p.delete('open'); return p; });

  const create = async (data: Partial<Note> = {}) => {
    const n = await repo('notes').create({ title: 'Untitled', ...data, order: Date.now() });
    open(n.id);
    return n;
  };
  useEffect(() => {
    if (params.get('new') === '1') { setParams((p) => { p.delete('new'); return p; }, { replace: true }); create(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const tags = useMemo(() => [...new Set((notes ?? []).flatMap((n) => n.tags))].sort(), [notes]);
  const filtering = !!q || kind !== 'all' || tag !== 'all';
  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return (notes ?? []).filter((n) => (kind === 'all' || n.kind === kind) && (tag === 'all' || n.tags.includes(tag)) && (!ql || `${n.title} ${n.body} ${n.tags.join(' ')} ${n.source}`.toLowerCase().includes(ql)));
  }, [notes, q, kind, tag]);
  const ids = new Set((notes ?? []).map((n) => n.id));
  const children = (id: string | null) => (notes ?? []).filter((n) => (id ? n.parentId === id : !n.parentId || !ids.has(n.parentId)));
  const favorites = (notes ?? []).filter((n) => n.favorite);
  const inbox = useLiveQuery(async () => alive(await db.captures.toArray()).filter((c) => !c.processed).length, []);

  const TreeNode = ({ n, depth }: { n: Note; depth: number }) => {
    const kids = children(n.id);
    const isCol = collapsed.has(n.id);
    return (
      <div>
        <div className={cn('group flex h-7 items-center gap-1 rounded-md pr-1 text-[13px]', current?.id === n.id ? 'bg-s3 text-fg' : 'text-muted hover:bg-s2 hover:text-fg')} style={{ paddingLeft: 4 + depth * 14 }}>
          <button onClick={() => setCollapsed((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })} className={cn('grid h-4 w-4 place-items-center text-subtle', !kids.length && 'invisible')} aria-label={isCol ? 'Expand' : 'Collapse'}>
            <ChevronRight size={12} className={cn('transition-transform', !isCol && 'rotate-90')} />
          </button>
          <button onClick={() => open(n.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
            <span className="w-4 shrink-0 text-center text-[12px]">{n.icon || <FileText size={12} className="inline text-subtle" />}</span>
            <span className="truncate">{n.title}</span>
          </button>
          <button onClick={() => create({ parentId: n.id })} className="text-subtle opacity-0 group-hover:opacity-100 hover:text-fg" aria-label={`Add page inside ${n.title}`}><Plus size={13} /></button>
        </div>
        {!isCol && kids.map((c) => <TreeNode key={c.id} n={c} depth={depth + 1} />)}
      </div>
    );
  };

  return (
    <>
      <PageHeader eyebrow="Insight" title="Knowledge Vault" icon={Library} description="Your second brain: ideas, notes, research, quotes, snippets. Link pages with [[Page title]]."
        actions={<><Button icon={LayoutTemplate} onClick={() => setTplOpen(true)}>Templates</Button><Button variant="primary" icon={Plus} onClick={() => create()}>New page</Button></>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className={cn('card h-fit p-3 lg:sticky lg:top-4', current && 'hidden lg:block')}>
          <div className="relative mb-2"><Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-subtle" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vault" className="h-8 py-1 pl-7 text-[12.5px]" /></div>
          <div className="mb-3 grid grid-cols-2 gap-1.5">
            <Select value={kind} onChange={(e) => setKind(e.target.value)} className="h-8 py-1 text-[12px]" aria-label="Type"><option value="all">All types</option>{NOTE_KIND.map((k) => <option key={k} value={k}>{NOTE_KIND_LABEL[k]}</option>)}</Select>
            <Select value={tag} onChange={(e) => setTag(e.target.value)} className="h-8 py-1 text-[12px]" aria-label="Tag"><option value="all">All tags</option>{tags.map((t) => <option key={t} value={t}>#{t}</option>)}</Select>
          </div>
          {!!inbox && <Link to="/inbox" className="mb-3 flex items-center gap-2 rounded-md border border-accent/30 bg-accent/5 px-2.5 py-1.5 text-[12.5px] text-muted hover:text-fg"><Inbox size={13} className="text-accent" /> Quick Capture <Badge className="ml-auto">{inbox}</Badge></Link>}
          <div className="max-h-[62vh] overflow-y-auto">
            {filtering ? (
              filtered.length ? filtered.map((n) => (
                <button key={n.id} onClick={() => open(n.id)} className={cn('block w-full rounded-md px-2 py-1.5 text-left', current?.id === n.id ? 'bg-s3' : 'hover:bg-s2')}>
                  <div className="truncate text-[13px]">{n.icon} {n.title}</div>
                  <div className="text-[11px] text-subtle">{NOTE_KIND_LABEL[n.kind]}</div>
                </button>
              )) : <div className="px-2 py-4 text-[12.5px] text-subtle">No matches.</div>
            ) : (
              <>
                {favorites.length > 0 && <div className="mb-3"><div className="eyebrow mb-1 px-1">Favorites</div>{favorites.map((n) => <button key={n.id} onClick={() => open(n.id)} className={cn('flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left text-[13px]', current?.id === n.id ? 'bg-s3' : 'text-muted hover:bg-s2')}><Star size={11} className="fill-warning text-warning" /><span className="truncate">{n.title}</span></button>)}</div>}
                <div className="eyebrow mb-1 px-1">Pages · {notes?.length ?? 0}</div>
                {notes && !notes.length ? <div className="px-2 py-3 text-[12.5px] text-subtle">Empty. Create a page or start from a template.</div> : children(null).map((n) => <TreeNode key={n.id} n={n} depth={0} />)}
              </>
            )}
          </div>
        </aside>
        <section className={cn(!current && 'hidden lg:block')}>
          <AnimatePresence mode="wait">
            {current ? (
              <motion.div key={current.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                <Editor note={current} notes={notes ?? []} onOpen={open} onCreate={create} />
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card">
                <EmptyState icon={Library} title={notes?.length ? 'Pick a page' : 'Start your second brain'} body="Pages can nest inside pages. Type [[ and a page title to link ideas together. Backlinks are tracked automatically." action={<Button variant="primary" icon={Plus} onClick={() => create()}>New page</Button>} className="py-16" />
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
      <Modal open={tplOpen} onClose={() => setTplOpen(false)} title="Start from a template">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {TEMPLATES.map((t) => (
            <button key={t.kind} onClick={async () => { setTplOpen(false); await create({ kind: t.kind, title: t.title.endsWith(': ') ? `${t.title}Untitled` : t.title, body: t.body }); }} className="rounded-lg border border-line bg-s2 p-3 text-left hover:border-line-strong">
              <div className="text-[13.5px] font-medium">{NOTE_KIND_LABEL[t.kind]}</div>
              <div className="mt-0.5 line-clamp-2 text-[11.5px] text-subtle">{t.body.replace(/[#>*`-]/g, '').replace(/\s+/g, ' ').slice(0, 80)}</div>
            </button>
          ))}
        </div>
      </Modal>
    </>
  );
}

function Editor({ note, notes, onOpen, onCreate }: { note: Note; notes: Note[]; onOpen: (id: string | null) => void; onCreate: (d: Partial<Note>) => Promise<Note> }) {
  const [v, setV] = useState({ title: note.title, body: note.body, kind: note.kind, tags: note.tags, url: note.url, source: note.source, icon: note.icon, parentId: note.parentId ?? '', favorite: note.favorite, mediaIds: note.mediaIds });
  const [mode, setMode] = useState<'write' | 'split' | 'preview'>(note.body ? 'preview' : 'write');
  const [saved, setSaved] = useState(true);
  const dirty = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => { dirty.current = true; setSaved(false); setV((p) => ({ ...p, [k]: val })); };
  useEffect(() => {
    if (!dirty.current) return;
    const h = setTimeout(async () => {
      try {
        await repo('notes').update(note.id, { ...v, title: v.title.trim() || 'Untitled', parentId: v.parentId || null });
        setSaved(true);
      } catch (e) { toast.error((e as Error).message); }
    }, 600);
    return () => clearTimeout(h);
  }, [v, note.id]);
  const media = useLiveQuery(async () => (v.mediaIds.length ? (await db.media.bulkGet(v.mediaIds)).filter(Boolean) : []), [v.mediaIds.join()]);
  const back = useMemo(() => backlinks(notes, { id: note.id, title: v.title }), [notes, note.id, v.title]);
  const kids = notes.filter((n) => n.parentId === note.id);
  const descendants = (id: string): string[] => notes.filter((n) => n.parentId === id).flatMap((n) => [n.id, ...descendants(n.id)]);
  const invalidParents = new Set([note.id, ...descendants(note.id)]);
  const crumbs: Note[] = [];
  for (let p = notes.find((n) => n.id === note.parentId); p && crumbs.length < 6; p = notes.find((n) => n.id === p!.parentId)) crumbs.unshift(p);

  const followLink = async (title: string) => {
    const t = notes.find((n) => n.title.trim().toLowerCase() === title.toLowerCase());
    if (t) return onOpen(t.id);
    if (await confirm({ title: `Create “${title}”?`, message: 'No page with this title exists yet.', confirmLabel: 'Create page' })) await onCreate({ title });
  };
  const preview = (
    <div className="prose-life min-h-[360px]">
      {v.body.trim() ? (
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
          a: ({ href, children }) => href?.startsWith('#note:')
            ? <button type="button" onClick={() => followLink(decodeURIComponent(href.slice(6)))} className={cn('rounded px-0.5 underline decoration-dotted underline-offset-4', notes.some((n) => n.title.trim().toLowerCase() === decodeURIComponent(href.slice(6)).toLowerCase()) ? 'text-accent' : 'text-warning')}>{children}</button>
            : <a href={href} target="_blank" rel="noreferrer">{children}</a>,
        }}>{linkify(v.body)}</ReactMarkdown>
      ) : <p className="text-subtle">Nothing here yet.</p>}
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="card flex min-h-[70vh] flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <Button size="icon-sm" variant="ghost" icon={ChevronLeft} onClick={() => onOpen(null)} className="lg:hidden" aria-label="Back to pages" />
          <div className="flex min-w-0 flex-1 items-center gap-1 text-[12px] text-subtle">
            {crumbs.map((c) => <span key={c.id} className="flex items-center gap-1"><button onClick={() => onOpen(c.id)} className="truncate hover:text-fg">{c.title}</button><ChevronRight size={11} /></span>)}
            <span className="truncate text-muted">{v.title}</span>
          </div>
          <span className="text-[11.5px] text-subtle">{saved ? `Saved · edited ${formatDistanceToNow(note.updatedAt, { addSuffix: true })}` : 'Saving…'}</span>
          <button onClick={() => set('favorite', !v.favorite)} aria-label={v.favorite ? 'Unfavorite' : 'Favorite'} className="p-1"><Star size={16} className={v.favorite ? 'fill-warning text-warning' : 'text-subtle hover:text-fg'} /></button>
          <Segmented layoutId="kv-mode" value={mode} onChange={setMode} options={[{ value: 'write', label: 'Write', icon: Pencil }, { value: 'split', label: 'Split', icon: Columns2 }, { value: 'preview', label: 'Read', icon: Eye }]} />
          <Button size="icon-sm" variant="ghost" icon={Trash} aria-label="Delete page" onClick={async () => {
            if (await confirm({ title: 'Move page to Trash?', message: kids.length ? `Its ${kids.length} sub-page(s) will move up a level.` : 'You can restore it from Settings → Trash.', danger: true, confirmLabel: 'Move to Trash' })) {
              for (const k of kids) await repo('notes').update(k.id, { parentId: note.parentId ?? null });
              await repo('notes').remove(note.id);
              onOpen(null);
            }
          }} />
        </div>
        <div className="flex flex-1 flex-col px-5 py-4 md:px-8">
          <div className="mb-2 flex items-center gap-2">
            <input value={v.icon} onChange={(e) => set('icon', [...e.target.value].slice(-2).join(''))} placeholder="📄" className="w-10 rounded-md bg-transparent text-center text-[22px] outline-none hover:bg-s2" aria-label="Page icon (emoji)" />
            <input value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="Untitled" className="min-w-0 flex-1 bg-transparent text-[26px] font-semibold tracking-tight outline-none" aria-label="Page title" />
          </div>
          <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Select value={v.kind} onChange={(e) => set('kind', e.target.value as Note['kind'])} className="h-8 py-1 text-[12.5px]" aria-label="Type">{NOTE_KIND.map((k) => <option key={k} value={k}>{NOTE_KIND_LABEL[k]}</option>)}</Select>
            <Select value={v.parentId} onChange={(e) => set('parentId', e.target.value)} className="h-8 py-1 text-[12.5px]" aria-label="Parent page"><option value="">Top level</option>{notes.filter((n) => !invalidParents.has(n.id)).map((n) => <option key={n.id} value={n.id}>Inside: {n.title}</option>)}</Select>
            {['book', 'quote', 'article', 'link', 'course', 'research'].includes(v.kind) ? (
              <Input value={v.kind === 'book' || v.kind === 'quote' ? v.source : v.url} onChange={(e) => set(v.kind === 'book' || v.kind === 'quote' ? 'source' : 'url', e.target.value)} placeholder={v.kind === 'book' ? 'Author' : v.kind === 'quote' ? 'Who said it' : 'URL'} className="h-8 py-1 text-[12.5px]" />
            ) : <div />}
          </div>
          <div className={cn('flex-1', mode === 'split' && 'grid grid-cols-1 gap-6 md:grid-cols-2')}>
            {mode !== 'preview' && <textarea value={v.body} onChange={(e) => set('body', e.target.value)} placeholder={'Write in markdown.\n\nLink ideas with [[Another page]] — backlinks appear automatically.'} className="h-full min-h-[360px] w-full resize-none bg-transparent font-mono text-[13.5px] leading-[1.75] outline-none placeholder:font-sans placeholder:text-subtle/70" aria-label="Page body" autoFocus={!note.body} />}
            {mode !== 'write' && preview}
          </div>
          <div className="mt-4 border-t border-line pt-3"><TagInput value={v.tags} onChange={(t) => set('tags', t)} placeholder="Add tags…" /></div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="card p-4">
          <div className="eyebrow mb-2 flex items-center gap-1"><Link2 size={10} /> Backlinks · {back.length}</div>
          {!back.length ? <div className="text-[12px] text-subtle">No pages link here yet. Mention <code className="rounded bg-s3 px-1">[[{v.title}]]</code> elsewhere.</div> : back.map((b) => <button key={b.id} onClick={() => onOpen(b.id)} className="block w-full truncate rounded px-1.5 py-1 text-left text-[13px] text-muted hover:bg-s2 hover:text-fg">{b.icon} {b.title}</button>)}
        </div>
        <div className="card p-4">
          <div className="eyebrow mb-2 flex items-center gap-1"><CornerDownRight size={10} /> Sub-pages · {kids.length}</div>
          {kids.map((k) => <button key={k.id} onClick={() => onOpen(k.id)} className="block w-full truncate rounded px-1.5 py-1 text-left text-[13px] text-muted hover:bg-s2 hover:text-fg">{k.icon} {k.title}</button>)}
          <button onClick={() => onCreate({ parentId: note.id })} className="mt-1 flex items-center gap-1 text-[12.5px] text-accent"><Plus size={12} /> Add sub-page</button>
        </div>
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between"><span className="eyebrow flex items-center gap-1"><Paperclip size={10} /> Attachments</span><button onClick={() => fileRef.current?.click()} className="text-[12px] text-accent">+ Attach</button></div>
          <input ref={fileRef} type="file" multiple hidden onChange={async (e) => { if (!e.target.files?.length) return; const r = await addFiles(e.target.files); if (r.skipped.length) toast.error(`Skipped: ${r.skipped.join(', ')}`); set('mediaIds', [...v.mediaIds, ...r.ids]); e.target.value = ''; }} />
          {!media?.length ? <div className="text-[12px] text-subtle">Files stay on this device.</div> : media.map((m) => m && (
            <div key={m.id} className="group flex items-center gap-2 py-1 text-[12.5px]">
              {m.thumb ? <img src={m.thumb} alt="" className="h-7 w-7 rounded object-cover" /> : <FileText size={14} className="text-subtle" />}
              <span className="min-w-0 flex-1 truncate">{m.name}</span><span className="text-[11px] text-subtle">{formatBytes(m.size)}</span>
              <button onClick={() => downloadMedia(m)} className="text-subtle hover:text-fg" aria-label="Download"><Download size={13} /></button>
              <button onClick={() => set('mediaIds', v.mediaIds.filter((x) => x !== m.id))} className="text-subtle hover:text-danger" aria-label="Remove attachment"><X size={13} /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

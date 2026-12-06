import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { formatDistanceToNow } from 'date-fns';
import { Inbox as InboxIcon, Library, SquareCheck, NotebookPen, Target, ClockArrowLeft, Check, Trash, Plus, ChevronDown } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repo, repos } from '@/db/repo';
import type { Capture } from '@/db/schema';
import { Button, EmptyState, PageHeader } from '@/design/ui';
import { useUI } from '@/stores/ui';
import { award } from '@/services/xp';
import { dayKey, cn } from '@/lib/utils';
import { toast } from 'sonner';

export default function Inbox() {
  const items = useLiveQuery(async () => alive(await db.captures.toArray()).sort((a, b) => b.createdAt - a.createdAt), []);
  const open = useUI((u) => u.openQuickAdd);
  const [showDone, setShowDone] = useState(false);
  const pending = items?.filter((c) => !c.processed) ?? [];
  const done = items?.filter((c) => c.processed) ?? [];

  const convert = async (c: Capture, to: 'task' | 'journal' | 'goal' | 'timeline' | 'note') => {
    const title = c.text.split('\n')[0].slice(0, 280);
    if (to === 'task') await repos.tasks.create({ title, description: c.text.length > title.length ? c.text : '' });
    if (to === 'journal') {
      const e = await repos.journal.create({ date: dayKey(), body: c.text, kind: 'free' });
      await award('journal', e.id, 'Journal entry');
    }
    if (to === 'note') await repo('notes').create({ title, body: c.text.length > title.length ? c.text : '', kind: 'idea', order: Date.now() });
    if (to === 'goal') await repos.goals.create({ title, description: c.text.length > title.length ? c.text : '' });
    if (to === 'timeline') await repos.timeline.create({ title, date: dayKey(new Date(c.createdAt)), description: c.text.length > title.length ? c.text : '' });
    await repos.captures.update(c.id, { processed: true });
    toast.success(`Moved to ${to === 'timeline' ? 'Life Timeline' : to === 'note' ? 'Knowledge Vault' : to[0].toUpperCase() + to.slice(1) + 's'}`);
  };

  return (
    <>
      <PageHeader eyebrow="Knowledge" title="Quick Capture" icon={InboxIcon} description="Dump anything here. Sort it later. Press Q anywhere to capture." actions={<Button variant="primary" icon={Plus} onClick={() => open('capture')}>Capture</Button>} />
      {!pending.length ? (
        <div className="card"><EmptyState icon={InboxIcon} title="Inbox zero" body="Nothing waiting to be organised." className="py-14" /></div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {pending.map((c) => (
              <motion.div key={c.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, height: 0, marginBottom: 0 }} className="card p-4">
                <div className="mb-3 whitespace-pre-wrap text-[14px] leading-relaxed">{c.text}</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-auto text-[11.5px] text-subtle">{formatDistanceToNow(c.createdAt, { addSuffix: true })}</span>
                  <Button size="sm" icon={SquareCheck} onClick={() => convert(c, 'task')}>Task</Button>
                  <Button size="sm" icon={NotebookPen} onClick={() => convert(c, 'journal')}>Journal</Button>
                  <Button size="sm" icon={Library} onClick={() => convert(c, 'note')}>Note</Button>
                  <Button size="sm" icon={Target} onClick={() => convert(c, 'goal')}>Goal</Button>
                  <Button size="sm" icon={ClockArrowLeft} onClick={() => convert(c, 'timeline')}>Timeline</Button>
                  <Button size="sm" variant="ghost" icon={Check} onClick={() => repos.captures.update(c.id, { processed: true })} aria-label="Mark processed">Done</Button>
                  <Button size="icon-sm" variant="ghost" icon={Trash} onClick={async () => { await repos.captures.remove(c.id); toast('Moved to Trash'); }} aria-label="Delete capture" />
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {done.length > 0 && (
        <div className="mt-6">
          <button onClick={() => setShowDone(!showDone)} className="mb-2 flex items-center gap-1 text-[12.5px] text-subtle hover:text-muted">
            <ChevronDown size={14} className={cn('transition-transform', !showDone && '-rotate-90')} /> Processed ({done.length})
          </button>
          {showDone && <div className="card divide-y divide-line">{done.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-4 py-2 text-[13px] text-muted">
              <span className="flex-1 truncate">{c.text}</span>
              <Button size="sm" variant="ghost" onClick={() => repos.captures.update(c.id, { processed: false })}>Restore to inbox</Button>
            </div>
          ))}</div>}
        </div>
      )}
    </>
  );
}

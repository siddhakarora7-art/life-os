import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, CircleDot, Inbox, NotebookPen, Plus, Search, SquareCheck, Target, ClockArrowLeft, Rocket, Repeat, SunMoon, Download, Users, GraduationCap, Network, Dumbbell, Wallet, Library, BookOpen, FileText, Images, Swords, type LucideIcon } from 'lucide-react';
import { useUI, type QuickAddKind } from '@/stores/ui';
import { MODULES } from './modules';
import { searchAll, type SearchHit } from '@/services/search';
import { parseDateWord } from '@/lib/parse';
import { saveSettings, useSettings } from '@/hooks';
import { exportToFile } from '@/services/backup';
import { toast } from 'sonner';
import { Kbd } from '@/design/ui';

const HIT_ICON: Record<SearchHit['type'], LucideIcon> = {
  task: SquareCheck, event: CalendarDays, goal: Target, journal: NotebookPen, timeline: ClockArrowLeft, project: Rocket, capture: Inbox, habit: Repeat,
  person: Users, assessment: GraduationCap, course: BookOpen, skill: Network, exercise: Dumbbell, transaction: Wallet, note: Library, learning: GraduationCap, page: FileText, memory: Images, quest: Swords,
};

const CREATE: { kind: QuickAddKind; label: string; icon: LucideIcon; hint?: string }[] = [
  { kind: 'task', label: 'New task', icon: SquareCheck, hint: 'N' },
  { kind: 'journal', label: 'Write journal entry', icon: NotebookPen },
  { kind: 'event', label: 'Add event', icon: CalendarDays },
  { kind: 'goal', label: 'Create goal', icon: Target },
  { kind: 'timeline', label: 'Record a life event', icon: ClockArrowLeft },
  { kind: 'habit', label: 'New habit', icon: Repeat },
  { kind: 'capture', label: 'Quick capture', icon: Inbox, hint: 'Q' },
];

const itemCls =
  'flex h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-[13.5px] text-muted data-[selected=true]:bg-s3 data-[selected=true]:text-fg';

export function CommandPalette() {
  const { paletteOpen: open, setPalette, openQuickAdd } = useUI();
  const nav = useNavigate();
  const settings = useSettings();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const journalUnlocked = useUI((s) => s.journalUnlocked);

  useEffect(() => {
    if (!open) setQ('');
  }, [open]);
  useEffect(() => {
    let alive = true;
    const h = setTimeout(async () => {
      const r = await searchAll(q, { includeJournalBody: !settings?.journalPinHash || journalUnlocked });
      if (alive) setHits(r);
    }, 80);
    return () => {
      alive = false;
      clearTimeout(h);
    };
  }, [q, settings?.journalPinHash, journalUnlocked]);

  const go = (path: string) => {
    setPalette(false);
    nav(path);
  };
  const date = q.trim() ? parseDateWord(q.trim().replace(/^(go to|date)\s+/i, '')) : null;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[65] flex items-start justify-center p-3 pt-[12vh]">
          <motion.div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPalette(false)} />
          <motion.div
            className="glass relative w-full max-w-xl overflow-hidden rounded-xl shadow-[var(--shadow-pop)]"
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            transition={{ type: 'spring', stiffness: 520, damping: 36 }}
          >
            <Command label="Command palette" loop onKeyDown={(e) => e.key === 'Escape' && setPalette(false)}>
              <div className="flex items-center gap-3 border-b border-line px-4">
                <Search size={16} className="text-subtle" />
                <Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Search everything, jump anywhere, create anything…" className="h-13 flex-1 bg-transparent py-4 text-[15px] outline-none placeholder:text-subtle" />
                <Kbd>esc</Kbd>
              </div>
              <Command.List className="max-h-[56vh] overflow-y-auto p-2">
                <Command.Empty className="px-3 py-8 text-center text-[13px] text-subtle">No results. Try "task", a date like "tomorrow", or a module name.</Command.Empty>

                {date && (
                  <Command.Group heading="Go to date" className="cmdk-group">
                    <Command.Item value={`date ${q}`} keywords={[q]} onSelect={() => go(`/my-day?date=${date}`)} className={itemCls}>
                      <CalendarDays size={16} /> Open My Day for <span className="text-fg">{date}</span>
                    </Command.Item>
                    <Command.Item value={`calendar ${q}`} keywords={[q]} onSelect={() => go(`/calendar?date=${date}`)} className={itemCls}>
                      <CalendarDays size={16} /> Show {date} in Calendar
                    </Command.Item>
                  </Command.Group>
                )}

                {hits.length > 0 && (
                  <Command.Group heading="Results" className="cmdk-group">
                    {hits.map((h) => {
                      const Icon = HIT_ICON[h.type];
                      return (
                        <Command.Item key={h.type + h.id} value={`${h.type}-${h.id} ${h.title}`} keywords={[q]} onSelect={() => go(h.href)} className={itemCls}>
                          <Icon size={16} className="shrink-0" />
                          <span className="truncate text-fg">{h.title}</span>
                          <span className="ml-auto shrink-0 text-[11.5px] text-subtle">{h.subtitle}</span>
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                )}

                <Command.Group heading="Create" className="cmdk-group">
                  {CREATE.map((c) => (
                    <Command.Item key={c.kind} value={`create ${c.label}`} onSelect={() => openQuickAdd(c.kind, c.kind === 'task' && q && !date ? { title: q } : undefined)} className={itemCls}>
                      <Plus size={16} />
                      <c.icon size={14} className="-ml-1.5 text-subtle" />
                      {c.label}
                      {c.hint && <span className="ml-auto"><Kbd>{c.hint}</Kbd></span>}
                    </Command.Item>
                  ))}
                </Command.Group>

                <Command.Group heading="Log" className="cmdk-group">
                  {[
                    { label: 'Add expense', icon: Wallet, to: '/finance?add=expense' },
                    { label: 'Log workout', icon: Dumbbell, to: '/fitness?log=1' },
                    { label: 'Add person', icon: Users, to: '/relationships?new=1' },
                    { label: 'Add project', icon: Rocket, to: '/projects?new=1' },
                    { label: 'New knowledge page', icon: FileText, to: '/knowledge?new=1' },
                    { label: 'Add memory', icon: Images, to: '/memories?new=1' },
                    { label: 'Ask ORACLE', icon: Library, to: '/oracle' },
                  ].map((a) => (
                    <Command.Item key={a.label} value={`create ${a.label}`} onSelect={() => go(a.to)} className={itemCls}>
                      <Plus size={16} />
                      <a.icon size={14} className="-ml-1.5 text-subtle" />
                      {a.label}
                    </Command.Item>
                  ))}
                </Command.Group>

                <Command.Group heading="Navigate" className="cmdk-group">
                  {MODULES.map((m) => (
                    <Command.Item key={m.id} value={`go ${m.label} ${m.description}`} onSelect={() => go(m.path)} className={itemCls}>
                      <m.icon size={16} />
                      {m.label}
                      {m.status === 'planned' && <span className="text-[11px] text-subtle">· planned</span>}
                      {m.shortcut && <span className="ml-auto flex gap-1">{m.shortcut.split(' ').map((k, i) => <Kbd key={i}>{k}</Kbd>)}</span>}
                    </Command.Item>
                  ))}
                </Command.Group>

                <Command.Group heading="Actions" className="cmdk-group">
                  <Command.Item value="toggle theme light dark" onSelect={() => { saveSettings({ theme: settings?.theme === 'dark' ? 'light' : 'dark' }); setPalette(false); }} className={itemCls}>
                    <SunMoon size={16} /> Toggle light / dark theme
                  </Command.Item>
                  <Command.Item value="export backup download data" onSelect={async () => { setPalette(false); await exportToFile(); toast.success('Backup downloaded'); }} className={itemCls}>
                    <Download size={16} /> Export backup (JSON)
                  </Command.Item>
                  <Command.Item value="today plan my day" onSelect={() => go('/my-day')} className={itemCls}>
                    <CircleDot size={16} /> Plan today
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

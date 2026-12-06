import { Suspense, useEffect, useMemo, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Ellipsis, PanelLeftClose, PanelLeftOpen, Pin, Plus, Search, X } from 'lucide-react';
import { useSettings, useProgression, useHotkey } from '@/hooks';
import { MODULES, orderedModules, type ModuleDef } from './modules';
import { useUI } from '@/stores/ui';
import { Kbd, Ring, ease } from '@/design/ui';
import { cn } from '@/lib/utils';
import { CommandPalette } from './CommandPalette';
import { QuickAddHost } from './QuickAdd';
import { Celebrations } from './Celebrations';
import { Particles } from './Particles';
import { startReminderLoop } from '@/services/notify';
import { ProgressWatcher } from './ProgressWatcher';

const GROUPS: ModuleDef['group'][] = ['Core', 'Life', 'Growth', 'Insight', 'System'];

function useVisibleModules() {
  const s = useSettings();
  return useMemo(() => {
    const ordered = orderedModules(s?.nav);
    const hidden = new Set(s?.nav.hidden ?? []);
    const pinned = (s?.nav.pinned ?? []).map((id) => ordered.find((m) => m.id === id)).filter(Boolean) as ModuleDef[];
    return { visible: ordered.filter((m) => !hidden.has(m.id) || m.id === 'settings'), pinned };
  }, [s?.nav]);
}

function NavItem({ m, collapsed, onClick }: { m: ModuleDef; collapsed: boolean; onClick?: () => void }) {
  return (
    <NavLink
      to={m.path}
      end={m.path === '/'}
      onClick={onClick}
      title={collapsed ? m.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors',
          isActive ? 'text-fg' : 'text-muted hover:bg-s2 hover:text-fg',
          collapsed && 'justify-center px-0',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span layoutId="nav-active" className="absolute inset-0 rounded-md border border-line bg-s3" transition={{ type: 'spring', stiffness: 500, damping: 40 }}>
              <span className="absolute top-1.5 bottom-1.5 -left-[9px] w-[3px] rounded-r accent-gradient" />
            </motion.span>
          )}
          <m.icon size={16} className={cn('relative shrink-0', isActive ? 'text-accent' : 'text-subtle group-hover:text-muted')} />
          {!collapsed && (
            <>
              <span className="relative truncate">{m.label}</span>
              {m.status === 'planned' && <span className="relative ml-auto h-1.5 w-1.5 rounded-full bg-s4" title="Planned module" />}
            </>
          )}
        </>
      )}
    </NavLink>
  );
}

function Sidebar() {
  const { sidebarCollapsed: collapsed, toggleSidebar, setPalette, openQuickAdd } = useUI();
  const { visible, pinned } = useVisibleModules();
  const s = useSettings();
  const prog = useProgression();
  const reduce = useReducedMotion();
  return (
    <motion.aside
      animate={{ width: collapsed ? 64 : 244 }}
      transition={reduce ? { duration: 0 } : { duration: 0.28, ease }}
      className="relative z-20 hidden h-dvh shrink-0 flex-col border-r border-line bg-s1/80 backdrop-blur-xl md:flex"
    >
      <div className={cn('flex h-14 items-center gap-2.5 px-4', collapsed && 'justify-center px-0')}>
        <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg accent-gradient shadow-[0_0_20px_-4px_var(--accent)]">
          <div className="h-2.5 w-2.5 rounded-full bg-white/95" />
        </div>
        {!collapsed && (
          <div className="leading-none">
            <div className="text-[13.5px] font-bold tracking-[0.14em]">LIFE OS</div>
            <div className="mt-1 text-[10px] text-subtle">v0.1 · local</div>
          </div>
        )}
        {!collapsed && (
          <button onClick={toggleSidebar} className="ml-auto rounded-md p-1 text-subtle hover:bg-s3 hover:text-fg" aria-label="Collapse sidebar">
            <PanelLeftClose size={16} />
          </button>
        )}
      </div>
      {collapsed && (
        <button onClick={toggleSidebar} className="mx-auto mb-2 rounded-md p-1.5 text-subtle hover:bg-s3 hover:text-fg" aria-label="Expand sidebar">
          <PanelLeftOpen size={16} />
        </button>
      )}

      <div className={cn('flex gap-1.5 px-3 pb-3', collapsed && 'flex-col items-center px-2')}>
        <button
          onClick={() => setPalette(true)}
          className={cn('flex h-8 flex-1 items-center gap-2 rounded-md border border-line bg-s2 px-2.5 text-[12.5px] text-subtle transition-colors hover:border-line-strong hover:text-muted', collapsed && 'w-9 flex-none justify-center px-0')}
          aria-label="Search and commands"
        >
          <Search size={14} />
          {!collapsed && (
            <>
              <span>Search…</span>
              <span className="ml-auto flex gap-0.5">
                <Kbd>⌘</Kbd>
                <Kbd>K</Kbd>
              </span>
            </>
          )}
        </button>
        <button onClick={() => openQuickAdd('capture')} className="grid h-8 w-8 shrink-0 place-items-center rounded-md accent-gradient text-white hover:brightness-110" aria-label="Quick capture" title="Quick capture (Q)">
          <Plus size={15} />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4" aria-label="Main">
        {pinned.length > 0 && (
          <div>
            {!collapsed && (
              <div className="eyebrow mb-1.5 flex items-center gap-1 px-2.5">
                <Pin size={10} /> Pinned
              </div>
            )}
            <div className="space-y-0.5">{pinned.map((m) => <NavItem key={'p-' + m.id} m={m} collapsed={collapsed} />)}</div>
          </div>
        )}
        {GROUPS.map((g) => {
          const items = visible.filter((m) => m.group === g);
          if (!items.length) return null;
          return (
            <div key={g}>
              {!collapsed && <div className="eyebrow mb-1.5 px-2.5">{g}</div>}
              <div className="space-y-0.5">{items.map((m) => <NavItem key={m.id} m={m} collapsed={collapsed} />)}</div>
            </div>
          );
        })}
      </nav>

      <NavLink to="/rpg" className={cn('m-3 flex items-center gap-2.5 rounded-lg border border-line bg-s2 p-2.5 transition-colors hover:border-line-strong', collapsed && 'justify-center p-1.5')}>
        <Ring value={prog?.progress ?? 0} size={collapsed ? 34 : 38} stroke={3.5}>
          <span className="num text-[11px] font-bold">{prog?.level ?? 1}</span>
        </Ring>
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold">{s?.name || 'You'}</div>
            <div className="num text-[11px] text-subtle">
              {prog ? `${prog.toNext} XP to level ${prog.level + 1}` : '—'}
            </div>
          </div>
        )}
      </NavLink>
    </motion.aside>
  );
}

const MOBILE_PRIMARY = ['command', 'my-day', 'tasks', 'journal'];
const SHORT_LABEL: Record<string, string> = { command: 'Home', 'my-day': 'Today', tasks: 'Tasks', journal: 'Journal' };

function MobileNav() {
  const { mobileNavOpen, setMobileNav, openQuickAdd } = useUI();
  const { visible } = useVisibleModules();
  const primary = MOBILE_PRIMARY.map((id) => MODULES.find((m) => m.id === id)!);
  const loc = useLocation();
  useEffect(() => {
    setMobileNav(false);
  }, [loc.pathname, setMobileNav]);
  return (
    <>
      <nav className="glass fixed inset-x-0 bottom-0 z-40 border-x-0 border-b-0 safe-bottom md:hidden" aria-label="Mobile">
        <div className="grid h-16 grid-cols-6 items-center px-1">
          {primary.slice(0, 2).map((m) => <MobileTab key={m.id} m={m} />)}
          <div className="grid place-items-center">
            <button onClick={() => openQuickAdd('capture')} className="grid h-11 w-11 place-items-center rounded-2xl accent-gradient text-white shadow-[0_8px_24px_-6px_var(--accent)] active:scale-95" aria-label="Quick add">
              <Plus size={20} />
            </button>
          </div>
          {primary.slice(2).map((m) => <MobileTab key={m.id} m={m} />)}
          <button onClick={() => setMobileNav(true)} className="flex flex-col items-center gap-1 text-[10px] text-subtle" aria-label="All modules">
            <Ellipsis size={20} />
            More
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div className="absolute inset-0 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />
            <motion.div
              className="glass absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-2xl p-4 safe-bottom"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 400, damping: 38 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, i) => i.offset.y > 100 && setMobileNav(false)}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-s4" />
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[15px] font-semibold">All modules</div>
                <button onClick={() => setMobileNav(false)} className="p-1 text-subtle" aria-label="Close">
                  <X size={18} />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {visible.map((m) => (
                  <NavLink key={m.id} to={m.path} end={m.path === '/'} className={({ isActive }) => cn('flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center text-[11.5px]', isActive ? 'border-accent/40 bg-accent/10 text-fg' : 'border-line bg-s2 text-muted')}>
                    <m.icon size={18} />
                    <span className="leading-tight">{m.label}</span>
                  </NavLink>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

function MobileTab({ m }: { m: ModuleDef }) {
  return (
    <NavLink to={m.path} end={m.path === '/'} className={({ isActive }) => cn('flex flex-col items-center gap-1 text-[10px]', isActive ? 'text-fg' : 'text-subtle')}>
      {({ isActive }) => (
        <>
          <m.icon size={20} className={isActive ? 'text-accent' : ''} />
          {SHORT_LABEL[m.id] ?? m.label}
        </>
      )}
    </NavLink>
  );
}

function MobileTopBar() {
  const setPalette = useUI((s) => s.setPalette);
  const loc = useLocation();
  const mod = MODULES.find((m) => (m.path === '/' ? loc.pathname === '/' : loc.pathname.startsWith(m.path)));
  return (
    <header className="glass sticky top-0 z-30 flex h-12 items-center gap-2 border-x-0 border-t-0 px-4 md:hidden" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="grid h-6 w-6 place-items-center rounded-md accent-gradient">
        <div className="h-2 w-2 rounded-full bg-white" />
      </div>
      <div className="text-[14px] font-semibold">{mod?.label ?? 'LIFE OS'}</div>
      <button onClick={() => setPalette(true)} className="ml-auto rounded-md p-1.5 text-muted" aria-label="Search">
        <Search size={18} />
      </button>
    </header>
  );
}

function GlobalHotkeys() {
  const { setPalette, openQuickAdd } = useUI();
  const nav = useNavigate();
  useHotkey('mod+k', () => setPalette(!useUI.getState().paletteOpen));
  useHotkey('q', () => openQuickAdd('capture'));
  useHotkey('n', () => openQuickAdd('task'));
  // "g then x" navigation chords
  const pending = useRef<number | null>(null);
  useEffect(() => {
    const map: Record<string, string> = { h: '/', d: '/my-day', c: '/calendar', t: '/tasks', g: '/goals', j: '/journal', l: '/timeline', s: '/settings', i: '/inbox' };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (pending.current && map[e.key]) {
        nav(map[e.key]);
        window.clearTimeout(pending.current);
        pending.current = null;
        return;
      }
      if (e.key === 'g') pending.current = window.setTimeout(() => (pending.current = null), 900);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);
  return null;
}

export function PageLoader() {
  return (
    <div className="grid h-[60vh] place-items-center">
      <motion.div className="h-8 w-8 rounded-full border-2 border-s4 border-t-accent" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }} />
    </div>
  );
}

export function Shell() {
  const loc = useLocation();
  const s = useSettings();
  const reduce = useReducedMotion() || s?.reduceMotion;
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => startReminderLoop(), []);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [loc.pathname]);
  return (
    <div className="ambient flex h-dvh overflow-hidden">
      {s?.particles && !reduce && <Particles />}
      <Sidebar />
      <main ref={mainRef} className="relative z-10 flex-1 overflow-y-auto pb-24 md:pb-0" id="main">
        <MobileTopBar />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={loc.pathname}
            initial={reduce ? false : { opacity: 0, y: 8, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={reduce ? undefined : { opacity: 0, y: -6, filter: 'blur(2px)', transition: { duration: 0.12 } }}
            transition={{ duration: 0.3, ease }}
            className="mx-auto w-full max-w-[1400px] px-4 py-5 md:px-8 md:py-7"
          >
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>
      <MobileNav />
      <CommandPalette />
      <QuickAddHost />
      <Celebrations />
      <GlobalHotkeys />
      <ProgressWatcher />
    </div>
  );
}

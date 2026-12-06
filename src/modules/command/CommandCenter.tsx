import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { format } from 'date-fns';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { SquareCheck, NotebookPen, CalendarDays, Target, Rocket, Inbox, Wallet, Dumbbell, Flame, Zap, Search, LayoutDashboard, Check, GripVertical, EyeOff, Star, ArrowUpRight, Heart } from 'lucide-react';
import { useNow, useProgression, useSettings, useTodayStats, useToday, saveSettings } from '@/hooks';
import { AnimatedNumber, Button, Card, Kbd, Ring, fadeUp, stagger } from '@/design/ui';
import { useUI, type QuickAddKind } from '@/stores/ui';
import { ageFrom, cn, greeting } from '@/lib/utils';
import { WIDGETS, type WidgetDef } from './widgets';

const QUICK: { label: string; icon: typeof SquareCheck; kind?: QuickAddKind; defaults?: Record<string, unknown>; to?: string }[] = [
  { label: 'Task', icon: SquareCheck, kind: 'task' },
  { label: 'Journal', icon: NotebookPen, kind: 'journal' },
  { label: 'Expense', icon: Wallet, to: '/finance?add=expense' },
  { label: 'Workout', icon: Dumbbell, to: '/fitness?log=1' },
  { label: 'Event', icon: CalendarDays, kind: 'event' },
  { label: 'Memory', icon: Heart, kind: 'timeline', defaults: { category: 'Memory' } },
  { label: 'Goal', icon: Target, kind: 'goal' },
  { label: 'Project', icon: Rocket, to: '/projects?new=1' },
  { label: 'Capture', icon: Inbox, kind: 'capture' },
];

function SortableWidget({ w, editing, onHide }: { w: WidgetDef; editing: boolean; onHide: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: w.id, disabled: !editing });
  return (
    <motion.div
      ref={setNodeRef}
      variants={fadeUp}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(w.span === 2 && 'md:col-span-2', isDragging && 'z-20')}
    >
      <Card
        title={w.title}
        icon={w.icon}
        className={cn('h-full transition-shadow', editing && 'ring-1 ring-accent/30', isDragging && 'shadow-2xl ring-accent/60')}
        action={
          editing ? (
            <div className="flex items-center gap-0.5">
              <button onClick={onHide} className="rounded p-1 text-subtle hover:text-fg" aria-label={`Hide ${w.title}`}><EyeOff size={14} /></button>
              <button {...attributes} {...listeners} className="cursor-grab touch-none rounded p-1 text-subtle hover:text-fg active:cursor-grabbing" aria-label={`Drag ${w.title}`}><GripVertical size={14} /></button>
            </div>
          ) : w.href ? (
            <Link to={w.href} className="rounded p-1 text-subtle opacity-0 transition-opacity group-hover/card:opacity-100 hover:text-fg" aria-label={`Open ${w.title}`}><ArrowUpRight size={14} /></Link>
          ) : undefined
        }
      >
        <div className={cn(editing && 'pointer-events-none opacity-60')}>
          <w.Component />
        </div>
      </Card>
    </motion.div>
  );
}

export default function CommandCenter() {
  const s = useSettings();
  const now = useNow(1000);
  const today = useToday();
  const prog = useProgression();
  const stats = useTodayStats(today);
  const { openQuickAdd, setPalette } = useUI();
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const age = ageFrom(s?.dob, now);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const widgets = useMemo(() => {
    const order = s?.dashboard.order ?? [];
    const hidden = new Set(s?.dashboard.hidden ?? []);
    const idx = (id: string) => (order.includes(id) ? order.indexOf(id) : 100 + WIDGETS.findIndex((w) => w.id === id));
    return WIDGETS.filter((w) => !hidden.has(w.id)).sort((a, b) => idx(a.id) - idx(b.id));
  }, [s?.dashboard]);

  if (!s) return null;
  const topPriority = stats?.plan?.priorities.find((p) => !p.done)?.text ?? stats?.plan?.objective;

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = widgets.map((w) => w.id);
    const next = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    saveSettings({ dashboard: { ...s.dashboard, order: next } });
  };

  return (
    <motion.div initial="hidden" animate="show" variants={stagger(0.04)}>
      {/* ───── Hero ───── */}
      <motion.section variants={fadeUp} className="card relative mb-4 overflow-hidden p-5 md:p-7">
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full opacity-30 blur-3xl accent-gradient" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="eyebrow mb-2">{format(now, 'EEEE, d MMMM yyyy')}</div>
            <h1 className="text-[28px] font-semibold tracking-[-0.025em] md:text-[38px]">
              {greeting(now.getHours())}, <span className="text-gradient">{s.name || 'there'}</span>.
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
              <span className="num text-fg">{format(now, 'HH:mm')}<span className="text-subtle">:{format(now, 'ss')}</span></span>
              {age && <span title={`Next birthday in ${age.daysToBirthday} days`}>Age <span className="num text-fg">{age.precise.toFixed(6)}</span></span>}
              {s.location && <span>{s.location}</span>}
            </div>
            <div className="mt-4 flex items-center gap-2 text-[13.5px]">
              <Star size={14} className="shrink-0 text-accent" />
              {topPriority ? <span>Today's priority: <span className="font-medium text-fg">{topPriority}</span></span> : <Link to="/my-day" className="text-muted hover:text-fg">Set today's priority →</Link>}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 sm:gap-5">
            <Stat label="Level">
              <Ring value={prog?.progress ?? 0} size={62} stroke={4.5}>
                <AnimatedNumber value={prog?.level ?? 1} className="text-[19px] font-bold" />
              </Ring>
              <div className="num mt-1.5 text-[11px] text-subtle">{prog?.total ?? 0} XP</div>
            </Stat>
            <Stat label="Today">
              <Ring value={(stats?.pct ?? 0) / 100} size={62} stroke={4.5}>
                <span className="text-[16px] font-bold"><AnimatedNumber value={stats?.pct ?? 0} />%</span>
              </Ring>
              <div className="num mt-1.5 text-[11px] text-subtle">{stats ? `${stats.done}/${stats.total} done` : '—'}</div>
            </Stat>
            <Stat label="Streak">
              <div className="grid h-[62px] w-[62px] place-items-center rounded-full border border-line bg-s2">
                <div className="flex items-center gap-1">
                  <Flame size={16} className={cn(prog?.streak ? 'text-warning' : 'text-subtle')} />
                  <AnimatedNumber value={prog?.streak ?? 0} className="text-[19px] font-bold" />
                </div>
              </div>
              <div className="num mt-1.5 text-[11px] text-subtle">+{prog?.todayXP ?? 0} XP today</div>
            </Stat>
          </div>
        </div>
      </motion.section>

      {/* ───── Quick actions ───── */}
      <motion.div variants={fadeUp} className="mb-5 flex items-center gap-2 overflow-x-auto pb-1">
        <button onClick={() => setPalette(true)} className="flex h-9 min-w-[180px] items-center gap-2 rounded-lg border border-line bg-s1 px-3 text-[13px] text-subtle hover:border-line-strong md:min-w-[240px]">
          <Search size={14} /> Search everything <span className="ml-auto hidden gap-0.5 md:flex"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
        </button>
        {QUICK.map((q) => (
          <Button key={q.label} variant="secondary" size="md" icon={q.icon} className="shrink-0" onClick={() => (q.to ? nav(q.to) : openQuickAdd(q.kind!, q.defaults))}>
            {q.label}
          </Button>
        ))}
        <div className="flex-1" />
        <Button variant={editing ? 'primary' : 'ghost'} icon={editing ? Check : LayoutDashboard} className="shrink-0" onClick={() => setEditing(!editing)}>
          {editing ? 'Done' : 'Customize'}
        </Button>
      </motion.div>

      {editing && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-[12.5px] text-muted">
          <Zap size={14} className="text-accent" /> Drag widgets by their handle to reorder. Hide any you don't need.
          {s.dashboard.hidden.length > 0 && (
            <button className="ml-auto text-accent" onClick={() => saveSettings({ dashboard: { ...s.dashboard, hidden: [] } })}>Show {s.dashboard.hidden.length} hidden</button>
          )}
        </div>
      )}

      {/* ───── Widgets ───── */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={widgets.map((w) => w.id)} strategy={rectSortingStrategy}>
          <motion.div variants={stagger(0.035)} className={cn('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3', s.dashboard.layout === 'compact' ? 'gap-3' : 'gap-4')}>
            {widgets.map((w) => (
              <div key={w.id} className={cn('group/card', w.span === 2 && 'md:col-span-2')}>
                <SortableWidget w={w} editing={editing} onHide={() => saveSettings({ dashboard: { ...s.dashboard, hidden: [...s.dashboard.hidden, w.id] } })} />
              </div>
            ))}
          </motion.div>
        </SortableContext>
      </DndContext>
    </motion.div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center">
      <div className="eyebrow mb-2">{label}</div>
      {children}
    </div>
  );
}

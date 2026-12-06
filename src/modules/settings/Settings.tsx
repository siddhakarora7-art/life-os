import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Settings as SettingsIcon, User, Palette, PanelLeft, Zap, Lock, Database, Trash, Cloud, Download, Upload, RotateCcw, GripVertical, Eye, EyeOff, Pin, PinOff, Save, HardDrive, LayoutDashboard,
} from 'lucide-react';
import { db, SCHEMA_VERSION } from '@/db/db';
import { DATA_TABLES, XP_ACTIONS, type Settings as S, type TableName } from '@/db/schema';
import { repo } from '@/db/repo';
import { saveSettings, useSettings } from '@/hooks';
import { Badge, Button, Card, Field, Input, PageHeader, Segmented, Select, confirm } from '@/design/ui';
import { MODULES, orderedModules } from '@/app/modules';
import { ACCENTS } from '@/app/Onboarding';
import { createSnapshot, exportToFile, importAll, mediaBytes, requestPersistence, restoreSnapshot } from '@/services/backup';
import { ageFrom, cn, sha256 } from '@/lib/utils';
import { WIDGETS } from '@/modules/command/widgets';
import { formatBytes, purgeOrphanMedia } from '@/services/media';
import { useUI } from '@/stores/ui';

type Tab = 'profile' | 'appearance' | 'navigation' | 'dashboard' | 'xp' | 'privacy' | 'data' | 'trash' | 'sync';
const TABS: { id: Tab; label: string; icon: typeof User }[] = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'navigation', label: 'Navigation', icon: PanelLeft },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'xp', label: 'XP & gamification', icon: Zap },
  { id: 'privacy', label: 'Privacy & lock', icon: Lock },
  { id: 'data', label: 'Data & backups', icon: Database },
  { id: 'trash', label: 'Trash', icon: Trash },
  { id: 'sync', label: 'Sync (roadmap)', icon: Cloud },
];

export default function Settings() {
  const s = useSettings();
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get('tab') as Tab) || 'profile');
  if (!s) return null;
  return (
    <>
      <PageHeader eyebrow="System" title="Settings" icon={SettingsIcon} description="Everything here is stored locally on this device." />
      <div className="flex flex-col gap-5 lg:flex-row">
        <nav className="flex shrink-0 gap-1 overflow-x-auto lg:w-52 lg:flex-col" aria-label="Settings sections">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={cn('flex h-9 shrink-0 items-center gap-2.5 rounded-md px-3 text-[13px] font-medium', tab === t.id ? 'bg-s3 text-fg' : 'text-muted hover:bg-s2 hover:text-fg')}>
              <t.icon size={15} className={tab === t.id ? 'text-accent' : ''} />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 space-y-4">
          {tab === 'profile' && <Profile s={s} />}
          {tab === 'appearance' && <Appearance s={s} />}
          {tab === 'navigation' && <Navigation s={s} />}
          {tab === 'dashboard' && <DashboardSettings s={s} />}
          {tab === 'xp' && <XPSettings s={s} />}
          {tab === 'privacy' && <Privacy s={s} />}
          {tab === 'data' && <DataSettings s={s} />}
          {tab === 'trash' && <TrashBin />}
          {tab === 'sync' && <SyncInfo />}
        </div>
      </div>
    </>
  );
}

function Profile({ s }: { s: S }) {
  const [v, setV] = useState({ name: s.name, dob: s.dob ?? '', location: s.location, timezone: s.timezone, currency: s.currency, headline: s.headline, relationshipStatus: s.relationshipStatus, weekStartsOn: s.weekStartsOn });
  const age = ageFrom(v.dob);
  const fileRef = useRef<HTMLInputElement>(null);
  const onPhoto = (f?: File) => {
    if (!f) return;
    if (f.size > 2_000_000) return toast.error('Choose an image under 2 MB');
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      const size = 256;
      c.width = c.height = size;
      const ctx = c.getContext('2d')!;
      const m = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size);
      saveSettings({ photo: c.toDataURL('image/jpeg', 0.85) }).then(() => toast.success('Photo updated'));
    };
    img.src = URL.createObjectURL(f);
  };
  return (
    <Card title="Profile" icon={User}>
      <div className="mb-5 flex items-center gap-4">
        <button onClick={() => fileRef.current?.click()} className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-s3 text-xl font-semibold" aria-label="Change profile photo">
          {s.photo ? <img src={s.photo} alt="" className="h-full w-full object-cover" /> : (s.name[0] ?? '?')}
        </button>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => fileRef.current?.click()}>Upload photo</Button>
          {s.photo && <Button size="sm" variant="ghost" onClick={() => saveSettings({ photo: null })}>Remove</Button>}
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
      </div>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <Field label="Name"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Date of birth" hint={age ? `Age ${age.years}` : undefined}><Input type="date" value={v.dob} onChange={(e) => setV({ ...v, dob: e.target.value })} /></Field>
        <Field label="Location"><Input value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} /></Field>
        <Field label="Time zone"><Input value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })} /></Field>
        <Field label="Currency" hint="ISO code, e.g. INR, USD, EUR"><Input value={v.currency} maxLength={3} onChange={(e) => setV({ ...v, currency: e.target.value.toUpperCase() })} /></Field>
        <Field label="Week starts on">
          <Select value={v.weekStartsOn} onChange={(e) => setV({ ...v, weekStartsOn: +e.target.value as 0 | 1 })}>
            <option value={1}>Monday</option>
            <option value={0}>Sunday</option>
          </Select>
        </Field>
        <Field label="Headline"><Input value={v.headline} onChange={(e) => setV({ ...v, headline: e.target.value })} placeholder="e.g. Founder · CS student" /></Field>
        <Field label="Relationship status"><Input value={v.relationshipStatus} onChange={(e) => setV({ ...v, relationshipStatus: e.target.value })} /></Field>
      </div>
      <div className="mt-5 flex justify-end">
        <Button variant="primary" icon={Save} onClick={async () => {
          if (!v.name.trim()) return toast.error('Name is required');
          if (!/^[A-Z]{3}$/.test(v.currency)) return toast.error('Currency must be a 3-letter code');
          await saveSettings({ ...v, dob: v.dob || null });
          toast.success('Profile saved');
        }}>Save profile</Button>
      </div>
    </Card>
  );
}

function Appearance({ s }: { s: S }) {
  return (
    <Card title="Appearance" icon={Palette}>
      <div className="mb-2 text-[12px] font-medium text-muted">Accent colour</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ACCENTS.map((a) => (
          <button key={a.name} onClick={() => saveSettings({ accent: a.a, accent2: a.b })} className={cn('flex items-center gap-2 rounded-lg border p-2.5 text-[13px]', s.accent === a.a ? 'border-fg/40 bg-s3' : 'border-line hover:border-line-strong')}>
            <span className="h-5 w-5 rounded-full" style={{ background: `linear-gradient(135deg, ${a.a}, ${a.b})` }} /> {a.name}
          </button>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Theme">
          <Segmented layoutId="theme-seg" value={s.theme} onChange={(theme) => saveSettings({ theme })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
        </Field>
        <Field label="Motion">
          <Segmented layoutId="motion-seg" value={s.reduceMotion ? 'reduced' : 'full'} onChange={(m) => saveSettings({ reduceMotion: m === 'reduced' })} options={[{ value: 'full', label: 'Full' }, { value: 'reduced', label: 'Reduced' }]} />
        </Field>
        <Field label="Background particles">
          <Segmented layoutId="part-seg" value={s.particles ? 'on' : 'off'} onChange={(p) => saveSettings({ particles: p === 'on' })} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
        </Field>
        <Field label="Day view starts at">
          <Select value={s.dayStartHour} onChange={(e) => saveSettings({ dayStartHour: +e.target.value })}>
            {Array.from({ length: 12 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
          </Select>
        </Field>
        <Field label="Day view ends at">
          <Select value={s.dayEndHour} onChange={(e) => saveSettings({ dayEndHour: +e.target.value })}>
            {Array.from({ length: 12 }, (_, h) => h + 13).map((h) => <option key={h} value={h}>{h === 24 ? 'Midnight' : `${h}:00`}</option>)}
          </Select>
        </Field>
      </div>
    </Card>
  );
}

function SortRow({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('flex items-center gap-2 rounded-lg border border-line bg-s2 px-2 py-1.5', isDragging && 'z-10 border-accent/40 shadow-xl')}>
      <button {...attributes} {...listeners} className="cursor-grab touch-none p-1 text-subtle active:cursor-grabbing" aria-label="Drag to reorder">
        <GripVertical size={15} />
      </button>
      {children}
    </div>
  );
}

function Navigation({ s }: { s: S }) {
  const ordered = orderedModules(s.nav);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = ordered.map((m) => m.id);
    const next = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    saveSettings({ nav: { ...s.nav, order: next } });
  };
  const toggle = (key: 'hidden' | 'pinned', id: string) => {
    const list = s.nav[key];
    saveSettings({ nav: { ...s.nav, [key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] } });
  };
  return (
    <Card title="Sidebar" icon={PanelLeft} action={<Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => saveSettings({ nav: { order: [], hidden: [], pinned: [] } })}>Reset</Button>}>
      <p className="mb-3 text-[12.5px] text-subtle">Drag to reorder within groups. Pin favourites to the top. Hidden modules stay reachable from ⌘K.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
        <SortableContext items={ordered.map((m) => m.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-1.5">
            {ordered.map((m) => {
              const hidden = s.nav.hidden.includes(m.id);
              const pinned = s.nav.pinned.includes(m.id);
              return (
                <SortRow key={m.id} id={m.id}>
                  <m.icon size={15} className={hidden ? 'text-subtle' : 'text-accent'} />
                  <span className={cn('flex-1 text-[13px]', hidden && 'text-subtle line-through')}>{m.label}</span>
                  <Badge>{m.group}</Badge>
                  <Button size="icon-sm" variant="ghost" icon={pinned ? PinOff : Pin} onClick={() => toggle('pinned', m.id)} aria-label={pinned ? 'Unpin' : 'Pin'} className={pinned ? 'text-accent' : ''} />
                  {m.id !== 'settings' && <Button size="icon-sm" variant="ghost" icon={hidden ? EyeOff : Eye} onClick={() => toggle('hidden', m.id)} aria-label={hidden ? 'Show' : 'Hide'} />}
                </SortRow>
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
    </Card>
  );
}

function DashboardSettings({ s }: { s: S }) {
  const hidden = new Set(s.dashboard.hidden);
  return (
    <Card title="Command Center widgets" icon={LayoutDashboard} action={<Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => saveSettings({ dashboard: { order: [], hidden: [], layout: 'comfortable' } })}>Reset</Button>}>
      <p className="mb-3 text-[12.5px] text-subtle">Toggle widgets here. Reorder them by dragging on the Command Center itself (Customize).</p>
      <div className="mb-4">
        <Field label="Density">
          <Segmented layoutId="dens" value={s.dashboard.layout} onChange={(layout) => saveSettings({ dashboard: { ...s.dashboard, layout } })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {WIDGETS.map((w) => (
          <label key={w.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-s2 px-3 py-2 text-[13px]">
            <input type="checkbox" className="accent-[var(--accent)]" checked={!hidden.has(w.id)} onChange={() => saveSettings({ dashboard: { ...s.dashboard, hidden: hidden.has(w.id) ? s.dashboard.hidden.filter((x) => x !== w.id) : [...s.dashboard.hidden, w.id] } })} />
            <w.icon size={14} className="text-subtle" /> {w.title}
          </label>
        ))}
      </div>
    </Card>
  );
}

function XPSettings({ s }: { s: S }) {
  const [vals, setVals] = useState<Record<string, number>>(() => Object.fromEntries(Object.entries(XP_ACTIONS).filter(([k]) => k !== 'quest').map(([k, v]) => [k, s.xpValues[k] ?? v.default])));
  const [qx, setQx] = useState(s.questXP ?? { daily: 25, weekly: 100 });
  return (
    <Card title="XP values" icon={Zap} action={<Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => { setVals(Object.fromEntries(Object.entries(XP_ACTIONS).filter(([k]) => k !== 'quest').map(([k, v]) => [k, v.default]))); setQx({ daily: 25, weekly: 100 }); }}>Defaults</Button>}>
      <p className="mb-4 text-[12.5px] text-subtle">XP rewards consistency, not guilt. New values apply to future actions. Past XP isn't recalculated.</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {Object.entries(XP_ACTIONS).filter(([k]) => k !== 'quest').map(([k, a]) => (
          <div key={k} className="flex items-center gap-3 rounded-lg border border-line bg-s2 px-3 py-2">
            <span className="flex-1 text-[13px]">{a.label}</span>
            <Input type="number" min={0} max={1000} className="w-20 text-right" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: Math.max(0, Math.min(1000, +e.target.value || 0)) })} />
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-center gap-3 rounded-lg border border-line bg-s2 px-3 py-2"><span className="flex-1 text-[13px]">Daily quest bonus</span><Input type="number" min={0} max={1000} className="w-20 text-right" value={qx.daily} onChange={(e) => setQx({ ...qx, daily: Math.max(0, Math.min(1000, +e.target.value || 0)) })} /></div>
        <div className="flex items-center gap-3 rounded-lg border border-line bg-s2 px-3 py-2"><span className="flex-1 text-[13px]">Weekly quest bonus</span><Input type="number" min={0} max={5000} className="w-20 text-right" value={qx.weekly} onChange={(e) => setQx({ ...qx, weekly: Math.max(0, Math.min(5000, +e.target.value || 0)) })} /></div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" icon={Save} onClick={async () => { await saveSettings({ xpValues: vals, questXP: qx }); toast.success('XP values saved'); }}>Save</Button>
      </div>
    </Card>
  );
}

function Privacy({ s }: { s: S }) {
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const setJournalUnlocked = useUI((u) => u.setJournalUnlocked);
  return (
    <Card title="Journal lock" icon={Lock}>
      <p className="mb-4 text-[12.5px] leading-relaxed text-subtle">
        A PIN hides your journal behind a lock screen and leaves journal text out of search until unlocked. Only a SHA-256 hash of the PIN is stored. <span className="text-muted">This is a privacy screen, not encryption.</span> Anyone with access to this browser profile's storage could still read the data. At-rest encryption is planned together with sync.
      </p>
      {s.journalPinHash ? (
        <div className="flex items-center gap-3">
          <Badge color="var(--success)">PIN enabled</Badge>
          <Button size="sm" variant="danger" onClick={async () => {
            if (await confirm({ title: 'Remove journal PIN?', message: 'Your journal will open without a PIN.', danger: true, confirmLabel: 'Remove PIN' })) {
              await saveSettings({ journalPinHash: null });
              toast.success('PIN removed');
            }
          }}>Remove PIN</Button>
          <Button size="sm" variant="ghost" onClick={() => { setJournalUnlocked(false); toast('Journal locked'); }}>Lock now</Button>
        </div>
      ) : (
        <div className="grid max-w-sm grid-cols-2 gap-3">
          <Field label="New PIN (4–8 digits)"><Input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
          <Field label="Confirm PIN"><Input type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 8))} /></Field>
          <Button variant="primary" className="col-span-2" onClick={async () => {
            if (pin.length < 4) return toast.error('PIN must be at least 4 digits');
            if (pin !== pin2) return toast.error("PINs don't match");
            await saveSettings({ journalPinHash: await sha256('lifeos:' + pin) });
            setPin(''); setPin2('');
            toast.success('Journal PIN set');
          }}>Set PIN</Button>
        </div>
      )}
    </Card>
  );
}

function DataSettings({ s }: { s: S }) {
  const snapshots = useLiveQuery(() => db.snapshots.orderBy('createdAt').reverse().toArray(), []);
  const counts = useLiveQuery(async () => Promise.all(DATA_TABLES.map(async (t) => [t, await (db as unknown as Record<string, import('dexie').Table>)[t].count()] as const)), []);
  const [storage, setStorage] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [withMedia, setWithMedia] = useState(true);
  const mediaSize = useLiveQuery(() => mediaBytes(), []);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    (async () => {
      const est = await navigator.storage?.estimate?.();
      const persisted = await navigator.storage?.persisted?.();
      setStorage({ usage: est?.usage, quota: est?.quota, persisted });
    })();
  }, [snapshots?.length]);
  const mb = (n?: number) => (n == null ? '—' : `${(n / 1024 / 1024).toFixed(1)} MB`);

  const onImport = async (file?: File) => {
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      const ok = await confirm({
        title: mode === 'replace' ? 'Replace all data with this backup?' : 'Merge this backup?',
        message: mode === 'replace' ? 'Everything currently stored will be replaced. A snapshot of the current state is taken first, so you can roll back.' : 'New records are added. Existing ones are updated only if the backup copy is newer. Nothing is duplicated.',
        danger: mode === 'replace',
        confirmLabel: mode === 'replace' ? 'Replace' : 'Merge',
      });
      if (!ok) return;
      await createSnapshot('Before import');
      const r = await importAll(json, mode);
      toast.success(`Import done: ${r.inserted} added, ${r.updated} updated, ${r.skipped} unchanged${r.invalid.length ? `, ${r.invalid.length} invalid skipped` : ''}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <>
      <Card title="Storage" icon={HardDrive}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Used" value={mb(storage.usage)} />
          <Stat label="Available" value={mb(storage.quota)} />
          <Stat label="Persistent" value={storage.persisted ? 'Yes' : 'Not granted'} tone={storage.persisted ? 'good' : 'warn'} />
          <Stat label="Schema" value={`v${SCHEMA_VERSION}`} />
        </div>
        {!storage.persisted && (
          <div className="mt-3 flex items-center gap-3 text-[12.5px] text-muted">
            The browser may clear unpersisted storage when the disk is low.
            <Button size="sm" onClick={async () => { const r = await requestPersistence(); setStorage((x) => ({ ...x, persisted: r.persisted })); toast[r.persisted ? 'success' : 'message'](r.persisted ? 'Storage is now persistent' : 'The browser declined. Installing LIFE OS as an app usually grants it.'); }}>Request persistence</Button>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {counts?.filter(([, n]) => n > 0).map(([t, n]) => <Badge key={t}>{t}: {n}</Badge>)}
        </div>
        <div className="mt-3 flex items-center gap-3 text-[12.5px] text-muted">Photos & files: {formatBytes(mediaSize ?? 0)}
          <Button size="sm" variant="ghost" onClick={async () => { const n = await purgeOrphanMedia(); toast.success(n ? `Freed ${formatBytes(n)} of unused files` : 'No unused files'); }}>Clean up unused files</Button>
        </div>
      </Card>

      <Card title="Backup & restore" icon={Download}>
        <p className="mb-4 text-[12.5px] text-subtle">
          Last file backup: <span className="text-muted">{s.lastBackupAt ? format(s.lastBackupAt, 'PPpp') : 'never'}</span>. Back up regularly and keep copies somewhere safe (iCloud Drive, Google Drive, a USB stick).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={Download} onClick={async () => { const t = toast.loading('Preparing backup…'); try { await exportToFile(withMedia); toast.success('Backup downloaded'); } finally { toast.dismiss(t); } }}>Export JSON backup</Button>
          <label className="flex items-center gap-1.5 text-[12.5px] text-muted"><input type="checkbox" checked={withMedia} onChange={(e) => setWithMedia(e.target.checked)} className="accent-[var(--accent)]" /> Include photos & files ({formatBytes(mediaSize ?? 0)})</label>
          <Button icon={Upload} onClick={() => fileRef.current?.click()}>Import backup…</Button>
          <Segmented layoutId="imp" value={mode} onChange={setMode} options={[{ value: 'merge', label: 'Merge' }, { value: 'replace', label: 'Replace' }]} />
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
        </div>
      </Card>

      <Card title="Restore points" icon={RotateCcw} action={<Button size="sm" onClick={async () => { await createSnapshot(); toast.success('Snapshot saved'); }}>Create snapshot</Button>}>
        <p className="mb-3 text-[12.5px] text-subtle">One snapshot is taken automatically each day, and before every import or restore. The last 10 are kept in this browser. They don't replace file backups.</p>
        <div className="divide-y divide-line">
          {snapshots?.length ? snapshots.map((sn) => (
            <div key={sn.id} className="flex items-center gap-3 py-2 text-[13px]">
              <div className="flex-1">
                <div>{sn.label}</div>
                <div className="text-[11.5px] text-subtle">{format(sn.createdAt, 'PPp')} · {(sn.size / 1024).toFixed(0)} KB</div>
              </div>
              <Button size="sm" variant="outline" onClick={async () => {
                if (await confirm({ title: 'Restore this snapshot?', message: 'Current data is replaced by this snapshot. A snapshot of the current state is taken first.', confirmLabel: 'Restore', danger: true })) {
                  const r = await restoreSnapshot(sn.id);
                  toast.success(`Restored (${r.inserted} records)`);
                }
              }}>Restore</Button>
            </div>
          )) : <div className="py-3 text-[13px] text-subtle">No snapshots yet.</div>}
        </div>
      </Card>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'warn' }) {
  return (
    <div className="rounded-lg border border-line bg-s2 p-3">
      <div className="eyebrow">{label}</div>
      <div className={cn('num mt-1 text-[15px] font-semibold', tone === 'good' && 'text-success', tone === 'warn' && 'text-warning')}>{value}</div>
    </div>
  );
}

const TRASH_TABLES: { t: TableName; label: string; title: (r: Record<string, unknown>) => string }[] = [
  { t: 'tasks', label: 'Task', title: (r) => String(r.title) },
  { t: 'events', label: 'Event', title: (r) => String(r.title) },
  { t: 'goals', label: 'Goal', title: (r) => String(r.title) },
  { t: 'journal', label: 'Journal', title: (r) => String(r.title || `Entry ${r.date}`) },
  { t: 'timeline', label: 'Timeline', title: (r) => String(r.title) },
  { t: 'habits', label: 'Habit', title: (r) => String(r.name) },
  { t: 'projects', label: 'Project', title: (r) => String(r.name) },
  { t: 'programs', label: 'Program', title: (r) => String(r.institution) },
  { t: 'captures', label: 'Capture', title: (r) => String(r.text).slice(0, 80) },
  { t: 'courses', label: 'Module', title: (r) => String(r.name) },
  { t: 'assignments', label: 'Assessment', title: (r) => String(r.title) },
  { t: 'studySessions', label: 'Study session', title: (r) => `${r.minutes} min · ${r.date}` },
  { t: 'projectEntries', label: 'Project note', title: (r) => String(r.title) },
  { t: 'skills', label: 'Skill', title: (r) => String(r.name) },
  { t: 'practice', label: 'Practice', title: (r) => `${r.minutes} min · ${r.date}` },
  { t: 'learning', label: 'Course', title: (r) => String(r.title) },
  { t: 'portfolio', label: 'Portfolio', title: (r) => String(r.title) },
  { t: 'exercises', label: 'Exercise', title: (r) => String(r.name) },
  { t: 'routines', label: 'Routine', title: (r) => String(r.name) },
  { t: 'workouts', label: 'Workout', title: (r) => `${r.name} · ${r.date}` },
  { t: 'bodyMetrics', label: 'Measurement', title: (r) => String(r.date) },
  { t: 'meals', label: 'Meal', title: (r) => String(r.name) },
  { t: 'people', label: 'Person', title: (r) => String(r.name) },
  { t: 'interactions', label: 'Shared moment', title: (r) => String(r.title) },
  { t: 'transactions', label: 'Transaction', title: (r) => `${r.description || r.category} · ${r.amount}` },
  { t: 'subscriptions', label: 'Subscription', title: (r) => String(r.name) },
  { t: 'funds', label: 'Savings goal', title: (r) => String(r.name) },
  { t: 'accounts', label: 'Account', title: (r) => String(r.name) },
  { t: 'notes', label: 'Knowledge page', title: (r) => String(r.title) },
  { t: 'memories', label: 'Memory', title: (r) => String(r.title) },
  { t: 'quests', label: 'Mission', title: (r) => String(r.title) },
  { t: 'aiChats', label: 'ORACLE chat', title: (r) => String(r.title) },
];

function TrashBin() {
  const items = useLiveQuery(async () => {
    const out: { t: TableName; label: string; id: string; title: string; deletedAt: number }[] = [];
    for (const d of TRASH_TABLES) {
      const rows = await (db as unknown as Record<string, import('dexie').Table<Record<string, unknown>>>)[d.t].toArray();
      for (const r of rows) if (r.deletedAt) out.push({ t: d.t, label: d.label, id: String(r.id), title: d.title(r), deletedAt: Number(r.deletedAt) });
    }
    return out.sort((a, b) => b.deletedAt - a.deletedAt);
  }, []);
  return (
    <Card title="Trash" icon={Trash} action={items?.length ? (
      <Button size="sm" variant="danger" onClick={async () => {
        if (await confirm({ title: `Permanently delete ${items.length} items?`, message: 'This cannot be undone.', danger: true, confirmLabel: 'Delete forever' })) {
          for (const i of items) await repo(i.t).purge(i.id);
          const freed = await purgeOrphanMedia();
          toast.success(`Trash emptied${freed ? ` · ${formatBytes(freed)} of files freed` : ''}`);
        }
      }}>Empty trash</Button>
    ) : undefined}>
      {!items?.length ? <div className="py-6 text-center text-[13px] text-subtle">Trash is empty.</div> : (
        <div className="divide-y divide-line">
          {items.map((i) => (
            <div key={i.t + i.id} className="flex items-center gap-3 py-2 text-[13px]">
              <Badge>{i.label}</Badge>
              <span className="min-w-0 flex-1 truncate">{i.title}</span>
              <span className="hidden text-[11.5px] text-subtle sm:block">{format(i.deletedAt, 'PP')}</span>
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={async () => { await repo(i.t).restore(i.id); toast.success('Restored'); }}>Restore</Button>
              <Button size="sm" variant="ghost" className="text-danger" onClick={async () => {
                if (await confirm({ title: 'Delete forever?', message: `"${i.title}" will be permanently deleted.`, danger: true, confirmLabel: 'Delete forever' })) await repo(i.t).purge(i.id);
              }}>Delete</Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function SyncInfo() {
  return (
    <Card title="Multi-device sync" icon={Cloud}>
      <div className="space-y-3 text-[13px] leading-relaxed text-muted">
        <p><Badge color="var(--warning)">Not enabled</Badge> LIFE OS is local-only today. Data lives in this browser's IndexedDB and does <span className="text-fg">not</span> sync between devices by itself. To move data now, export a backup on one device and import it on another.</p>
        <p>The data model is already sync-ready. Every record has a UUID, an <code className="rounded bg-s3 px-1">updatedAt</code> timestamp, and a soft-delete tombstone.</p>
        <p className="text-fg">Planned (Phase 6):</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Optional Supabase backend (Postgres + Auth + row-level security), off by default.</li>
          <li>An offline outbox queue that syncs in the background, with last-writer-wins per record and conflict copies for journal entries.</li>
          <li>Optional end-to-end encryption for journal, relationships and finance before upload.</li>
          <li>Device list and revocation.</li>
        </ul>
        <p className="text-subtle">The full design is in docs/ARCHITECTURE.md §5.</p>
        <p className="text-subtle">Modules: {MODULES.length} registered.</p>
      </div>
    </Card>
  );
}

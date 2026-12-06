import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { Trash, Star } from 'lucide-react';
import type { Table } from 'dexie';
import { db } from '@/db/db';
import { repo, ValidationError, alive } from '@/db/repo';
import type { TableName } from '@/db/schema';
import { Button, Field, Input, Modal, Select, TagInput, Textarea, confirm, EmptyState } from './ui';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

/**
 * Generic record engine: declare fields once, get a validated form + list.
 * Validation is always the table's Zod schema (via repo), so forms can't write bad data.
 */
type Opt = string | { value: string; label: string };
export interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'date' | 'time' | 'select' | 'tags' | 'bool' | 'rating' | 'color' | 'ref' | 'url' | 'image';
  options?: readonly Opt[];
  ref?: { table: TableName; label: (r: AnyRow) => string; filter?: (r: AnyRow) => boolean; none?: string };
  span?: 1 | 2 | 3;
  placeholder?: string;
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
  show?: (v: Record<string, unknown>) => boolean;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRow = Record<string, any> & { id: string; deletedAt?: number | null };

const optVal = (o: Opt) => (typeof o === 'string' ? o : o.value);
const optLabel = (o: Opt) => (typeof o === 'string' ? o.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : o.label);

function toForm(f: FieldDef, v: unknown) {
  // A required select renders its first option, so its state must match (otherwise the UI shows a value that isn't saved)
  if (f.type === 'select' && f.required && (v == null || v === '') && f.options?.length) return optVal(f.options[0]);
  if (f.type === 'number') return v == null ? '' : String(v);
  if (f.type === 'tags') return (v as string[]) ?? [];
  if (f.type === 'bool') return !!v;
  if (f.type === 'rating') return v ?? null;
  return (v as string) ?? '';
}
function fromForm(f: FieldDef, v: unknown) {
  if (f.type === 'number') return v === '' || v == null ? null : Number(v);
  if (['date', 'time', 'ref', 'image'].includes(f.type)) return v === '' ? null : v;
  return v;
}

function RefSelect({ f, value, onChange }: { f: FieldDef; value: string; onChange: (v: string) => void }) {
  const rows = useLiveQuery(async () => alive(await (db as unknown as Record<string, Table<AnyRow>>)[f.ref!.table].toArray()).filter(f.ref!.filter ?? (() => true)), [f.ref!.table]);
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{f.ref!.none ?? 'None'}</option>
      {rows?.map((r) => <option key={r.id} value={r.id}>{f.ref!.label(r)}</option>)}
    </Select>
  );
}

export function Rating({ value, onChange, max = 5, size = 18 }: { value: number | null | undefined; onChange?: (v: number | null) => void; max?: number; size?: number }) {
  return (
    <div className="flex gap-0.5" role="radiogroup">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} of ${max}`} disabled={!onChange} onClick={() => onChange?.(value === n ? null : n)} className={cn('transition-transform', onChange && 'hover:scale-110')}>
          <Star size={size} className={n <= (value ?? 0) ? 'fill-warning text-warning' : 'text-s4'} />
        </button>
      ))}
    </div>
  );
}

/** Downscale an image file on-device to a JPEG data URL (keeps IndexedDB small). */
export function imageToDataUrl(file: File, max = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 15_000_000) return reject(new Error('Image too large (max 15 MB)'));
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = URL.createObjectURL(file);
  });
}

export function FieldInput({ f, value, onChange }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  switch (f.type) {
    case 'image':
      return (
        <div className="flex items-center gap-3">
          {value ? <img src={value as string} alt="" className="h-16 w-16 rounded-lg object-cover" /> : <div className="grid h-16 w-16 place-items-center rounded-lg border border-dashed border-line-strong text-[11px] text-subtle">None</div>}
          <label className="cursor-pointer rounded-md border border-line px-2.5 py-1.5 text-[12.5px] text-muted hover:border-line-strong">
            Choose image
            <input type="file" accept="image/*" hidden onChange={async (e) => { const file = e.target.files?.[0]; if (file) { try { onChange(await imageToDataUrl(file)); } catch (err) { toast.error((err as Error).message); } } }} />
          </label>
          {!!value && <button type="button" className="text-[12px] text-subtle hover:text-danger" onClick={() => onChange('')}>Remove</button>}
        </div>
      );
    case 'textarea':
      return <Textarea rows={3} value={value as string} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
    case 'select':
      return (
        <Select value={value as string} onChange={(e) => onChange(e.target.value)}>
          {!f.required && <option value="">—</option>}
          {f.options?.map((o) => <option key={optVal(o)} value={optVal(o)}>{optLabel(o)}</option>)}
        </Select>
      );
    case 'ref':
      return <RefSelect f={f} value={value as string} onChange={onChange} />;
    case 'tags':
      return <TagInput value={value as string[]} onChange={onChange} placeholder={f.placeholder} />;
    case 'bool':
      return (
        <label className="flex h-9 items-center gap-2 text-[13.5px]">
          <input type="checkbox" checked={value as boolean} onChange={(e) => onChange(e.target.checked)} className="accent-[var(--accent)]" /> {f.placeholder ?? 'Yes'}
        </label>
      );
    case 'rating':
      return <div className="flex h-9 items-center"><Rating value={value as number | null} onChange={onChange} max={f.max ?? 5} /></div>;
    case 'color':
      return (
        <div className="flex h-9 items-center gap-2">
          {['#8b7cff', '#4f8cff', '#22d3ee', '#3ccf91', '#f5b44a', '#ff7a59', '#fb7185'].map((c) => (
            <button key={c} type="button" onClick={() => onChange(c)} aria-label={`Colour ${c}`} className={cn('h-6 w-6 rounded-full', value === c && 'ring-2 ring-fg/70 ring-offset-2 ring-offset-[var(--surface-1)]')} style={{ background: c }} />
          ))}
        </div>
      );
    default:
      return (
        <Input
          type={f.type === 'url' ? 'url' : f.type}
          inputMode={f.type === 'number' ? 'decimal' : undefined}
          min={f.min}
          max={f.max}
          step={f.step ?? (f.type === 'number' ? 'any' : undefined)}
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
          placeholder={f.placeholder}
        />
      );
  }
}

export function EntityForm({ table, fields, record, defaults, onDone, submitLabel, afterSave, noun = 'record', children }: {
  table: TableName;
  fields: FieldDef[];
  record?: AnyRow | null;
  defaults?: Record<string, unknown>;
  onDone: () => void;
  submitLabel?: string;
  afterSave?: (row: AnyRow, isNew: boolean) => Promise<void> | void;
  noun?: string;
  children?: ReactNode;
}) {
  const [v, setV] = useState<Record<string, unknown>>(() => Object.fromEntries(fields.map((f) => [f.key, toForm(f, record?.[f.key] ?? defaults?.[f.key])])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const r = repo(table);
  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      const missing = fields.filter((f) => f.required && (v[f.key] === '' || v[f.key] == null));
      if (missing.length) throw new ValidationError(missing.map((f) => ({ path: f.key, message: `${f.label} is required` })));
      const data = { ...(defaults ?? {}), ...Object.fromEntries(fields.map((f) => [f.key, fromForm(f, v[f.key])])) };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const row = (record ? await r.update(record.id, data as any) : await r.create(data as any)) as AnyRow;
      await afterSave?.(row, !record);
      toast.success(record ? 'Saved' : `${noun[0].toUpperCase() + noun.slice(1)} added`);
      onDone();
    } catch (e) {
      if (e instanceof ValidationError) {
        const errs: Record<string, string> = {};
        for (const i of e.issues) errs[i.path.split('.')[0] || '_'] = i.message;
        setErrors(errs);
        if (errs._ || !Object.keys(errs).some((k) => fields.find((f) => f.key === k))) toast.error(e.message);
      } else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } }} className="flex flex-col gap-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {fields.filter((f) => !f.show || f.show(v)).map((f, i) => (
          <Field key={f.key} label={f.label + (f.required ? ' *' : '')} error={errors[f.key]} hint={f.hint} className={cn(f.span === 3 || ['textarea', 'tags'].includes(f.type) ? 'sm:col-span-3' : f.span === 2 ? 'sm:col-span-2' : '')}>
            <div className="contents">{i === 0 && f.type === 'text' ? <Input autoFocus value={v[f.key] as string} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} placeholder={f.placeholder} /> : <FieldInput f={f} value={v[f.key]} onChange={(val) => setV({ ...v, [f.key]: val })} />}</div>
          </Field>
        ))}
      </div>
      {children}
      <div className="-mx-5 -mb-4 mt-2 flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        {record && (
          <Button type="button" variant="ghost" size="sm" icon={Trash} className="mr-auto text-danger hover:text-danger" onClick={async () => {
            if (await confirm({ title: `Move this ${noun} to Trash?`, message: 'You can restore it from Settings → Trash.', danger: true, confirmLabel: 'Move to Trash' })) {
              await r.remove(record.id);
              toast(`${noun[0].toUpperCase() + noun.slice(1)} moved to Trash`);
              onDone();
            }
          }}>Delete</Button>
        )}
        <span className="hidden text-[11.5px] text-subtle sm:block">⌘↵ to save</span>
        <Button type="submit" variant="primary" disabled={busy}>{submitLabel ?? (record ? 'Save' : `Add ${noun}`)}</Button>
      </div>
    </form>
  );
}

/** Modal state helper: null = closed, 'new' = create, row = edit */
export type EditState<T = AnyRow> = T | 'new' | null;
export function EntityModal({ state, onClose, title, size = 'lg', ...form }: Omit<Parameters<typeof EntityForm>[0], 'record' | 'onDone'> & { state: EditState; onClose: () => void; title: string; size?: 'md' | 'lg' }) {
  const record = state && state !== 'new' ? state : null;
  return (
    <Modal open={!!state} onClose={onClose} title={(record ? 'Edit ' : 'New ') + title} size={size}>
      {state && <EntityForm key={record?.id ?? 'new'} record={record} onDone={onClose} {...form} />}
    </Modal>
  );
}

export interface Column<T> {
  label: string;
  render: (r: T) => ReactNode;
  className?: string;
  hideMobile?: boolean;
}
export function DataTable<T extends { id: string }>({ rows, columns, onOpen, empty, icon }: { rows: T[] | undefined; columns: Column<T>[]; onOpen?: (r: T) => void; empty: string; icon: LucideIcon }) {
  if (!rows) return null;
  if (!rows.length) return <EmptyState icon={icon} title={empty} />;
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[520px] text-[13px]">
        <thead>
          <tr className="text-left text-[11px] tracking-wider text-subtle uppercase">
            {columns.map((c) => <th key={c.label} className={cn('px-4 pb-2 font-semibold', c.hideMobile && 'hidden md:table-cell', c.className)}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => onOpen?.(r)} className={cn('border-t border-line', onOpen && 'cursor-pointer hover:bg-s2')}>
              {columns.map((c) => <td key={c.label} className={cn('px-4 py-2.5', c.hideMobile && 'hidden md:table-cell', c.className)}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Live list of alive rows from a table, optionally filtered and sorted. */
export function useRows<T extends AnyRow>(table: TableName, filter?: (r: T) => boolean, sort?: (a: T, b: T) => number, deps: unknown[] = []) {
  return useLiveQuery(async () => {
    const rows = alive(await (db as unknown as Record<string, Table<T>>)[table].toArray());
    const f = filter ? rows.filter(filter) : rows;
    return sort ? f.sort(sort) : f;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, ...deps]);
}

export function StatTile({ label, value, sub, icon: Icon, tone }: { label: string; value: ReactNode; sub?: ReactNode; icon?: LucideIcon; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="card p-4">
      <div className="eyebrow mb-1.5 flex items-center gap-1.5">{Icon && <Icon size={11} />}{label}</div>
      <div className={cn('num text-[22px] font-semibold tracking-tight', tone === 'good' && 'text-success', tone === 'warn' && 'text-warning', tone === 'bad' && 'text-danger')}>{value}</div>
      {sub && <div className="mt-0.5 text-[11.5px] text-subtle">{sub}</div>}
    </div>
  );
}

export const chartTip = { contentStyle: { background: 'var(--surface-2)', border: '1px solid var(--line-strong)', borderRadius: 8, fontSize: 12 }, labelStyle: { color: 'var(--fg-muted)' }, cursor: { fill: 'var(--surface-3)' } };
export const chartAxis = { tick: { fill: 'var(--fg-subtle)', fontSize: 10.5 }, axisLine: false, tickLine: false };
export const SERIES = ['var(--accent)', 'var(--accent-2)', '#3ccf91', '#f5b44a', '#ff7a59', '#fb7185', '#22d3ee', '#a78bfa', '#9298a8'];

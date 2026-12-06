import { z } from 'zod';
import { db, SCHEMA_VERSION } from '@/db/db';
import { DATA_TABLES, MediaMetaSchema, SCHEMAS, type TableName } from '@/db/schema';
import { SETTINGS_ID } from '@/db/seed';
import { uid } from '@/lib/utils';

export const ExportSchema = z.object({
  app: z.literal('life-os'),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.number(),
  data: z.record(z.string(), z.array(z.unknown())),
});
export type ExportFile = z.infer<typeof ExportSchema>;

const table = (n: TableName) => (db as unknown as Record<string, import('dexie').Table<{ id: string; updatedAt?: number }, string>>)[n];

async function blobToDataUrl(b: Blob, fallbackType?: string) {
  const bytes = new Uint8Array(typeof b.arrayBuffer === "function" ? await b.arrayBuffer() : await new Response(b).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${b.type || fallbackType || 'application/octet-stream'};base64,${btoa(bin)}`;
}

/**
 * Full export. Media files are embedded as data URLs when `includeMedia` (default), so a backup restores photos too.
 * Secrets never leave: the encrypted AI key is stripped (its decryption key is non-extractable anyway) and the key store is not exported.
 */
export async function exportAll(opts: { includeMedia?: boolean } = {}): Promise<ExportFile> {
  const data: Record<string, unknown[]> = {};
  for (const n of DATA_TABLES) data[n] = await table(n).toArray();
  data.settings = (data.settings as Record<string, unknown>[]).map((s) => (s.ai ? { ...s, ai: { ...(s.ai as object), keyCipher: null } } : s));
  if (opts.includeMedia ?? true) {
    const media = (await db.media.toArray()).filter((m) => !m.deletedAt);
    data.media = await Promise.all(media.map(async ({ blob, ...meta }) => ({ ...meta, dataUrl: await blobToDataUrl(blob, meta.type) })));
  }
  return { app: 'life-os', schemaVersion: SCHEMA_VERSION, exportedAt: Date.now(), data };
}

export async function mediaBytes() {
  let n = 0;
  await db.media.each((m) => { if (!m.deletedAt) n += m.size; });
  return n;
}

/**
 * Upgrade an export produced by an older schema version, in memory, before validation.
 * Add a case for every Dexie version bump.
 */
export function migrateExport(file: ExportFile): ExportFile {
  const out = { ...file, data: { ...file.data } };
  if (out.schemaVersion < 2) {
    // v1 → v2: projects gained `team` + `category`; Phase 3 tables did not exist (Zod defaults fill the rest)
    out.data.projects = (out.data.projects ?? []).map((p) => ({ team: [], category: '', ...(p as object) }));
    out.schemaVersion = 2;
  }
  if (out.schemaVersion < 3) {
    // v2 → v3: tasks gained `deferrals`; Phase 4 tables did not exist
    out.data.tasks = (out.data.tasks ?? []).map((t) => ({ deferrals: 0, ...(t as object) }));
    out.schemaVersion = 3;
  }
  if (out.schemaVersion > SCHEMA_VERSION) {
    throw new Error(`This backup was made by a newer LIFE OS (schema v${out.schemaVersion}). Update the app first.`);
  }
  return out;
}

export interface ImportReport {
  inserted: number;
  updated: number;
  skipped: number;
  invalid: { table: string; id?: string; error: string }[];
}

/**
 * Import a backup. `merge` upserts by id keeping the newer `updatedAt` (no duplicates);
 * `replace` wipes data tables first. Every row is validated; invalid rows are reported, not written.
 */
export async function importAll(raw: unknown, mode: 'merge' | 'replace' = 'merge'): Promise<ImportReport> {
  const parsed = ExportSchema.safeParse(raw);
  if (!parsed.success) throw new Error('Not a LIFE OS backup file.');
  const file = migrateExport(parsed.data);
  const report: ImportReport = { inserted: 0, updated: 0, skipped: 0, invalid: [] };

  // validate everything before touching the DB
  const valid: Partial<Record<TableName, { id: string; updatedAt?: number }[]>> = {};
  for (const n of DATA_TABLES) {
    const rows = file.data[n] ?? [];
    valid[n] = [];
    for (const r of rows) {
      const res = SCHEMAS[n].safeParse(r);
      if (res.success) valid[n]!.push(res.data as { id: string; updatedAt?: number });
      else report.invalid.push({ table: n, id: (r as { id?: string })?.id, error: res.error.issues[0]?.message ?? 'invalid' });
    }
  }

  // Media: decode outside the DB transaction (async work would otherwise commit it early)
  const mediaRows: import('@/db/schema').Media[] = [];
  for (const raw of (file.data.media ?? []) as Record<string, unknown>[]) {
    const meta = MediaMetaSchema.safeParse(raw);
    if (!meta.success || typeof raw.dataUrl !== 'string' || !raw.dataUrl.startsWith('data:')) { report.invalid.push({ table: 'media', id: raw?.id as string, error: 'invalid media entry' }); continue; }
    mediaRows.push({ ...meta.data, blob: await (await fetch(raw.dataUrl)).blob() });
  }

  await db.transaction('rw', [...DATA_TABLES.map(table), db.media], async () => {
    if (mediaRows.length || (mode === 'replace' && file.data.media)) {
      if (mode === 'replace') await db.media.clear();
      for (const m of mediaRows) {
        if (mode === 'merge' && (await db.media.get(m.id))) { report.skipped++; continue; }
        await db.media.put(m);
        report.inserted++;
      }
    }
    if (mode === 'replace') for (const n of DATA_TABLES) await table(n).clear();
    const currentSettings = await db.settings.get('main');
    for (const n of DATA_TABLES) {
      for (const row of valid[n]!) {
        if (n === 'settings' && currentSettings?.ai?.keyCipher) (row as { ai?: { keyCipher: string | null } }).ai!.keyCipher ??= currentSettings.ai.keyCipher;
        const cur = mode === 'merge' ? await table(n).get(row.id) : undefined;
        if (!cur) {
          await table(n).put(row);
          report.inserted++;
        } else if ((row.updatedAt ?? 0) > (cur.updatedAt ?? 0)) {
          await table(n).put(row);
          report.updated++;
        } else report.skipped++;
      }
    }
  });
  return report;
}

export function downloadJSON(obj: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportToFile(includeMedia = true) {
  const file = await exportAll({ includeMedia });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  downloadJSON(file, `life-os-backup-${stamp}.json`);
  await db.settings.update(SETTINGS_ID, { lastBackupAt: Date.now() });
}

/* ───────── Local snapshots (in-browser restore points) ───────── */
const MAX_SNAPSHOTS = 10;

export async function createSnapshot(label = 'Manual snapshot') {
  const json = JSON.stringify(await exportAll({ includeMedia: false })); // restore points stay small; media is untouched by restores
  const now = Date.now();
  await db.snapshots.add({ id: uid(), createdAt: now, updatedAt: now, label, json, size: json.length });
  const all = await db.snapshots.orderBy('createdAt').toArray();
  const excess = all.length - MAX_SNAPSHOTS;
  if (excess > 0) await db.snapshots.bulkDelete(all.slice(0, excess).map((s) => s.id));
}

/** One automatic snapshot per day, taken on app start. */
export async function autoSnapshot() {
  const last = await db.snapshots.orderBy('createdAt').last();
  if (!last || Date.now() - last.createdAt > 20 * 3600 * 1000) await createSnapshot('Automatic daily snapshot');
}

export async function restoreSnapshot(id: string) {
  const s = await db.snapshots.get(id);
  if (!s) throw new Error('Snapshot not found');
  await createSnapshot('Before restore');
  return importAll(JSON.parse(s.json), 'replace');
}

export async function requestPersistence() {
  if (!navigator.storage?.persist) return { persisted: false, supported: false };
  const already = await navigator.storage.persisted();
  const persisted = already || (await navigator.storage.persist());
  return { persisted, supported: true };
}

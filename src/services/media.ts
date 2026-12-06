import { db } from '@/db/db';
import type { Media, MediaMeta } from '@/db/schema';
import { uid } from '@/lib/utils';
import { imageToDataUrl } from '@/design/records';

export const MAX_FILE_BYTES = 200 * 1024 * 1024; // 200 MB per file — IndexedDB can hold it, but backups get heavy

export function mediaKind(type: string): MediaMeta['kind'] {
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  return 'document';
}

async function videoPoster(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'metadata';
    v.src = URL.createObjectURL(file);
    const done = (r: string | null) => { URL.revokeObjectURL(v.src); resolve(r); };
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        const scale = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
        c.width = v.videoWidth * scale; c.height = v.videoHeight * scale;
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
        done(c.toDataURL('image/jpeg', 0.75));
      } catch { done(null); }
    };
    v.onerror = () => done(null);
    setTimeout(() => done(null), 4000);
  });
}

/** Store files as Blobs in IndexedDB (originals, not re-encoded) with a small thumbnail for fast grids. */
export async function addFiles(files: File[] | FileList): Promise<{ ids: string[]; skipped: string[] }> {
  const ids: string[] = [];
  const skipped: string[] = [];
  for (const f of Array.from(files)) {
    if (f.size > MAX_FILE_BYTES) { skipped.push(`${f.name} (over 200 MB)`); continue; }
    const kind = mediaKind(f.type);
    let thumb: string | null = null;
    try {
      if (kind === 'image') thumb = await imageToDataUrl(f, 480);
      if (kind === 'video') thumb = await videoPoster(f);
    } catch { /* thumbnail is optional */ }
    const now = Date.now();
    const m: Media = { id: uid(), createdAt: now, updatedAt: now, deletedAt: null, name: f.name, type: f.type || 'application/octet-stream', size: f.size, kind, thumb, blob: f };
    await db.media.add(m);
    ids.push(m.id);
  }
  return { ids, skipped };
}

const urlCache = new Map<string, string>();
export function mediaUrl(m: Media) {
  let u = urlCache.get(m.id);
  if (!u) { u = URL.createObjectURL(m.blob); urlCache.set(m.id, u); }
  return u;
}

export function downloadMedia(m: Media) {
  const a = document.createElement('a');
  a.href = mediaUrl(m);
  a.download = m.name;
  a.click();
}

export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);

/** Remove media rows no longer referenced by any memory or note. Returns bytes freed. */
export async function purgeOrphanMedia() {
  const [media, memories, notes] = await Promise.all([db.media.toArray(), db.memories.toArray(), db.notes.toArray()]);
  const used = new Set([...memories.flatMap((m) => m.mediaIds), ...notes.flatMap((n) => n.mediaIds)]);
  const orphans = media.filter((m) => !used.has(m.id));
  await db.media.bulkDelete(orphans.map((m) => m.id));
  return orphans.reduce((a, m) => a + m.size, 0);
}

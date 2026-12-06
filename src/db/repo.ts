import type { Table } from 'dexie';
import type { z } from 'zod';
import { db } from './db';
import { SCHEMAS, type TableName } from './schema';
import { uid } from '@/lib/utils';

export type Row<T extends TableName> = z.infer<(typeof SCHEMAS)[T]>;
type Input<T extends TableName> = Partial<Row<T>>;

const tableOf = <T extends TableName>(name: T) => (db as unknown as Record<string, Table<Row<T>, string>>)[name];

export class ValidationError extends Error {
  constructor(public issues: { path: string; message: string }[]) {
    super(issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; '));
    this.name = 'ValidationError';
  }
}

function validate<T extends TableName>(name: T, value: unknown): Row<T> {
  const res = SCHEMAS[name].safeParse(value);
  if (!res.success) {
    throw new ValidationError(res.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return res.data as Row<T>;
}

/**
 * Generic, validated repository. Every write goes through the table's Zod schema,
 * timestamps are managed here, and deletes are soft (→ Trash) unless purged.
 */
export function repo<T extends TableName>(name: T) {
  const t = () => tableOf(name);
  return {
    async get(id: string) {
      return t().get(id);
    },
    async all(includeDeleted = false) {
      const rows = await t().toArray();
      return includeDeleted ? rows : rows.filter((r) => !(r as { deletedAt?: number | null }).deletedAt);
    },
    async create(input: Input<T>) {
      const now = Date.now();
      const rec = validate(name, { id: uid(), ...input, createdAt: now, updatedAt: now, deletedAt: null });
      await t().add(rec);
      return rec;
    },
    async update(id: string, patch: Input<T>) {
      const cur = await t().get(id);
      if (!cur) throw new Error(`${name}/${id} not found`);
      const rec = validate(name, { ...cur, ...patch, id, updatedAt: Date.now() });
      await t().put(rec);
      return rec;
    },
    /** Insert or replace a full record (used by import + seed). */
    async put(value: unknown) {
      const rec = validate(name, value);
      await t().put(rec);
      return rec;
    },
    async remove(id: string) {
      return this.update(id, { deletedAt: Date.now() } as Input<T>);
    },
    async restore(id: string) {
      return this.update(id, { deletedAt: null } as Input<T>);
    },
    async purge(id: string) {
      await t().delete(id);
    },
  };
}

export const repos = {
  settings: repo('settings'),
  tasks: repo('tasks'),
  events: repo('events'),
  goals: repo('goals'),
  visions: repo('visions'),
  journal: repo('journal'),
  timeline: repo('timeline'),
  habits: repo('habits'),
  habitLogs: repo('habitLogs'),
  dayPlans: repo('dayPlans'),
  projects: repo('projects'),
  programs: repo('programs'),
  xp: repo('xp'),
  captures: repo('captures'),
};

export const alive = <R extends { deletedAt?: number | null }>(rows: R[]) => rows.filter((r) => !r.deletedAt);

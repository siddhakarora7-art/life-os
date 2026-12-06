import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/db';
import { repos, ValidationError } from '@/db/repo';
import { ensureSeed, SETTINGS_ID } from '@/db/seed';
import { award, revoke, levelFromXP, computeStreak, xpForLevel } from '@/services/xp';
import { setTaskDone, nextOccurrence, occursOn, carryForward, toggleHabit, setGoalCompleted, toggleMilestone } from '@/services/actions';
import { exportAll, importAll } from '@/services/backup';
import { searchAll } from '@/services/search';
import { dayKey } from '@/lib/utils';
import { subDays } from 'date-fns';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('seed', () => {
  it('seeds only supplied facts, once', async () => {
    expect(await ensureSeed()).toBe(true);
    expect(await ensureSeed()).toBe(false);
    const s = await db.settings.get(SETTINGS_ID);
    expect(s?.name).toBe('Test User');
    expect(s?.dob).toBe('2000-05-15');
    expect(s?.relationshipStatus).toBe('Single');
    expect(await db.projects.count()).toBe(3);
    expect(await db.programs.count()).toBe(2);
    expect(await db.tasks.count()).toBe(0);
    expect(await db.xp.count()).toBe(0);
  });
});

describe('repo', () => {
  it('validates, creates, updates, soft-deletes, restores, purges', async () => {
    await expect(repos.tasks.create({ title: '   ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(repos.tasks.create({ title: 'x', dueDate: '12/06/2026' })).rejects.toThrow(/YYYY-MM-DD/);
    const t = await repos.tasks.create({ title: 'Write pitch' });
    expect(t.status).toBe('todo');
    const u = await repos.tasks.update(t.id, { priority: 'high' });
    expect(u.priority).toBe('high');
    expect(u.updatedAt).toBeGreaterThanOrEqual(t.updatedAt);
    await repos.tasks.remove(t.id);
    expect(await repos.tasks.all()).toHaveLength(0);
    expect(await repos.tasks.all(true)).toHaveLength(1);
    await repos.tasks.restore(t.id);
    expect(await repos.tasks.all()).toHaveLength(1);
    await repos.tasks.purge(t.id);
    expect(await db.tasks.count()).toBe(0);
  });
});

describe('xp', () => {
  it('is idempotent per item and revocable', async () => {
    await ensureSeed();
    await award('task', 'a', 'A');
    await award('task', 'a', 'A');
    expect(await db.xp.count()).toBe(1);
    await revoke('task', 'a');
    expect(await db.xp.count()).toBe(0);
  });
  it('level curve is monotonic', () => {
    expect(levelFromXP(0).level).toBe(1);
    expect(levelFromXP(xpForLevel(2)).level).toBe(2);
    expect(levelFromXP(xpForLevel(5) - 1).level).toBe(4);
  });
  it('streak survives until midnight', () => {
    const today = new Date();
    const days = new Set([dayKey(subDays(today, 1)), dayKey(subDays(today, 2))]);
    expect(computeStreak(days, today)).toBe(2);
    days.add(dayKey(today));
    expect(computeStreak(days, today)).toBe(3);
    expect(computeStreak(new Set([dayKey(subDays(today, 3))]), today)).toBe(0);
  });
});

describe('tasks + recurrence', () => {
  it('computes next occurrences', () => {
    expect(nextOccurrence('2026-12-04', 'weekdays')).toBe('2026-12-07'); // Fri → Mon
    expect(nextOccurrence('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(occursOn('2026-12-01', 'weekly', '2026-12-08')).toBe(true);
    expect(occursOn('2026-12-01', 'weekly', '2026-12-09')).toBe(false);
    expect(occursOn('2026-12-01', 'daily', '2026-11-30')).toBe(false);
  });
  it('completing a recurring task spawns the next one once and awards XP once', async () => {
    await ensureSeed();
    const t = await repos.tasks.create({ title: 'Gym', dueDate: '2026-12-06', recurrence: 'daily' });
    await setTaskDone(t, true);
    await setTaskDone((await db.tasks.get(t.id))!, false);
    await setTaskDone((await db.tasks.get(t.id))!, true);
    const all = await repos.tasks.all();
    expect(all.filter((x) => x.dueDate === '2026-12-07')).toHaveLength(1);
    expect(await db.xp.count()).toBe(1);
  });
  it('carries unfinished planned tasks forward', async () => {
    await repos.tasks.create({ title: 'old', plannedFor: '2020-01-01' });
    await repos.tasks.create({ title: 'done', plannedFor: '2020-01-01', status: 'done' });
    expect(await carryForward('2026-12-06')).toBe(1);
    const t = (await repos.tasks.all()).find((x) => x.title === 'old')!;
    expect(t.plannedFor).toBe('2026-12-06');
    expect(t.deferrals).toBe(1);
  });
});

describe('habits + goals', () => {
  it('toggles habit logs uniquely', async () => {
    await ensureSeed();
    const h = await repos.habits.create({ name: 'Read' });
    expect(await toggleHabit(h.id, '2026-12-06', 'Read')).toBe(true);
    expect(await toggleHabit(h.id, '2026-12-06', 'Read')).toBe(false);
    expect(await db.habitLogs.count()).toBe(0);
  });
  it('milestones drive progress; completing a goal writes to the timeline once', async () => {
    await ensureSeed();
    const g = await repos.goals.create({ title: 'Launch Alpha', milestones: [{ id: 'm1', title: 'MVP', done: false }, { id: 'm2', title: 'Pilot', done: false }] });
    await toggleMilestone(g, 'm1');
    expect((await db.goals.get(g.id))!.progress).toBe(50);
    await setGoalCompleted((await db.goals.get(g.id))!, true);
    await setGoalCompleted((await db.goals.get(g.id))!, true);
    expect(await db.timeline.count()).toBe(1);
    await setGoalCompleted((await db.goals.get(g.id))!, false);
    expect(await db.timeline.count()).toBe(0);
  });
});

describe('backup', () => {
  it('round-trips without duplicates and reports invalid rows', async () => {
    await ensureSeed();
    await repos.tasks.create({ title: 'One' });
    const file = await exportAll();
    const r1 = await importAll(file, 'merge');
    expect(r1.inserted).toBe(0);
    expect(await db.tasks.count()).toBe(1);
    await Promise.all(db.tables.map((t) => t.clear()));
    (file.data.tasks as unknown[]).push({ id: 'bad', title: '' });
    const r2 = await importAll(file, 'replace');
    expect(r2.invalid).toHaveLength(1);
    expect(await db.tasks.count()).toBe(1);
    expect(await db.projects.count()).toBe(3);
  });
  it('rejects non-backups and newer schemas', async () => {
    await expect(importAll({ hello: 1 })).rejects.toThrow(/Not a LIFE OS backup/);
    await expect(importAll({ app: 'life-os', schemaVersion: 999, exportedAt: 1, data: {} })).rejects.toThrow(/newer/);
  });
});

describe('search', () => {
  it('finds across modules, skips deleted', async () => {
    await ensureSeed();
    const t = await repos.tasks.create({ title: 'Alpha investor deck' });
    await repos.journal.create({ date: '2026-12-06', body: 'Thinking about Alpha pricing' });
    const hits = await searchAll('alpha');
    expect(hits.map((h) => h.type).sort()).toEqual(['journal', 'project', 'task']);
    await repos.tasks.remove(t.id);
    expect((await searchAll('investor')).length).toBe(0);
  });
});

describe('schema v2 migration', () => {
  it('upgrades a real v1 IndexedDB in place, keeping data', async () => {
    const Dexie = (await import('dexie')).default;
    const name = 'migration-test-' + Math.random();
    const v1 = new Dexie(name);
    v1.version(1).stores({ settings: 'id', projects: 'id, status, updatedAt', tasks: 'id' });
    await v1.table('projects').add({ id: 'p1', name: 'Alpha', status: 'building', createdAt: 1, updatedAt: 1 });
    await v1.table('tasks').add({ id: 't1', title: 'keep me', createdAt: 1, updatedAt: 1 });
    v1.close();
    const { LifeDB } = await import('@/db/db');
    const v2 = new LifeDB(name);
    await v2.open();
    expect(v2.verno).toBe(3);
    expect((await v2.tasks.get('t1'))?.deferrals).toBe(0);
    const p = await v2.projects.get('p1');
    expect(p?.team).toEqual([]);
    expect((await v2.tasks.get('t1'))?.title).toBe('keep me');
    await v2.workouts.add({ id: 'w', date: '2026-12-06' } as never);
    expect(await v2.workouts.count()).toBe(1);
    v2.close();
  });
  it('imports a v1 backup file', async () => {
    const file = { app: 'life-os', schemaVersion: 1, exportedAt: 1, data: { projects: [{ id: 'p9', name: 'Old', status: 'idea', createdAt: 1, updatedAt: 1 }] } };
    const r = await importAll(file, 'merge');
    expect(r.inserted).toBe(1);
    expect((await db.projects.get('p9'))?.team).toEqual([]);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/db';
import { repo } from '@/db/repo';
import { ensureSeed } from '@/db/seed';
import { advanceDate, budgetStatus, fundSaved, monthSummary, monthlyCost, netWorth, netWorthHistory } from '@/services/finance';
import { e1rm, personalRecords, weekStreak, createFromTemplate, TEMPLATES, ensureExerciseLibrary } from '@/services/fitness';
import { syncProjectLaunch } from '@/services/actions';
import { weightedGrade } from '@/modules/academics/Academics';
import { nextOccurrence } from '@/modules/relationships/Relationships';
import type { Transaction, Workout, Assignment } from '@/db/schema';
import { dayKey } from '@/lib/utils';
import { subWeeks, startOfWeek } from 'date-fns';

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); });
const tx = (p: Partial<Transaction>) => ({ id: Math.random() + '', createdAt: 1, updatedAt: 1, date: '2026-12-05', amount: 100, type: 'expense', category: 'Food', description: '', method: '', notes: '', ...p }) as Transaction;

describe('finance', () => {
  it('summarises a month and budgets', () => {
    const list = [tx({ amount: 500, type: 'income', category: 'Allowance' }), tx({ amount: 120 }), tx({ amount: 80, category: 'Transport' }), tx({ amount: 999, date: '2026-11-30' })];
    const m = monthSummary(list, '2026-12');
    expect(m).toMatchObject({ income: 500, expenses: 200, net: 300 });
    expect(m.byCategory).toEqual({ Food: 120, Transport: 80 });
    const b = budgetStatus([{ id: 'b', createdAt: 1, updatedAt: 1, month: '2026-12', category: 'Food', limit: 100 }], list, '2026-12');
    expect(b.rows[0].remaining).toBe(-20);
  });
  it('handles subscriptions, savings and net worth', () => {
    expect(monthlyCost({ amount: 1200, cycle: 'yearly' } as never)).toBe(100);
    expect(advanceDate('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(fundSaved('f', [tx({ type: 'saving', fundId: 'f', amount: 50 }), tx({ type: 'expense', fundId: 'f' })])).toBe(50);
    const acc = [
      { kind: 'asset', balance: 1000, history: [{ date: '2026-11-01', balance: 800 }, { date: '2026-12-01', balance: 1000 }] },
      { kind: 'liability', balance: -300, history: [{ date: '2026-12-01', balance: 300 }] },
    ] as never;
    expect(netWorth(acc)).toEqual({ assets: 1000, liabilities: 300, net: 700 });
    expect(netWorthHistory(acc)).toEqual([{ date: '2026-11-01', net: 800 }, { date: '2026-12-01', net: 700 }]);
  });
  it('rejects zero/negative amounts', async () => {
    await expect(repo('transactions').create({ amount: 0, date: '2026-12-06' })).rejects.toThrow(/more than 0/);
  });
});

describe('fitness', () => {
  it('computes e1RM, PRs and week streaks', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(Math.round(e1rm(100, 5))).toBe(117);
    const w = (date: string, weight: number, reps: number) => ({ id: date + weight, date, completed: true, sets: [{ id: 's', exerciseId: 'bench', weight, reps, done: true }] }) as Workout;
    const prs = personalRecords([w('2026-12-01', 80, 5), w('2026-12-03', 85, 3), w('2026-12-05', 60, 10)]);
    expect(prs.bench).toMatchObject({ weight: 85, reps: 3 }); // e1RM 93.5 beats 80×5 (93.3) and 60×10 (80)
  });
  it('creates routines from templates and seeds the library once', async () => {
    await ensureSeed();
    await Promise.all([ensureExerciseLibrary(), ensureExerciseLibrary()]); // StrictMode-style double call
    const n = await db.exercises.count();
    expect(n).toBe(31);
    expect(n).toBeGreaterThan(20);
    await ensureExerciseLibrary();
    expect(await db.exercises.count()).toBe(n);
    const r = await createFromTemplate(TEMPLATES[0]);
    expect(r.items.length).toBe(5);
    expect(await db.exercises.count()).toBe(n);
  });
  it('week streak counts consecutive weeks meeting target', () => {
    const wk = (i: number) => dayKey(startOfWeek(subWeeks(new Date(), i), { weekStartsOn: 1 }));
    const ws = [1, 1, 2, 2].map((i, k) => ({ id: String(k), date: wk(i), completed: true, sets: [] }) as unknown as Workout);
    expect(weekStreak(ws, 2)).toBe(2);
    expect(weekStreak(ws, 3)).toBe(0);
  });
});

describe('academics, relationships, projects', () => {
  it('weighted grade only uses graded work', () => {
    const a = (score: number | null, max: number | null, weight: number) => ({ score, maxScore: max, weight }) as Assignment;
    expect(weightedGrade([a(null, null, 50)])).toBeNull();
    expect(weightedGrade([a(80, 100, 30), a(18, 20, 70), a(null, 100, 10)])).toBeCloseTo((80 * 30 + 90 * 70) / 100);
  });
  it('next birthday occurrence', () => {
    const n = nextOccurrence('2000-10-26', new Date('2026-12-06T12:00:00'));
    expect(dayKey(n.date)).toBe('2027-10-26');
    expect(n.years).toBe(27);
  });
  it('launching a project writes the timeline once; reverting removes it', async () => {
    await ensureSeed();
    const p = (await db.projects.toArray()).find((x) => x.name === 'Alpha')!;
    await repo('projects').update(p.id, { status: 'launched' });
    await syncProjectLaunch(p.id);
    await syncProjectLaunch(p.id);
    expect((await db.timeline.toArray()).filter((t) => t.category === 'Business launch')).toHaveLength(1);
    await repo('projects').update(p.id, { status: 'building' });
    await syncProjectLaunch(p.id);
    expect(await db.timeline.count()).toBe(0);
  });
});

describe('record engine', () => {
  it('required selects default to their first option so the shown value is the saved value', async () => {
    const { render, fireEvent, waitFor } = await import('@testing-library/react');
    const React = await import('react');
    const { EntityForm } = await import('@/design/records');
    await ensureSeed();
    const prog = (await db.programs.toArray())[0];
    let done = false;
    const ui = render(React.createElement(EntityForm, { table: 'courses', noun: 'module', defaults: { programId: prog.id }, onDone: () => (done = true), fields: [
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'status', label: 'Status', type: 'select', options: ['active', 'completed'], required: true },
    ] }));
    fireEvent.change(ui.container.querySelector('input')!, { target: { value: 'DSA' } });
    fireEvent.submit(ui.container.querySelector('form')!);
    await waitFor(() => expect(done).toBe(true));
    expect((await db.courses.toArray())[0]).toMatchObject({ name: 'DSA', status: 'active', programId: prog.id });
    ui.unmount();
  });
});

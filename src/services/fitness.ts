import { startOfWeek, subWeeks } from 'date-fns';
import { db } from '@/db/db';
import { repo } from '@/db/repo';
import { SETTINGS_ID } from '@/db/seed';
import type { Exercise, Routine, Workout } from '@/db/schema';
import { dayKey, uid } from '@/lib/utils';

/** Reference exercise library — general knowledge, not personal data. Seeded once; user can edit/delete freely. */
const LIBRARY: [string, Exercise['muscle'], string][] = [
  ['Bench Press', 'Chest', 'Barbell'], ['Incline Dumbbell Press', 'Chest', 'Dumbbells'], ['Chest Fly', 'Chest', 'Cable'], ['Push-up', 'Chest', 'Bodyweight'],
  ['Overhead Press', 'Shoulders', 'Barbell'], ['Lateral Raise', 'Shoulders', 'Dumbbells'], ['Face Pull', 'Shoulders', 'Cable'],
  ['Tricep Pushdown', 'Triceps', 'Cable'], ['Skull Crusher', 'Triceps', 'EZ bar'], ['Dips', 'Triceps', 'Bodyweight'],
  ['Deadlift', 'Back', 'Barbell'], ['Pull-up', 'Back', 'Bodyweight'], ['Lat Pulldown', 'Back', 'Cable'], ['Barbell Row', 'Back', 'Barbell'], ['Seated Cable Row', 'Back', 'Cable'],
  ['Barbell Curl', 'Biceps', 'Barbell'], ['Hammer Curl', 'Biceps', 'Dumbbells'],
  ['Back Squat', 'Quads', 'Barbell'], ['Leg Press', 'Quads', 'Machine'], ['Bulgarian Split Squat', 'Quads', 'Dumbbells'], ['Leg Extension', 'Quads', 'Machine'],
  ['Romanian Deadlift', 'Hamstrings', 'Barbell'], ['Leg Curl', 'Hamstrings', 'Machine'], ['Hip Thrust', 'Glutes', 'Barbell'], ['Calf Raise', 'Calves', 'Machine'],
  ['Plank', 'Core', 'Bodyweight'], ['Hanging Leg Raise', 'Core', 'Bodyweight'],
  ['Running', 'Cardio', ''], ['Cycling', 'Cardio', 'Bike'], ['Rowing', 'Cardio', 'Rower'], ['Jump Rope', 'Cardio', 'Rope'],
];

let seeding: Promise<void> | null = null;
/** Idempotent + race-safe: concurrent callers share one run, and the check-and-write is a single transaction. */
export function ensureExerciseLibrary() {
  seeding ??= db
    .transaction('rw', [db.settings, db.exercises], async () => {
      const s = await db.settings.get(SETTINGS_ID);
      if (!s || (s.refSeed ?? 0) >= 1) return;
      if ((await db.exercises.count()) === 0) for (const [name, muscle, equipment] of LIBRARY) await repo('exercises').create({ name, muscle, equipment });
      await db.settings.update(SETTINGS_ID, { refSeed: 1 });
    })
    .finally(() => {
      seeding = null;
    });
  return seeding;
}

/** Routine templates — only created when the user clicks one. */
export const TEMPLATES: { name: string; kind: Routine['kind']; items: [string, number, string][] }[] = [
  { name: 'Push', kind: 'Push', items: [['Bench Press', 4, '6-8'], ['Overhead Press', 3, '8-10'], ['Incline Dumbbell Press', 3, '10-12'], ['Lateral Raise', 3, '12-15'], ['Tricep Pushdown', 3, '10-12']] },
  { name: 'Pull', kind: 'Pull', items: [['Deadlift', 3, '5'], ['Pull-up', 3, 'AMRAP'], ['Barbell Row', 3, '8-10'], ['Face Pull', 3, '15'], ['Barbell Curl', 3, '10-12']] },
  { name: 'Legs', kind: 'Legs', items: [['Back Squat', 4, '6-8'], ['Romanian Deadlift', 3, '8-10'], ['Leg Press', 3, '10-12'], ['Leg Curl', 3, '12'], ['Calf Raise', 4, '12-15']] },
  { name: 'Upper', kind: 'Upper', items: [['Bench Press', 4, '6-8'], ['Barbell Row', 4, '6-8'], ['Overhead Press', 3, '8-10'], ['Lat Pulldown', 3, '10-12'], ['Hammer Curl', 2, '12'], ['Skull Crusher', 2, '12']] },
  { name: 'Lower', kind: 'Lower', items: [['Back Squat', 4, '6-8'], ['Romanian Deadlift', 3, '8'], ['Bulgarian Split Squat', 3, '10'], ['Leg Extension', 3, '12'], ['Hanging Leg Raise', 3, '12']] },
  { name: 'Full body', kind: 'Full body', items: [['Back Squat', 3, '5'], ['Bench Press', 3, '5'], ['Barbell Row', 3, '8'], ['Overhead Press', 2, '8'], ['Plank', 3, '45s']] },
];

export async function createFromTemplate(t: (typeof TEMPLATES)[number]) {
  await ensureExerciseLibrary();
  const ex = await db.exercises.toArray();
  const byName = new Map(ex.filter((e) => !e.deletedAt).map((e) => [e.name, e.id]));
  const items = [];
  for (const [name, sets, reps] of t.items) {
    let id = byName.get(name);
    if (!id) id = (await repo('exercises').create({ name, muscle: 'Other' })).id;
    items.push({ id: uid(), exerciseId: id, sets, reps, weight: null, rest: 90, notes: '' });
  }
  return repo('routines').create({ name: t.name, kind: t.kind, items });
}

/** Epley estimated one-rep max. */
export const e1rm = (w: number, r: number) => (r <= 0 || w <= 0 ? 0 : r === 1 ? w : w * (1 + r / 30));
export const volume = (w: Workout) => w.sets.filter((s) => s.done).reduce((a, s) => a + s.weight * s.reps, 0);

export function personalRecords(workouts: Workout[]) {
  const pr: Record<string, { weight: number; reps: number; e1rm: number; date: string }> = {};
  for (const w of workouts.filter((x) => x.completed)) for (const s of w.sets.filter((x) => x.done && x.reps > 0)) {
    const e = e1rm(s.weight, s.reps);
    if (!pr[s.exerciseId] || e > pr[s.exerciseId].e1rm) pr[s.exerciseId] = { weight: s.weight, reps: s.reps, e1rm: e, date: w.date };
  }
  return pr;
}

/** Consecutive weeks (ending this week, or last week if this one hasn't hit target yet) meeting the weekly target. */
export function weekStreak(workouts: Workout[], target: number) {
  if (target <= 0) return 0;
  const counts: Record<string, number> = {};
  for (const w of workouts.filter((x) => x.completed)) {
    const k = dayKey(startOfWeek(new Date(w.date + 'T12:00:00'), { weekStartsOn: 1 }));
    counts[k] = (counts[k] ?? 0) + 1;
  }
  let i = (counts[dayKey(startOfWeek(new Date(), { weekStartsOn: 1 }))] ?? 0) >= target ? 0 : 1;
  let n = 0;
  while ((counts[dayKey(startOfWeek(subWeeks(new Date(), i), { weekStartsOn: 1 }))] ?? 0) >= target) {
    n++;
    i++;
  }
  return n;
}

import Dexie, { type EntityTable } from 'dexie';
import type {
  Settings, Task, CalEvent, Goal, Vision, JournalEntry, TimelineEntry, Habit, HabitLog, DayPlan,
  Project, Program, XPEvent, Capture, Snapshot,
  Course, Assignment, StudySession, Attendance, ProjectEntry, Skill, Practice, Learning, PortfolioItem, Exercise, Routine, Workout,
  BodyMetric, Meal, Lifestyle, Person, Interaction, Transaction, Budget, Subscription, Fund, Account,
  Note, Memory, Media, Quest, AIChat,
} from './schema';

/**
 * Schema version history. NEVER edit a published version's store spec —
 * add a new version with an upgrade() instead. Exports carry SCHEMA_VERSION
 * so imports from older builds are upgraded via `migrateExport` (migrations.ts).
 */
export const SCHEMA_VERSION = 3;

export class LifeDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  tasks!: EntityTable<Task, 'id'>;
  events!: EntityTable<CalEvent, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  visions!: EntityTable<Vision, 'id'>;
  journal!: EntityTable<JournalEntry, 'id'>;
  timeline!: EntityTable<TimelineEntry, 'id'>;
  habits!: EntityTable<Habit, 'id'>;
  habitLogs!: EntityTable<HabitLog, 'id'>;
  dayPlans!: EntityTable<DayPlan, 'id'>;
  projects!: EntityTable<Project, 'id'>;
  programs!: EntityTable<Program, 'id'>;
  xp!: EntityTable<XPEvent, 'id'>;
  captures!: EntityTable<Capture, 'id'>;
  snapshots!: EntityTable<Snapshot, 'id'>;
  // v2
  courses!: EntityTable<Course, 'id'>;
  assignments!: EntityTable<Assignment, 'id'>;
  studySessions!: EntityTable<StudySession, 'id'>;
  attendance!: EntityTable<Attendance, 'id'>;
  projectEntries!: EntityTable<ProjectEntry, 'id'>;
  skills!: EntityTable<Skill, 'id'>;
  practice!: EntityTable<Practice, 'id'>;
  learning!: EntityTable<Learning, 'id'>;
  portfolio!: EntityTable<PortfolioItem, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  routines!: EntityTable<Routine, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;
  bodyMetrics!: EntityTable<BodyMetric, 'id'>;
  meals!: EntityTable<Meal, 'id'>;
  lifestyle!: EntityTable<Lifestyle, 'id'>;
  people!: EntityTable<Person, 'id'>;
  interactions!: EntityTable<Interaction, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  budgets!: EntityTable<Budget, 'id'>;
  subscriptions!: EntityTable<Subscription, 'id'>;
  funds!: EntityTable<Fund, 'id'>;
  accounts!: EntityTable<Account, 'id'>;
  // v3
  notes!: EntityTable<Note, 'id'>;
  memories!: EntityTable<Memory, 'id'>;
  media!: EntityTable<Media, 'id'>;
  quests!: EntityTable<Quest, 'id'>;
  aiChats!: EntityTable<AIChat, 'id'>;
  keys!: EntityTable<{ id: string; key: CryptoKey }, 'id'>;

  constructor(name = 'life-os') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      tasks: 'id, status, dueDate, plannedFor, goalId, projectId, completedAt, updatedAt',
      events: 'id, date, kind, updatedAt',
      goals: 'id, horizon, parentId, status, category, updatedAt',
      visions: 'id',
      journal: 'id, date, kind, updatedAt, *tags',
      timeline: 'id, date, category, updatedAt, *tags, *people, source',
      habits: 'id, order',
      habitLogs: 'id, &[habitId+date], date, habitId',
      dayPlans: 'id',
      projects: 'id, status, updatedAt',
      programs: 'id',
      xp: 'id, day, at, &[source+refId]',
      captures: 'id, createdAt, processed',
      snapshots: 'id, createdAt',
    });
    // v2 — Phase 3 personal modules
    this.version(2)
      .stores({
        courses: 'id, programId',
        assignments: 'id, programId, courseId, dueDate, status',
        studySessions: 'id, date, programId, courseId',
        attendance: 'id, courseId, date, &[courseId+date]',
        projectEntries: 'id, projectId, kind, date',
        skills: 'id, parentId, category',
        practice: 'id, skillId, date',
        learning: 'id, status',
        portfolio: 'id, kind, date',
        exercises: 'id, muscle, name',
        routines: 'id',
        workouts: 'id, date, routineId',
        bodyMetrics: 'id, date',
        meals: 'id, date',
        lifestyle: 'id',
        people: 'id, category',
        interactions: 'id, date, kind, *personIds',
        transactions: 'id, date, type, category, projectId, accountId, fundId',
        budgets: 'id, month, &[month+category]',
        subscriptions: 'id, nextDate',
        funds: 'id',
        accounts: 'id, kind',
      })
      .upgrade(async (tx) => {
        await tx.table('projects').toCollection().modify((p) => {
          p.team ??= [];
          p.category ??= '';
        });
      });
    // v3 — Phase 4 advanced modules
    this.version(3)
      .stores({
        notes: 'id, parentId, kind, favorite, *tags, updatedAt',
        memories: 'id, date, category, album, *personIds, *tags',
        media: 'id, kind, createdAt',
        quests: 'id, status',
        aiChats: 'id, updatedAt',
        keys: 'id', // non-extractable CryptoKeys — never exported
      })
      .upgrade(async (tx) => {
        await tx.table('tasks').toCollection().modify((t) => {
          t.deferrals ??= 0;
        });
      });
  }
}

export let db = new LifeDB();

/** Test helper: swap to an isolated database. */
export function setTestDB(name: string) {
  db = new LifeDB(name);
  return db;
}

import { z } from 'zod';

/* ───────── Base ───────── */
export const base = {
  id: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable().optional(),
};
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const time = z.string().regex(/^\d{2}:\d{2}$/, 'Expected HH:mm');
const optDate = dateKey.nullable().optional();
const optTime = time.nullable().optional();
const tags = z.array(z.string()).default([]);

export const RECURRENCE = ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const;
export const recurrence = z.enum(RECURRENCE).default('none');

/* ───────── Settings / profile ───────── */
export const XP_ACTIONS = {
  task: { label: 'Complete a task', default: 10 },
  taskHigh: { label: 'Complete a high-priority task', default: 20 },
  journal: { label: 'Write a journal entry', default: 15 },
  habit: { label: 'Complete a habit', default: 5 },
  priority: { label: 'Finish a daily priority', default: 10 },
  review: { label: 'Complete a daily review', default: 25 },
  milestone: { label: 'Reach a goal milestone', default: 50 },
  weeklyGoal: { label: 'Finish a weekly objective', default: 100 },
  goal: { label: 'Complete a goal (month+)', default: 150 },
  timeline: { label: 'Record a life event', default: 5 },
  workout: { label: 'Complete a workout', default: 30 },
  study: { label: 'Complete a study session', default: 20 },
  quest: { label: 'Complete a quest (bonus set per quest)', default: 25 },
} as const;
export type XPAction = keyof typeof XP_ACTIONS;

export const SettingsSchema = z.object({
  ...base,
  name: z.string().default(''),
  dob: dateKey.nullable().optional(),
  location: z.string().default(''),
  timezone: z.string().default(Intl.DateTimeFormat().resolvedOptions().timeZone),
  currency: z.string().default('INR'),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]).default(1),
  theme: z.enum(['dark', 'light']).default('dark'),
  accent: z.string().default('#8b7cff'),
  accent2: z.string().default('#4f8cff'),
  reduceMotion: z.boolean().default(false),
  particles: z.boolean().default(true),
  photo: z.string().nullable().optional(),
  headline: z.string().default(''),
  relationshipStatus: z.string().default('Single'),
  onboarded: z.boolean().default(false),
  nav: z
    .object({ order: z.array(z.string()).default([]), hidden: z.array(z.string()).default([]), pinned: z.array(z.string()).default([]) })
    .default({ order: [], hidden: [], pinned: [] }),
  dashboard: z
    .object({ order: z.array(z.string()).default([]), hidden: z.array(z.string()).default([]), layout: z.enum(['comfortable', 'compact']).default('comfortable') })
    .default({ order: [], hidden: [], layout: 'comfortable' }),
  xpValues: z.record(z.string(), z.number()).default({}),
  journalPinHash: z.string().nullable().optional(),
  routine: z
    .object({
      nightOwl: z.boolean().default(true),
      collegeStart: time.default('08:15'),
      collegeEnd: time.default('17:00'),
      collegeDays: z.array(z.number()).default([1, 2, 3, 4, 5]),
      dinner: z.string().default('20:00–21:00'),
      weekendFocus: z.string().default('Planning & personal projects'),
      protectedTime: z.array(z.string()).default(['Recovery', 'Family', 'Friends', 'Reading']),
    })
    .default({
      nightOwl: true,
      collegeStart: '08:15',
      collegeEnd: '17:00',
      collegeDays: [1, 2, 3, 4, 5],
      dinner: '20:00–21:00',
      weekendFocus: 'Planning & personal projects',
      protectedTime: ['Recovery', 'Family', 'Friends', 'Reading'],
    }),
  dayStartHour: z.number().min(0).max(23).default(6),
  dayEndHour: z.number().min(1).max(24).default(24),
  lastBackupAt: z.number().nullable().optional(),
  // v2
  fitness: z
    .object({
      units: z.enum(['kg', 'lb']).default('kg'),
      calories: z.number().min(0).nullable().default(null),
      protein: z.number().min(0).nullable().default(null),
      carbs: z.number().min(0).nullable().default(null),
      fat: z.number().min(0).nullable().default(null),
      waterMl: z.number().min(0).nullable().default(null),
      preferences: z.string().default(''),
      exclusions: z.array(z.string()).default([]),
      weeklyWorkoutTarget: z.number().int().min(0).max(14).default(4),
    })
    .default({ units: 'kg', calories: null, protein: null, carbs: null, fat: null, waterMl: null, preferences: '', exclusions: [], weeklyWorkoutTarget: 4 }),
  lifestyleMetrics: z.array(z.string()).default(['sleepHours', 'sleepQuality', 'energy', 'mood', 'stress', 'waterMl', 'outdoorMin', 'meditationMin', 'screenMin', 'recovery', 'wellbeing']),
  refSeed: z.number().default(0),
  // v3
  ai: z
    .object({
      provider: z.enum(['local', 'anthropic', 'openai']).default('local'),
      model: z.string().default(''),
      baseUrl: z.string().default(''),
      keyCipher: z.string().nullable().default(null), // AES-GCM ciphertext; the key itself is a non-extractable CryptoKey
      saveHistory: z.boolean().default(true),
    })
    .default({ provider: 'local', model: '', baseUrl: '', keyCipher: null, saveHistory: true }),
  questXP: z.object({ daily: z.number().int().min(0).default(25), weekly: z.number().int().min(0).default(100) }).default({ daily: 25, weekly: 100 }),
});
export type Settings = z.infer<typeof SettingsSchema>;

/* ───────── Tasks ───────── */
export const TASK_STATUS = ['backlog', 'todo', 'in_progress', 'waiting', 'done', 'cancelled'] as const;
export const TASK_STATUS_LABEL: Record<(typeof TASK_STATUS)[number], string> = {
  backlog: 'Backlog',
  todo: 'To do',
  in_progress: 'In progress',
  waiting: 'Waiting',
  done: 'Completed',
  cancelled: 'Cancelled',
};
export const PRIORITY = ['none', 'low', 'medium', 'high', 'urgent'] as const;

export const SubtaskSchema = z.object({ id: z.string(), title: z.string(), done: z.boolean().default(false) });
export const TaskSchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(300),
  description: z.string().default(''),
  priority: z.enum(PRIORITY).default('none'),
  status: z.enum(TASK_STATUS).default('todo'),
  category: z.string().default(''),
  tags,
  dueDate: optDate,
  startDate: optDate,
  plannedFor: optDate,
  blockStart: optTime,
  estimateMin: z.number().int().min(0).nullable().optional(),
  actualMin: z.number().int().min(0).nullable().optional(),
  subtasks: z.array(SubtaskSchema).default([]),
  recurrence,
  goalId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  notes: z.string().default(''),
  completedAt: z.number().nullable().optional(),
  order: z.number().default(0),
  deferrals: z.number().int().min(0).default(0), // times carried forward to a later day
});
export type Task = z.infer<typeof TaskSchema>;

/* ───────── Events ───────── */
export const EVENT_KIND = ['event', 'deadline', 'reminder', 'timeblock', 'birthday'] as const;
export const EventSchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(300),
  description: z.string().default(''),
  date: dateKey,
  start: optTime,
  end: optTime,
  kind: z.enum(EVENT_KIND).default('event'),
  category: z.string().default('Personal'),
  color: z.string().default('#8b7cff'),
  recurrence,
  priority: z.enum(PRIORITY).default('none'),
  location: z.string().default(''),
});
export type CalEvent = z.infer<typeof EventSchema>;

/* ───────── Goals ───────── */
export const GOAL_CATEGORY = ['Personal', 'Academic', 'Business', 'Financial', 'Fitness', 'Career', 'Relationships', 'Learning', 'Lifestyle', 'Experiences'] as const;
export const GOAL_HORIZON = ['vision', 'year', 'quarter', 'month', 'week'] as const;
export const HORIZON_LABEL: Record<(typeof GOAL_HORIZON)[number], string> = {
  vision: 'Life vision',
  year: 'Yearly',
  quarter: 'Quarterly',
  month: 'Monthly',
  week: 'Weekly',
};
export const MilestoneSchema = z.object({ id: z.string(), title: z.string(), done: z.boolean().default(false), doneAt: z.number().nullable().optional() });
export const GoalSchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(300),
  description: z.string().default(''),
  why: z.string().default(''),
  category: z.enum(GOAL_CATEGORY).default('Personal'),
  horizon: z.enum(GOAL_HORIZON).default('year'),
  parentId: z.string().nullable().optional(),
  targetDate: optDate,
  progressMode: z.enum(['manual', 'milestones', 'tasks']).default('milestones'),
  progress: z.number().min(0).max(100).default(0),
  milestones: z.array(MilestoneSchema).default([]),
  obstacles: z.string().default(''),
  successCriteria: z.string().default(''),
  notes: z.string().default(''),
  status: z.enum(['active', 'completed', 'paused', 'abandoned']).default('active'),
  completedAt: z.number().nullable().optional(),
  projectIds: z.array(z.string()).default([]),
});
export type Goal = z.infer<typeof GoalSchema>;

export const VisionSchema = z.object({ ...base, body: z.string().default('') });
export type Vision = z.infer<typeof VisionSchema>;

/* ───────── Journal ───────── */
export const JOURNAL_KIND = ['daily', 'free', 'gratitude', 'dream', 'reflection', 'lesson', 'letter', 'future'] as const;
export const JOURNAL_KIND_LABEL: Record<(typeof JOURNAL_KIND)[number], string> = {
  daily: 'Daily',
  free: 'Free-writing',
  gratitude: 'Gratitude',
  dream: 'Dream',
  reflection: 'Emotional reflection',
  lesson: 'Lessons learned',
  letter: 'Personal letter',
  future: 'Letter to future self',
};
export const JournalSchema = z.object({
  ...base,
  date: dateKey,
  title: z.string().max(300).default(''),
  body: z.string().default(''),
  kind: z.enum(JOURNAL_KIND).default('daily'),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  tags,
  prompt: z.string().nullable().optional(),
  private: z.boolean().default(false),
});
export type JournalEntry = z.infer<typeof JournalSchema>;

/* ───────── Life timeline ───────── */
export const TIMELINE_CATEGORY = [
  'Life event', 'Academic', 'Business launch', 'Business failure', 'Achievement', 'Friendship', 'Relationship', 'Travel',
  'Birthday', 'Competition', 'Event', 'Transformation', 'Decision', 'Lesson', 'Memory',
] as const;
export const TimelineSchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(300),
  date: dateKey,
  description: z.string().default(''),
  category: z.enum(TIMELINE_CATEGORY).default('Life event'),
  tags,
  people: z.array(z.string()).default([]),
  location: z.string().default(''),
  significance: z.number().int().min(1).max(5).nullable().optional(),
  goalId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  source: z.string().nullable().optional(), // e.g. "goal:<id>" when auto-created
});
export type TimelineEntry = z.infer<typeof TimelineSchema>;

/* ───────── Habits ───────── */
export const HabitSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  days: z.array(z.number().int().min(0).max(6)).default([0, 1, 2, 3, 4, 5, 6]),
  color: z.string().default('#8b7cff'),
  order: z.number().default(0),
  archived: z.boolean().default(false),
});
export type Habit = z.infer<typeof HabitSchema>;
export const HabitLogSchema = z.object({ ...base, habitId: z.string(), date: dateKey });
export type HabitLog = z.infer<typeof HabitLogSchema>;

/* ───────── Day plans ───────── */
export const DayPlanSchema = z.object({
  ...base, // id === date key
  priorities: z.array(z.object({ id: z.string(), text: z.string(), done: z.boolean().default(false) })).default([]),
  objective: z.string().default(''),
  notes: z.string().default(''),
  review: z
    .object({
      accomplished: z.string().default(''),
      missed: z.string().default(''),
      distractions: z.string().default(''),
      learned: z.string().default(''),
      improve: z.string().default(''),
      bestMoment: z.string().default(''),
      productivity: z.number().min(0).max(10).nullable().optional(),
    })
    .nullable()
    .optional(),
  reviewedAt: z.number().nullable().optional(),
});
export type DayPlan = z.infer<typeof DayPlanSchema>;

/* ───────── Projects (seeded now, full workspace in Phase 3) ───────── */
export const PROJECT_STATUS = ['idea', 'research', 'planning', 'building', 'testing', 'launched', 'paused', 'completed', 'archived'] as const;
export const ProjectSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  tagline: z.string().default(''),
  status: z.enum(PROJECT_STATUS).default('idea'),
  primary: z.boolean().default(false),
  color: z.string().default('#8b7cff'),
  vision: z.string().default(''),
  problem: z.string().default(''),
  solution: z.string().default(''),
  audience: z.string().default(''),
  businessModel: z.string().default(''),
  launchDate: optDate,
  notes: z.string().default(''),
  team: z.array(z.object({ id: z.string(), name: z.string(), role: z.string().default('') })).default([]),
  category: z.string().default(''),
});
export type Project = z.infer<typeof ProjectSchema>;

/* ───────── Academic programs (seeded now, full module in Phase 3) ───────── */
export const ProgramSchema = z.object({
  ...base,
  institution: z.string().trim().min(1),
  campus: z.string().default(''),
  degree: z.string().default(''),
  field: z.string().default(''),
  status: z.enum(['active', 'completed', 'paused', 'planned']).default('active'),
  color: z.string().default('#4f8cff'),
});
export type Program = z.infer<typeof ProgramSchema>;

/* ───────── XP ledger ───────── */
export const XPSchema = z.object({
  ...base,
  source: z.string(),
  refId: z.string(),
  amount: z.number(),
  label: z.string().default(''),
  at: z.number(),
  day: dateKey,
});
export type XPEvent = z.infer<typeof XPSchema>;

/* ───────── Quick capture inbox ───────── */
export const CaptureSchema = z.object({ ...base, text: z.string().trim().min(1).max(5000), processed: z.boolean().default(false) });
export type Capture = z.infer<typeof CaptureSchema>;

/* ───────── Local snapshots ───────── */
export const SnapshotSchema = z.object({ ...base, label: z.string(), json: z.string(), size: z.number() });
export type Snapshot = z.infer<typeof SnapshotSchema>;


/* ═══════════════════════ PHASE 3 (schema v2) ═══════════════════════ */
const optNum = z.number().nullable().optional();
const money = z.number().finite();

/* ───────── Academics ───────── */
export const CourseSchema = z.object({
  ...base,
  programId: z.string().min(1, 'Choose a program'),
  code: z.string().default(''),
  name: z.string().trim().min(1, 'Name is required').max(200),
  semester: z.string().default(''),
  credits: optNum,
  lecturer: z.string().default(''),
  color: z.string().default('#4f8cff'),
  status: z.enum(['active', 'completed', 'upcoming', 'dropped']).default('active'),
  notes: z.string().default(''),
  resources: z.string().default(''),
});
export type Course = z.infer<typeof CourseSchema>;

export const ASSESSMENT_KIND = ['assignment', 'cla', 'exam', 'quiz', 'project', 'lab', 'presentation'] as const;
export const ASSESSMENT_STATUS = ['not_started', 'in_progress', 'submitted', 'graded'] as const;
export const AssignmentSchema = z.object({
  ...base,
  programId: z.string().min(1, 'Choose a program'),
  courseId: z.string().nullable().optional(),
  title: z.string().trim().min(1, 'Title is required').max(300),
  kind: z.enum(ASSESSMENT_KIND).default('assignment'),
  dueDate: optDate,
  dueTime: optTime,
  weight: z.number().min(0).max(100).nullable().optional(),
  status: z.enum(ASSESSMENT_STATUS).default('not_started'),
  estimateH: z.number().min(0).nullable().optional(),
  actualH: z.number().min(0).nullable().optional(),
  link: z.string().default(''),
  score: z.number().min(0).nullable().optional(),
  maxScore: z.number().positive().nullable().optional(),
  notes: z.string().default(''),
});
export type Assignment = z.infer<typeof AssignmentSchema>;

export const StudySessionSchema = z.object({
  ...base,
  date: dateKey,
  programId: z.string().nullable().optional(),
  courseId: z.string().nullable().optional(),
  minutes: z.number().int().min(1, 'At least 1 minute').max(1440),
  topic: z.string().default(''),
  notes: z.string().default(''),
});
export type StudySession = z.infer<typeof StudySessionSchema>;

export const AttendanceSchema = z.object({ ...base, courseId: z.string(), date: dateKey, status: z.enum(['present', 'late', 'absent', 'excused']) });
export type Attendance = z.infer<typeof AttendanceSchema>;

/* ───────── Projects workspace ───────── */
export const PROJECT_ENTRY_KIND = ['milestone', 'meeting', 'decision', 'idea', 'research', 'competitor', 'risk', 'document', 'kpi'] as const;
export const ProjectEntrySchema = z.object({
  ...base,
  projectId: z.string().min(1),
  kind: z.enum(PROJECT_ENTRY_KIND),
  title: z.string().trim().min(1, 'Title is required').max(300),
  body: z.string().default(''),
  date: dateKey,
  endDate: optDate,
  done: z.boolean().default(false),
  status: z.string().default(''), // e.g. risk: open/mitigated, idea: backlog/exploring
  impact: z.enum(['low', 'medium', 'high']).nullable().optional(),
  value: optNum, // kpi value
  url: z.string().default(''),
  people: z.array(z.string()).default([]),
});
export type ProjectEntry = z.infer<typeof ProjectEntrySchema>;

/* ───────── Career & skills ───────── */
export const SKILL_CATEGORY = ['Programming', 'Software development', 'Business', 'Marketing', 'Sales', 'Communication', 'Leadership', 'Finance', 'Design', 'Psychology', 'Entrepreneurship', 'Languages', 'Other'] as const;
export const SkillSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  category: z.enum(SKILL_CATEGORY).default('Other'),
  parentId: z.string().nullable().optional(),
  level: z.number().int().min(0).max(10).default(0),
  target: z.number().int().min(0).max(10).default(5),
  resources: z.string().default(''),
  notes: z.string().default(''),
  milestones: z.array(z.object({ id: z.string(), title: z.string(), done: z.boolean().default(false) })).default([]),
});
export type Skill = z.infer<typeof SkillSchema>;
export const PracticeSchema = z.object({ ...base, skillId: z.string().min(1, 'Choose a skill'), date: dateKey, minutes: z.number().int().min(1).max(1440), notes: z.string().default('') });
export type Practice = z.infer<typeof PracticeSchema>;
export const LearningSchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(300),
  provider: z.string().default(''),
  url: z.string().default(''),
  progress: z.number().min(0).max(100).default(0),
  status: z.enum(['planned', 'in_progress', 'completed', 'dropped']).default('planned'),
  skillIds: z.array(z.string()).default([]),
  notes: z.string().default(''),
});
export type Learning = z.infer<typeof LearningSchema>;
export const PORTFOLIO_KIND = ['project', 'certificate', 'achievement', 'internship', 'work', 'resume', 'milestone'] as const;
export const PortfolioSchema = z.object({
  ...base,
  kind: z.enum(PORTFOLIO_KIND).default('project'),
  title: z.string().trim().min(1, 'Title is required').max(300),
  org: z.string().default(''),
  date: optDate,
  endDate: optDate,
  url: z.string().default(''),
  description: z.string().default(''),
});
export type PortfolioItem = z.infer<typeof PortfolioSchema>;

/* ───────── Fitness ───────── */
export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core', 'Full body', 'Cardio', 'Other'] as const;
export const ExerciseSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  muscle: z.enum(MUSCLES).default('Other'),
  equipment: z.string().default(''),
  media: z.string().default(''),
  notes: z.string().default(''),
});
export type Exercise = z.infer<typeof ExerciseSchema>;
export const ROUTINE_KIND = ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full body', 'Cardio', 'Sport', 'Martial arts', 'Custom'] as const;
export const RoutineItemSchema = z.object({ id: z.string(), exerciseId: z.string(), sets: z.number().int().min(1).max(20).default(3), reps: z.string().default('8-12'), weight: optNum, rest: z.number().int().min(0).default(90), notes: z.string().default('') });
export const RoutineSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  kind: z.enum(ROUTINE_KIND).default('Custom'),
  items: z.array(RoutineItemSchema).default([]),
  notes: z.string().default(''),
});
export type Routine = z.infer<typeof RoutineSchema>;
export const SetSchema = z.object({ id: z.string(), exerciseId: z.string(), weight: z.number().min(0).default(0), reps: z.number().int().min(0).default(0), done: z.boolean().default(true) });
export const WorkoutSchema = z.object({
  ...base,
  date: dateKey,
  name: z.string().trim().min(1).max(120).default('Workout'),
  routineId: z.string().nullable().optional(),
  kind: z.enum(ROUTINE_KIND).default('Custom'),
  durationMin: z.number().int().min(0).nullable().optional(),
  sets: z.array(SetSchema).default([]),
  notes: z.string().default(''),
  completed: z.boolean().default(false),
});
export type Workout = z.infer<typeof WorkoutSchema>;
export const BodyMetricSchema = z.object({
  ...base,
  date: dateKey,
  weight: optNum, bodyFat: optNum, waist: optNum, chest: optNum, arm: optNum, hips: optNum, height: optNum,
  photo: z.string().nullable().optional(),
  notes: z.string().default(''),
});
export type BodyMetric = z.infer<typeof BodyMetricSchema>;
export const MealSchema = z.object({
  ...base,
  date: dateKey,
  meal: z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Pre-workout', 'Post-workout']).default('Snack'),
  name: z.string().trim().min(1, 'What did you eat?').max(200),
  calories: optNum, protein: optNum, carbs: optNum, fat: optNum,
  notes: z.string().default(''),
});
export type Meal = z.infer<typeof MealSchema>;

/* ───────── Health & lifestyle (one check-in per day, id = date) ───────── */
export const LifestyleSchema = z.object({
  ...base,
  sleepHours: z.number().min(0).max(24).nullable().optional(),
  sleepQuality: z.number().int().min(1).max(5).nullable().optional(),
  energy: z.number().int().min(1).max(5).nullable().optional(),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  stress: z.number().int().min(1).max(5).nullable().optional(),
  waterMl: z.number().int().min(0).max(10000).nullable().optional(),
  outdoorMin: z.number().int().min(0).max(1440).nullable().optional(),
  meditationMin: z.number().int().min(0).max(1440).nullable().optional(),
  screenMin: z.number().int().min(0).max(1440).nullable().optional(),
  recovery: z.number().int().min(1).max(5).nullable().optional(),
  wellbeing: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().default(''),
});
export type Lifestyle = z.infer<typeof LifestyleSchema>;

/* ───────── Relationships ───────── */
export const PERSON_CATEGORY = ['friend', 'family', 'important', 'romantic', 'dating', 'crush', 'other'] as const;
export const PERSON_CATEGORY_LABEL: Record<(typeof PERSON_CATEGORY)[number], string> = {
  friend: 'Friends', family: 'Family', important: 'Important people', romantic: 'Romantic', dating: 'Dating', crush: 'Crushes', other: 'Others',
};
export const PersonSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  photo: z.string().nullable().optional(),
  category: z.enum(PERSON_CATEGORY).default('friend'),
  birthday: z.string().regex(/^(\d{4}|--)-\d{2}-\d{2}$/, 'Use the date picker').nullable().optional(),
  howWeMet: z.string().default(''),
  remember: z.string().default(''),
  observations: z.string().default(''),
  giftIdeas: z.array(z.string()).default([]),
  importantDates: z.array(z.object({ id: z.string(), label: z.string(), date: dateKey })).default([]),
  tags,
  // romantic only
  relStatus: z.string().default(''),
  relStart: optDate,
  futurePlans: z.string().default(''),
});
export type Person = z.infer<typeof PersonSchema>;
export const INTERACTION_KIND = ['experience', 'conversation', 'date', 'gift', 'memory', 'milestone', 'reflection'] as const;
export const InteractionSchema = z.object({
  ...base,
  personIds: z.array(z.string()).min(1, 'Pick at least one person'),
  date: dateKey,
  kind: z.enum(INTERACTION_KIND).default('experience'),
  title: z.string().trim().min(1, 'Title is required').max(300),
  notes: z.string().default(''),
});
export type Interaction = z.infer<typeof InteractionSchema>;

/* ───────── Finance ───────── */
export const TX_TYPE = ['expense', 'income', 'saving', 'investment', 'transfer', 'debt_payment'] as const;
export const EXPENSE_CATEGORIES = ['Food', 'Groceries', 'Transport', 'Rent', 'Utilities', 'Shopping', 'Entertainment', 'Health', 'Education', 'Subscriptions', 'Travel', 'Gifts', 'Business', 'Fitness', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Allowance', 'Gift', 'Interest', 'Refund', 'Other'];
export const TransactionSchema = z.object({
  ...base,
  date: dateKey,
  amount: money.positive('Amount must be more than 0'),
  type: z.enum(TX_TYPE).default('expense'),
  category: z.string().default('Other'),
  description: z.string().default(''),
  method: z.string().default(''),
  notes: z.string().default(''),
  accountId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  fundId: z.string().nullable().optional(),
});
export type Transaction = z.infer<typeof TransactionSchema>;
export const BudgetSchema = z.object({ ...base, month: z.string().regex(/^\d{4}-\d{2}$/), category: z.string().min(1), limit: money.min(0) });
export type Budget = z.infer<typeof BudgetSchema>;
export const SubscriptionSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  amount: money.min(0),
  cycle: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
  nextDate: optDate,
  category: z.string().default('Subscriptions'),
  active: z.boolean().default(true),
  notes: z.string().default(''),
});
export type Subscription = z.infer<typeof SubscriptionSchema>;
export const FundSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  target: money.positive('Target must be more than 0'),
  targetDate: optDate,
  color: z.string().default('#3ccf91'),
  notes: z.string().default(''),
});
export type Fund = z.infer<typeof FundSchema>;
export const AccountSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'Name is required').max(120),
  kind: z.enum(['asset', 'liability']).default('asset'),
  type: z.enum(['bank', 'cash', 'wallet', 'investment', 'property', 'loan', 'credit_card', 'other']).default('bank'),
  balance: money,
  principal: z.number().min(0).nullable().optional(), // liabilities: original amount, for repayment progress
  interestRate: z.number().min(0).max(100).nullable().optional(),
  history: z.array(z.object({ date: dateKey, balance: money })).default([]),
  notes: z.string().default(''),
});
export type Account = z.infer<typeof AccountSchema>;


/* ═══════════════════════ PHASE 4 (schema v3) ═══════════════════════ */
/* ───────── Knowledge vault ───────── */
export const NOTE_KIND = ['page', 'idea', 'quote', 'book', 'course', 'research', 'concept', 'snippet', 'insight', 'article', 'link', 'meeting'] as const;
export const NOTE_KIND_LABEL: Record<(typeof NOTE_KIND)[number], string> = {
  page: 'Page', idea: 'Idea', quote: 'Quote', book: 'Book notes', course: 'Course notes', research: 'Research', concept: 'Business concept',
  snippet: 'Code snippet', insight: 'Personal insight', article: 'Article', link: 'Important link', meeting: 'Meeting notes',
};
export const NoteSchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(300),
  body: z.string().default(''),
  kind: z.enum(NOTE_KIND).default('page'),
  parentId: z.string().nullable().optional(),
  tags,
  favorite: z.boolean().default(false),
  url: z.string().default(''),
  source: z.string().default(''),
  icon: z.string().max(8).default(''),
  mediaIds: z.array(z.string()).default([]),
  order: z.number().default(0),
});
export type Note = z.infer<typeof NoteSchema>;

/* ───────── Memories + media ───────── */
export const MEMORY_CATEGORY = ['Moment', 'Travel', 'Birthday', 'University', 'Achievement', 'Event', 'Family', 'Friends', 'Startup', 'Other'] as const;
export const MemorySchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(300),
  date: dateKey,
  description: z.string().default(''),
  category: z.enum(MEMORY_CATEGORY).default('Moment'),
  personIds: z.array(z.string()).default([]),
  location: z.string().default(''),
  album: z.string().default(''),
  tags,
  mediaIds: z.array(z.string()).default([]),
  favorite: z.boolean().default(false),
});
export type Memory = z.infer<typeof MemorySchema>;
/** Media metadata; the Blob itself lives alongside in the same row but is validated separately (Zod can't round-trip Blobs through JSON). */
export const MediaMetaSchema = z.object({
  ...base,
  name: z.string().default('file'),
  type: z.string().default('application/octet-stream'),
  size: z.number().int().min(0),
  kind: z.enum(['image', 'video', 'audio', 'document']),
  thumb: z.string().nullable().optional(),
});
export type MediaMeta = z.infer<typeof MediaMetaSchema>;
export type Media = MediaMeta & { blob: Blob };

/* ───────── RPG long-term missions ───────── */
export const QuestSchema = z.object({
  ...base,
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().default(''),
  cadence: z.enum(['mission', 'monthly']).default('mission'),
  target: z.number().positive().default(1),
  progress: z.number().min(0).default(0),
  unit: z.string().default(''),
  dueDate: optDate,
  status: z.enum(['active', 'completed', 'abandoned']).default('active'),
  reward: z.number().int().min(0).max(5000).default(200),
  goalId: z.string().nullable().optional(),
});
export type Quest = z.infer<typeof QuestSchema>;

/* ───────── ORACLE conversations ───────── */
export const AIMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant', 'local']),
  content: z.string(),
  at: z.number(),
  shared: z.array(z.string()).default([]),
  provider: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
});
export const AIChatSchema = z.object({ ...base, title: z.string().default('Conversation'), messages: z.array(AIMessageSchema).default([]) });
export type AIChat = z.infer<typeof AIChatSchema>;
export type AIMessage = z.infer<typeof AIMessageSchema>;

/* Registry: table name → schema (used for validation on write + import) */
export const SCHEMAS = {
  settings: SettingsSchema,
  tasks: TaskSchema,
  events: EventSchema,
  goals: GoalSchema,
  visions: VisionSchema,
  journal: JournalSchema,
  timeline: TimelineSchema,
  habits: HabitSchema,
  habitLogs: HabitLogSchema,
  dayPlans: DayPlanSchema,
  projects: ProjectSchema,
  programs: ProgramSchema,
  xp: XPSchema,
  captures: CaptureSchema,
  // v2
  courses: CourseSchema,
  assignments: AssignmentSchema,
  studySessions: StudySessionSchema,
  attendance: AttendanceSchema,
  projectEntries: ProjectEntrySchema,
  skills: SkillSchema,
  practice: PracticeSchema,
  learning: LearningSchema,
  portfolio: PortfolioSchema,
  exercises: ExerciseSchema,
  routines: RoutineSchema,
  workouts: WorkoutSchema,
  bodyMetrics: BodyMetricSchema,
  meals: MealSchema,
  lifestyle: LifestyleSchema,
  people: PersonSchema,
  interactions: InteractionSchema,
  transactions: TransactionSchema,
  budgets: BudgetSchema,
  subscriptions: SubscriptionSchema,
  funds: FundSchema,
  accounts: AccountSchema,
  // v3
  notes: NoteSchema,
  memories: MemorySchema,
  quests: QuestSchema,
  aiChats: AIChatSchema,
} as const;
export type TableName = keyof typeof SCHEMAS;
export const DATA_TABLES = Object.keys(SCHEMAS) as TableName[];

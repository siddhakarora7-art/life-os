import { db } from '@/db/db';
import { alive } from '@/db/repo';
import { computeStreak, longestStreak, levelFromXP } from './xp';

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  tier: 'bronze' | 'silver' | 'gold' | 'mythic';
  current: number;
  target: number;
  unlocked: boolean;
}

/** All achievements are derived from stored data — nothing is granted that didn't happen. */
export async function computeAchievements(): Promise<Achievement[]> {
  const [tasks, journal, goals, habitLogs, xp, plans, timeline, projects, workouts, study, practice, skills, assessments] = await Promise.all([
    db.tasks.toArray(), db.journal.toArray(), db.goals.toArray(), db.habitLogs.toArray(), db.xp.toArray(), db.dayPlans.toArray(), db.timeline.toArray(), db.projects.toArray(),
    db.workouts.toArray(), db.studySessions.toArray(), db.practice.toArray(), db.skills.toArray(), db.assignments.toArray(),
  ]);
  const doneWorkouts = alive(workouts).filter((w) => w.completed).length;
  const studyHours = alive(study).reduce((a, s) => a + s.minutes, 0) / 60;
  const progSkills = new Set(alive(skills).filter((s) => s.category === 'Programming' || s.category === 'Software development').map((s) => s.id));
  const progHours = alive(practice).filter((p) => progSkills.has(p.skillId)).reduce((a, p) => a + p.minutes, 0) / 60;
  const submitted = alive(assessments).filter((a) => ['submitted', 'graded'].includes(a.status)).length;
  const doneTasks = alive(tasks).filter((t) => t.status === 'done').length;
  const j = alive(journal).length;
  const goalsDone = alive(goals).filter((g) => g.status === 'completed').length;
  const days = new Set(xp.map((e) => e.day));
  const best = Math.max(longestStreak(days), computeStreak(days));
  const total = xp.reduce((a, e) => a + e.amount, 0);
  const level = levelFromXP(total).level;
  const reviews = plans.filter((p) => p.reviewedAt).length;
  const moments = alive(timeline).length;
  const launched = alive(projects).filter((p) => p.status === 'launched').length;
  const words = alive(journal).reduce((a, e) => a + (e.body.trim() ? e.body.trim().split(/\s+/).length : 0), 0);

  const a = (id: string, title: string, desc: string, tier: Achievement['tier'], current: number, target: number): Achievement => ({ id, title, desc, tier, current: Math.min(current, target), target, unlocked: current >= target });
  return [
    a('task-1', 'First Step', 'Complete your first task', 'bronze', doneTasks, 1),
    a('task-25', 'Momentum', 'Complete 25 tasks', 'silver', doneTasks, 25),
    a('task-100', 'Centurion', 'Complete 100 tasks', 'gold', doneTasks, 100),
    a('task-1000', 'Relentless', 'Complete 1,000 tasks', 'mythic', doneTasks, 1000),
    a('streak-3', 'Spark', 'Be active 3 days in a row', 'bronze', best, 3),
    a('streak-7', 'Week Warrior', 'First 7-day streak', 'silver', best, 7),
    a('streak-30', 'Unbroken', '30-day streak', 'gold', best, 30),
    a('streak-100', 'Inevitable', '100-day streak', 'mythic', best, 100),
    a('journal-1', 'Dear Diary', 'Write your first journal entry', 'bronze', j, 1),
    a('journal-30', 'Reflective Mind', 'Write 30 journal entries', 'silver', j, 30),
    a('words-50k', 'Author', 'Write 50,000 words in your journal', 'gold', words, 50000),
    a('habit-1', 'Ritual', 'Complete a habit', 'bronze', habitLogs.length, 1),
    a('habit-100', 'Creature of Habit', '100 habit check-ins', 'silver', habitLogs.length, 100),
    a('goal-1', 'Goal Getter', 'Achieve your first goal', 'silver', goalsDone, 1),
    a('goal-10', 'Architect', 'Achieve 10 goals', 'gold', goalsDone, 10),
    a('review-1', 'Mirror', 'Complete a daily review', 'bronze', reviews, 1),
    a('review-30', 'Self-Aware', '30 daily reviews', 'gold', reviews, 30),
    a('timeline-10', 'Historian', 'Record 10 life moments', 'silver', moments, 10),
    a('launch-1', 'Founder', 'Mark a project as launched', 'gold', launched, 1),
    a('workout-1', 'First Rep', 'Log your first workout', 'bronze', doneWorkouts, 1),
    a('workout-50', 'Iron Will', 'Complete 50 workouts', 'gold', doneWorkouts, 50),
    a('study-10', 'Scholar', 'Study for 10 hours', 'silver', studyHours, 10),
    a('study-100', 'Deep Work', 'Study for 100 hours', 'gold', studyHours, 100),
    a('code-100', 'Builder', '100 hours of programming practice', 'gold', progHours, 100),
    a('assess-1', 'Submitted', 'Submit your first assessment (an academic milestone)', 'bronze', submitted, 1),
    a('level-5', 'Rising', 'Reach level 5', 'silver', level, 5),
    a('level-10', 'Ascendant', 'Reach level 10', 'gold', level, 10),
    a('level-25', 'Legend', 'Reach level 25', 'mythic', level, 25),
  ];
}

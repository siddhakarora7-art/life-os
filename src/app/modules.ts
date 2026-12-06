import {
  LayoutDashboard, Sun, CalendarDays, SquareCheck, Target, ClockArrowLeft, NotebookPen, GraduationCap, Rocket, Briefcase, Dumbbell,
  HeartPulse, Users, Wallet, Library, Images, ChartColumn, Swords, Sparkles, Settings, Inbox, type LucideIcon,
} from 'lucide-react';

export type ModuleStatus = 'ready' | 'basic' | 'planned';
export interface ModuleDef {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  group: 'Core' | 'Life' | 'Growth' | 'Insight' | 'System';
  status: ModuleStatus;
  phase: number;
  shortcut?: string;
  description: string;
  planned?: string[];
}

/**
 * Module registry — single source of truth for navigation, command palette and routing.
 * Adding a module = add an entry here + a route component in router.tsx.
 */
export const MODULES: ModuleDef[] = [
  { id: 'command', label: 'Command Center', path: '/', icon: LayoutDashboard, group: 'Core', status: 'ready', phase: 2, shortcut: 'G H', description: 'Where you are in life, at a glance' },
  { id: 'my-day', label: 'My Day', path: '/my-day', icon: Sun, group: 'Core', status: 'ready', phase: 2, shortcut: 'G D', description: 'Plan, time-block and review today' },
  { id: 'calendar', label: 'Calendar', path: '/calendar', icon: CalendarDays, group: 'Core', status: 'ready', phase: 2, shortcut: 'G C', description: 'Events, deadlines and time blocks' },
  { id: 'tasks', label: 'Tasks', path: '/tasks', icon: SquareCheck, group: 'Core', status: 'ready', phase: 2, shortcut: 'G T', description: 'Everything you need to do' },
  { id: 'goals', label: 'Goals', path: '/goals', icon: Target, group: 'Core', status: 'ready', phase: 2, shortcut: 'G G', description: 'Vision → yearly → weekly → daily' },
  { id: 'timeline', label: 'Life Timeline', path: '/timeline', icon: ClockArrowLeft, group: 'Core', status: 'ready', phase: 2, description: 'Your personal history' },
  { id: 'journal', label: 'Journal', path: '/journal', icon: NotebookPen, group: 'Core', status: 'ready', phase: 2, shortcut: 'G J', description: 'Private writing and reflection' },
  { id: 'inbox', label: 'Quick Capture', path: '/inbox', icon: Inbox, group: 'Core', status: 'ready', phase: 2, description: 'Inbox for anything, organise later' },
  {
    id: 'academics', label: 'Academics', path: '/academics', icon: GraduationCap, group: 'Life', status: 'ready', phase: 3, description: 'Programs, modules, assignments, exams',
  },
  {
    id: 'projects', label: 'Projects & Startups', path: '/projects', icon: Rocket, group: 'Life', status: 'ready', phase: 3, description: 'Founder workspace',
  },
  { id: 'career', label: 'Career & Skills', path: '/career', icon: Briefcase, group: 'Growth', status: 'ready', phase: 3, description: 'Skills, courses and portfolio', planned: ['Skill tree with proficiency targets', 'Practice sessions & hours invested', 'Course tracker', 'Portfolio: certificates, internships, resumes'] },
  { id: 'fitness', label: 'Fitness & Gym', path: '/fitness', icon: Dumbbell, group: 'Growth', status: 'ready', phase: 3, description: 'Routines, set logging, PRs, nutrition', planned: ['Unlimited routines (PPL, upper/lower, custom)', 'Per-set workout logging', 'Personal records & strength charts', 'Body metrics (optional)', 'Nutrition & water tracking'] },
  { id: 'health', label: 'Health & Lifestyle', path: '/health', icon: HeartPulse, group: 'Growth', status: 'ready', phase: 3, description: 'Sleep, energy, mood, recovery', planned: ['Customisable daily check-in', 'Sleep, energy, mood, stress', 'Weekly and monthly trends'] },
  { id: 'relationships', label: 'Relationships', path: '/relationships', icon: Users, group: 'Life', status: 'ready', phase: 3, description: 'People who matter, privately', planned: ['Friends, family, important people', 'Dating & crushes kept separate from relationships', 'Birthdays & social calendar', 'Shared memories & gift ideas', 'No scoring of people — ever'] },
  { id: 'finance', label: 'Finance', path: '/finance', icon: Wallet, group: 'Life', status: 'ready', phase: 3, description: 'Income, expenses, budgets, net worth', planned: ['Transactions (INR default, configurable)', 'Monthly budget planner', 'Subscriptions & savings goals', 'Net worth & debt tracking'] },
  { id: 'knowledge', label: 'Knowledge Vault', path: '/knowledge', icon: Library, group: 'Insight', status: 'ready', phase: 4, description: 'Your second brain', planned: ['Nested pages with backlinks', 'Markdown, tags, folders, templates', 'Book & course notes, snippets, quotes'] },
  { id: 'memories', label: 'Memories', path: '/memories', icon: Images, group: 'Insight', status: 'ready', phase: 4, description: 'Photos, albums and On This Day', planned: ['Photo, video & audio gallery', 'Albums by event, person, place', 'On This Day'] },
  { id: 'analytics', label: 'Analytics', path: '/analytics', icon: ChartColumn, group: 'Insight', status: 'ready', phase: 4, description: 'Patterns in your own data', planned: ['Weekly / monthly / yearly reports', 'Time allocation', 'Neglected goals & stale projects', 'Cross-module trends'] },
  { id: 'rpg', label: 'Life RPG', path: '/rpg', icon: Swords, group: 'Insight', status: 'ready', phase: 4, description: 'Level, XP, quests, achievements', planned: ['Daily & weekly quests', 'Achievement collection', 'Skill-tree stats'] },
  { id: 'oracle', label: 'ORACLE', path: '/oracle', icon: Sparkles, group: 'Insight', status: 'ready', phase: 4, description: 'Your private AI assistant', planned: ['Provider abstraction (Claude, OpenAI-compatible, local)', 'Per-request consent manifest', 'Local summaries without any AI', 'Clear split between your data and suggestions'] },
  { id: 'settings', label: 'Settings', path: '/settings', icon: Settings, group: 'System', status: 'ready', phase: 1, description: 'Profile, appearance, data & backups' },
];

export const moduleById = (id: string) => MODULES.find((m) => m.id === id);

/** Apply the user's nav customisation (order / hidden) to the registry. */
export function orderedModules(nav?: { order: string[]; hidden: string[] }) {
  const order = nav?.order ?? [];
  const idx = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? 1000 + MODULES.findIndex((m) => m.id === id) : i;
  };
  return [...MODULES].sort((a, b) => idx(a.id) - idx(b.id));
}

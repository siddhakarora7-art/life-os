import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { Shell } from './Shell';
import { RouteError } from './ErrorBoundary';

const CommandCenter = lazy(() => import('@/modules/command/CommandCenter'));
const MyDay = lazy(() => import('@/modules/my-day/MyDay'));
const Calendar = lazy(() => import('@/modules/calendar/Calendar'));
const Tasks = lazy(() => import('@/modules/tasks/Tasks'));
const Goals = lazy(() => import('@/modules/goals/Goals'));
const Timeline = lazy(() => import('@/modules/timeline/Timeline'));
const Journal = lazy(() => import('@/modules/journal/Journal'));
const Inbox = lazy(() => import('@/modules/inbox/Inbox'));
const Projects = lazy(() => import('@/modules/projects/Projects'));
const ProjectDetail = lazy(() => import('@/modules/projects/ProjectDetail'));
const Academics = lazy(() => import('@/modules/academics/Academics'));
const RPG = lazy(() => import('@/modules/rpg/RPG'));
const Analytics = lazy(() => import('@/modules/analytics/Analytics'));
const Settings = lazy(() => import('@/modules/settings/Settings'));
const Career = lazy(() => import('@/modules/career/Career'));
const Fitness = lazy(() => import('@/modules/fitness/Fitness'));
const Health = lazy(() => import('@/modules/health/Health'));
const Relationships = lazy(() => import('@/modules/relationships/Relationships'));
const Finance = lazy(() => import('@/modules/finance/Finance'));
const Knowledge = lazy(() => import('@/modules/knowledge/Knowledge'));
const Memories = lazy(() => import('@/modules/memories/Memories'));
const Oracle = lazy(() => import('@/modules/oracle/Oracle'));

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Shell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <CommandCenter /> },
      { path: 'my-day', element: <MyDay /> },
      { path: 'calendar', element: <Calendar /> },
      { path: 'tasks', element: <Tasks /> },
      { path: 'goals', element: <Goals /> },
      { path: 'timeline', element: <Timeline /> },
      { path: 'journal', element: <Journal /> },
      { path: 'inbox', element: <Inbox /> },
      { path: 'projects', element: <Projects /> },
      { path: 'projects/:id', element: <ProjectDetail /> },
      { path: 'academics', element: <Academics /> },
      { path: 'rpg', element: <RPG /> },
      { path: 'analytics', element: <Analytics /> },
      { path: 'settings', element: <Settings /> },
      { path: 'career', element: <Career /> },
      { path: 'fitness', element: <Fitness /> },
      { path: 'health', element: <Health /> },
      { path: 'relationships', element: <Relationships /> },
      { path: 'finance', element: <Finance /> },
      { path: 'knowledge', element: <Knowledge /> },
      { path: 'memories', element: <Memories /> },
      { path: 'oracle', element: <Oracle /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' });

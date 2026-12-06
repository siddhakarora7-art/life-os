import { addDays, nextDay, type Day } from 'date-fns';
import { dayKey } from './utils';
import type { Task } from '@/db/schema';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Parse a natural date word: today, tomorrow, mon…sun, next friday, 2026-12-10, in 3 days. */
export function parseDateWord(word: string, now = new Date()): string | null {
  const w = word.toLowerCase().trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
  if (w === 'today' || w === 'tod') return dayKey(now);
  if (w === 'tomorrow' || w === 'tmr' || w === 'tom') return dayKey(addDays(now, 1));
  if (w === 'yesterday') return dayKey(addDays(now, -1));
  const inN = w.match(/^in (\d+) days?$/);
  if (inN) return dayKey(addDays(now, +inN[1]));
  const d = w.replace(/^next /, '');
  let idx = DAYS.indexOf(d);
  if (idx === -1) idx = SHORT.indexOf(d);
  if (idx !== -1) return dayKey(nextDay(now, idx as Day));
  return null;
}

/**
 * Quick-add grammar for tasks:
 *   "Pitch deck review tomorrow !high #startup"
 *   → title "Pitch deck review", due tomorrow, priority high, tag startup
 */
export function parseTaskInput(input: string, now = new Date()): Pick<Task, 'title' | 'tags' | 'priority'> & { dueDate: string | null } {
  let text = ` ${input} `;
  const tags: string[] = [];
  text = text.replace(/\s#([\w-]+)/g, (_, t) => {
    tags.push(t);
    return ' ';
  });
  let priority: Task['priority'] = 'none';
  text = text.replace(/\s!(urgent|high|medium|med|low|1|2|3|4)\b/i, (_, p: string) => {
    const map: Record<string, Task['priority']> = { urgent: 'urgent', '1': 'urgent', high: 'high', '2': 'high', medium: 'medium', med: 'medium', '3': 'medium', low: 'low', '4': 'low' };
    priority = map[p.toLowerCase()];
    return ' ';
  });
  let dueDate: string | null = null;
  const pattern = /\s(today|tomorrow|tmr|yesterday|in \d+ days?|(?:next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)|\d{4}-\d{2}-\d{2})(?=\s|$)/i;
  const m = text.match(pattern);
  if (m) {
    dueDate = parseDateWord(m[1], now);
    if (dueDate) text = text.replace(m[0], ' ');
  }
  return { title: text.replace(/\s+/g, ' ').trim(), tags, priority, dueDate };
}

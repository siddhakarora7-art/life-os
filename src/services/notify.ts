import { db } from '@/db/db';
import { occursOn } from './actions';
import { dayKey } from '@/lib/utils';

const KEY = 'lifeos.notified';
const LEAD_MIN = 10;

function seen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}
function remember(s: Set<string>) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...s].slice(-300)));
  } catch {
    /* ignore */
  }
}

/** While the app is open, notify ~10 minutes before timed events/reminders (if permission granted). */
export async function checkReminders(now = new Date()) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const today = dayKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const events = await db.events.filter((e) => !e.deletedAt && !!e.start && e.kind !== 'birthday').toArray();
  const done = seen();
  for (const e of events) {
    if (!occursOn(e.date, e.recurrence, today)) continue;
    const m = +e.start!.slice(0, 2) * 60 + +e.start!.slice(3, 5);
    const key = `${e.id}:${today}`;
    if (m - nowMin <= LEAD_MIN && m - nowMin >= 0 && !done.has(key)) {
      new Notification(e.title, { body: `${e.kind === 'reminder' ? 'Reminder' : 'Starts'} at ${e.start}${e.location ? ' · ' + e.location : ''}`, icon: `${import.meta.env.BASE_URL}icon-192.png`, tag: key });
      done.add(key);
    }
  }
  remember(done);
}

export function startReminderLoop() {
  checkReminders();
  const id = setInterval(checkReminders, 30_000);
  return () => clearInterval(id);
}

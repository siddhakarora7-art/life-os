import { db } from '@/db/db';

export interface SearchHit {
  type: 'task' | 'event' | 'goal' | 'journal' | 'timeline' | 'project' | 'capture' | 'habit' | 'person' | 'assessment' | 'course' | 'skill' | 'exercise' | 'transaction' | 'note' | 'learning' | 'page' | 'memory' | 'quest';
  id: string;
  title: string;
  subtitle?: string;
  href: string;
  score: number;
}

const norm = (s: string) => s.toLowerCase();

function score(q: string, title: string, body = '') {
  const t = norm(title);
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (t.includes(q)) return 60;
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => t.includes(w) || norm(body).includes(w))) return 40;
  if (norm(body).includes(q)) return 25;
  return 0;
}

/** Universal search across all modules. Journal bodies are only searched when unlocked. */
export async function searchAll(query: string, opts: { includeJournalBody: boolean } = { includeJournalBody: true }) {
  const q = norm(query.trim());
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  const push = (h: Omit<SearchHit, 'score'>, s: number) => s > 0 && hits.push({ ...h, score: s });

  const [tasks, events, goals, journal, timeline, projects, captures, habits] = await Promise.all([
    db.tasks.toArray(), db.events.toArray(), db.goals.toArray(), db.journal.toArray(),
    db.timeline.toArray(), db.projects.toArray(), db.captures.toArray(), db.habits.toArray(),
  ]);
  for (const t of tasks) if (!t.deletedAt) push({ type: 'task', id: t.id, title: t.title, subtitle: t.status === 'done' ? 'Completed task' : t.dueDate ? `Due ${t.dueDate}` : 'Task', href: `/tasks?open=${t.id}` }, score(q, t.title, `${t.description} ${t.notes} ${t.tags.join(' ')} ${t.category}`));
  for (const e of events) if (!e.deletedAt) push({ type: 'event', id: e.id, title: e.title, subtitle: `${e.date}${e.start ? ' · ' + e.start : ''}`, href: `/calendar?date=${e.date}&open=${e.id}` }, score(q, e.title, `${e.description} ${e.location}`));
  for (const g of goals) if (!g.deletedAt) push({ type: 'goal', id: g.id, title: g.title, subtitle: `${g.category} goal · ${g.progress}%`, href: `/goals?open=${g.id}` }, score(q, g.title, `${g.description} ${g.why} ${g.notes}`));
  for (const j of journal) if (!j.deletedAt) push({ type: 'journal', id: j.id, title: j.title || `Journal · ${j.date}`, subtitle: j.date, href: `/journal?open=${j.id}` }, score(q, j.title, opts.includeJournalBody && !j.private ? `${j.body} ${j.tags.join(' ')}` : ''));
  for (const t of timeline) if (!t.deletedAt) push({ type: 'timeline', id: t.id, title: t.title, subtitle: `${t.category} · ${t.date}`, href: `/timeline?open=${t.id}` }, score(q, t.title, `${t.description} ${t.people.join(' ')} ${t.location} ${t.tags.join(' ')}`));
  for (const p of projects) if (!p.deletedAt) push({ type: 'project', id: p.id, title: p.name, subtitle: `Project · ${p.status}`, href: `/projects/${p.id}` }, score(q, p.name, `${p.tagline} ${p.vision} ${p.notes}`));
  for (const c of captures) if (!c.deletedAt && !c.processed) push({ type: 'capture', id: c.id, title: c.text.slice(0, 80), subtitle: 'Quick capture', href: `/inbox` }, score(q, c.text));
  for (const h of habits) if (!h.deletedAt) push({ type: 'habit', id: h.id, title: h.name, subtitle: 'Habit', href: `/my-day` }, score(q, h.name));

  const [people, assess, courses, skills, exercises, tx, entries, learning, routines, subs, funds, accounts, portfolio] = await Promise.all([
    db.people.toArray(), db.assignments.toArray(), db.courses.toArray(), db.skills.toArray(), db.exercises.toArray(), db.transactions.toArray(), db.projectEntries.toArray(), db.learning.toArray(), db.routines.toArray(),
    db.subscriptions.toArray(), db.funds.toArray(), db.accounts.toArray(), db.portfolio.toArray(),
  ]);
  for (const x of subs) if (!x.deletedAt) push({ type: 'transaction', id: x.id, title: x.name, subtitle: `Subscription · ${x.amount}/${x.cycle}`, href: '/finance' }, score(q, x.name, `${x.category} ${x.notes}`));
  for (const x of funds) if (!x.deletedAt) push({ type: 'transaction', id: x.id, title: x.name, subtitle: 'Savings goal', href: '/finance' }, score(q, x.name, x.notes));
  for (const x of accounts) if (!x.deletedAt) push({ type: 'transaction', id: x.id, title: x.name, subtitle: `Account · ${x.type}`, href: '/finance' }, score(q, x.name, x.notes));
  for (const x of portfolio) if (!x.deletedAt) push({ type: 'learning', id: x.id, title: x.title, subtitle: `Portfolio · ${x.kind}`, href: '/career' }, score(q, x.title, `${x.org} ${x.description}`));
  for (const p of people) if (!p.deletedAt) push({ type: 'person', id: p.id, title: p.name, subtitle: `Person · ${p.category}`, href: `/relationships?open=${p.id}` }, score(q, p.name, `${p.tags.join(' ')} ${p.howWeMet} ${p.remember}`));
  for (const a of assess) if (!a.deletedAt) push({ type: 'assessment', id: a.id, title: a.title, subtitle: `${a.kind === 'cla' ? 'CLA' : a.kind}${a.dueDate ? ' · due ' + a.dueDate : ''}`, href: '/academics' }, score(q, a.title, a.notes));
  for (const c of courses) if (!c.deletedAt) push({ type: 'course', id: c.id, title: c.name, subtitle: `Module${c.code ? ' · ' + c.code : ''}`, href: '/academics' }, score(q, `${c.code} ${c.name}`, `${c.lecturer} ${c.notes}`));
  for (const k of skills) if (!k.deletedAt) push({ type: 'skill', id: k.id, title: k.name, subtitle: `Skill · ${k.level}/${k.target}`, href: '/career' }, score(q, k.name, k.notes));
  for (const l of learning) if (!l.deletedAt) push({ type: 'learning', id: l.id, title: l.title, subtitle: `Course · ${l.progress}%`, href: '/career' }, score(q, l.title, `${l.provider} ${l.notes}`));
  for (const e of exercises) if (!e.deletedAt) push({ type: 'exercise', id: e.id, title: e.name, subtitle: `Exercise · ${e.muscle}`, href: '/fitness' }, score(q, e.name, e.notes));
  for (const r of routines) if (!r.deletedAt) push({ type: 'exercise', id: r.id, title: r.name, subtitle: 'Routine', href: '/fitness' }, score(q, r.name, r.notes));
  for (const t of tx) if (!t.deletedAt) push({ type: 'transaction', id: t.id, title: t.description || t.category, subtitle: `${t.type} · ${t.amount} · ${t.date}`, href: '/finance' }, score(q, t.description, `${t.category} ${t.notes} ${t.method}`));
  for (const e of entries) if (!e.deletedAt) push({ type: 'note', id: e.id, title: e.title, subtitle: `Project ${e.kind} · ${e.date}`, href: `/projects/${e.projectId}` }, score(q, e.title, e.body));

  const [notes, memories, quests] = await Promise.all([db.notes.toArray(), db.memories.toArray(), db.quests.toArray()]);
  for (const n of notes) if (!n.deletedAt) push({ type: 'page', id: n.id, title: `${n.icon ? n.icon + ' ' : ''}${n.title}`, subtitle: `Knowledge · ${n.kind}`, href: `/knowledge?open=${n.id}` }, score(q, n.title, `${n.body} ${n.tags.join(' ')} ${n.source}`));
  for (const m of memories) if (!m.deletedAt) push({ type: 'memory', id: m.id, title: m.title, subtitle: `Memory · ${m.date}`, href: '/memories' }, score(q, m.title, `${m.description} ${m.location} ${m.album} ${m.tags.join(' ')}`));
  for (const x of quests) if (!x.deletedAt) push({ type: 'quest', id: x.id, title: x.title, subtitle: `Mission · ${x.progress}/${x.target}`, href: '/rpg' }, score(q, x.title, x.description));

  return hits.sort((a, b) => b.score - a.score).slice(0, 30);
}

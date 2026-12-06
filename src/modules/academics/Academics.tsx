import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { differenceInCalendarDays, format, parseISO, startOfWeek, subWeeks } from 'date-fns';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GraduationCap, Plus, Pencil, BookOpen, ClipboardList, Timer, CalendarCheck, Clock, Trophy, Play, Square, LayoutDashboard } from 'lucide-react';
import { repo } from '@/db/repo';
import { ASSESSMENT_KIND, ASSESSMENT_STATUS, type Assignment, type Attendance, type Course, type Program, type StudySession } from '@/db/schema';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Progress, Segmented, Select, fadeUp, stagger } from '@/design/ui';
import { DataTable, EntityModal, StatTile, chartAxis, chartTip, useRows, type EditState, type FieldDef } from '@/design/records';
import { award, revoke } from '@/services/xp';
import { useToday } from '@/hooks';
import { cn, dayKey, minutesToLabel } from '@/lib/utils';
import { toast } from 'sonner';

type Tab = 'overview' | 'modules' | 'assessments' | 'study' | 'attendance';
const STATUS_COLOR: Record<string, string> = { not_started: 'var(--fg-subtle)', in_progress: 'var(--info)', submitted: 'var(--accent)', graded: 'var(--success)' };
export const pct = (a: Assignment) => (a.score != null && a.maxScore ? (a.score / a.maxScore) * 100 : null);

/** Weighted grade from graded assessments; null when nothing is graded. */
export function weightedGrade(list: Assignment[]) {
  const graded = list.filter((a) => pct(a) != null);
  if (!graded.length) return null;
  const w = graded.reduce((s, a) => s + (a.weight ?? 1), 0);
  return graded.reduce((s, a) => s + pct(a)! * (a.weight ?? 1), 0) / w;
}

const programFields: FieldDef[] = [
  { key: 'institution', label: 'Institution', type: 'text', required: true, span: 2 },
  { key: 'campus', label: 'Campus', type: 'text' },
  { key: 'degree', label: 'Degree', type: 'text' },
  { key: 'field', label: 'Field of study', type: 'text', span: 2 },
  { key: 'status', label: 'Status', type: 'select', options: ['active', 'planned', 'paused', 'completed'], required: true },
  { key: 'color', label: 'Colour', type: 'color', span: 2 },
];
const courseFields: FieldDef[] = [
  { key: 'name', label: 'Module / subject', type: 'text', required: true, span: 2 },
  { key: 'code', label: 'Code', type: 'text', placeholder: 'e.g. COMP101' },
  { key: 'programId', label: 'Program', type: 'ref', required: true, ref: { table: 'programs', label: (r) => `${r.institution} · ${r.degree}`, none: 'Choose…' } },
  { key: 'semester', label: 'Semester', type: 'text', placeholder: 'e.g. Year 1 · Sem 2' },
  { key: 'credits', label: 'Credits', type: 'number', min: 0 },
  { key: 'lecturer', label: 'Lecturer', type: 'text' },
  { key: 'status', label: 'Status', type: 'select', options: ['active', 'upcoming', 'completed', 'dropped'], required: true },
  { key: 'color', label: 'Colour', type: 'color' },
  { key: 'resources', label: 'Resources & links', type: 'textarea' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
const assessmentFields: FieldDef[] = [
  { key: 'title', label: 'Title', type: 'text', required: true, span: 2 },
  { key: 'kind', label: 'Type', type: 'select', options: ASSESSMENT_KIND.map((k) => ({ value: k, label: k === 'cla' ? 'CLA' : k[0].toUpperCase() + k.slice(1) })), required: true },
  { key: 'programId', label: 'Program', type: 'ref', required: true, ref: { table: 'programs', label: (r) => `${r.institution} · ${r.degree}`, none: 'Choose…' } },
  { key: 'courseId', label: 'Module', type: 'ref', ref: { table: 'courses', label: (r) => (r.code ? `${r.code} · ` : '') + r.name } },
  { key: 'status', label: 'Status', type: 'select', options: ASSESSMENT_STATUS, required: true },
  { key: 'dueDate', label: 'Due date', type: 'date' },
  { key: 'dueTime', label: 'Due time', type: 'time' },
  { key: 'weight', label: 'Weightage (%)', type: 'number', min: 0, max: 100 },
  { key: 'estimateH', label: 'Estimated hours', type: 'number', min: 0 },
  { key: 'actualH', label: 'Actual hours', type: 'number', min: 0 },
  { key: 'score', label: 'Score', type: 'number', min: 0, hint: 'Fill in once graded' },
  { key: 'maxScore', label: 'Out of', type: 'number', min: 0 },
  { key: 'link', label: 'Submission link', type: 'url', span: 2 },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

export default function Academics() {
  const programs = useRows<Program>('programs');
  const courses = useRows<Course>('courses');
  const assessments = useRows<Assignment>('assignments');
  const sessions = useRows<StudySession>('studySessions', undefined, (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const attendance = useRows<Attendance>('attendance');
  const [pid, setPid] = useState<string>('all');
  const [tab, setTab] = useState<Tab>('overview');
  const [editProgram, setEditProgram] = useState<EditState>(null);
  const [editCourse, setEditCourse] = useState<EditState>(null);
  const [editAssess, setEditAssess] = useState<EditState>(null);

  const inP = <T extends { programId?: string | null }>(r: T) => pid === 'all' || r.programId === pid;
  const pCourses = (courses ?? []).filter(inP);
  const courseIds = new Set(pCourses.map((c) => c.id));
  const pAssess = (assessments ?? []).filter(inP);
  const pSessions = (sessions ?? []).filter((s) => pid === 'all' || s.programId === pid || (s.courseId && courseIds.has(s.courseId)));
  const pAttendance = (attendance ?? []).filter((a) => pid === 'all' || courseIds.has(a.courseId));
  const program = programs?.find((p) => p.id === pid);
  const defaults = pid !== 'all' ? { programId: pid } : {};

  return (
    <>
      <PageHeader eyebrow="Life" title="Academics" icon={GraduationCap} description={program ? `${program.degree} ${program.field} · ${program.institution}` : 'All programs'}
        actions={
          <>
            {program && <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setEditProgram(program)}>Edit program</Button>}
            <Button variant="ghost" size="sm" icon={Plus} onClick={() => setEditProgram('new')}>Program</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditAssess('new')}>Assessment</Button>
          </>
        } />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[{ id: 'all', label: 'All programs', color: 'var(--accent)' }, ...(programs ?? []).map((p) => ({ id: p.id, label: p.institution.replace('University of ', 'UoL ').replace(/,.*$/, ''), color: p.color }))].map((p) => (
            <button key={p.id} onClick={() => setPid(p.id)} className={cn('flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] transition-colors', pid === p.id ? 'border-line-strong bg-s3 text-fg' : 'border-line text-muted hover:border-line-strong')}>
              <span className="h-2 w-2 rounded-full" style={{ background: p.color }} /> {p.label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <Segmented layoutId="acad-tab" value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview', icon: LayoutDashboard }, { value: 'modules', label: 'Modules', icon: BookOpen }, { value: 'assessments', label: 'Assessments', icon: ClipboardList }, { value: 'study', label: 'Study', icon: Timer }, { value: 'attendance', label: 'Attendance', icon: CalendarCheck }]} />
      </div>

      {tab === 'overview' && <Overview courses={pCourses} assess={pAssess} sessions={pSessions} attendance={pAttendance} onAssess={setEditAssess} />}
      {tab === 'modules' && <Modules courses={pCourses} assess={pAssess} sessions={pSessions} attendance={pAttendance} onEdit={setEditCourse} />}
      {tab === 'assessments' && <Assessments rows={pAssess} courses={courses ?? []} onEdit={setEditAssess} />}
      {tab === 'study' && <Study sessions={pSessions} courses={pCourses} programId={pid !== 'all' ? pid : programs?.[0]?.id} />}
      {tab === 'attendance' && <AttendanceView courses={pCourses} attendance={pAttendance} />}

      <EntityModal state={editProgram} onClose={() => setEditProgram(null)} title="program" noun="program" table="programs" fields={programFields} />
      <EntityModal state={editCourse} onClose={() => setEditCourse(null)} title="module" noun="module" table="courses" fields={courseFields} defaults={defaults} />
      <EntityModal state={editAssess} onClose={() => setEditAssess(null)} title="assessment" noun="assessment" table="assignments" fields={assessmentFields} defaults={{ ...defaults, ...(programs?.length === 1 ? { programId: programs[0].id } : {}) }}
        afterSave={async (row) => {
          if (row.status === 'submitted' || row.status === 'graded') await award('task', `assess:${row.id}`, `Submitted: ${row.title}`);
          else await revoke('task', `assess:${row.id}`);
        }} />
    </>
  );
}

function Overview({ courses, assess, sessions, attendance, onAssess }: { courses: Course[]; assess: Assignment[]; sessions: StudySession[]; attendance: Attendance[]; onAssess: (a: Assignment) => void }) {
  const today = useToday();
  const totalMin = sessions.reduce((s, x) => s + x.minutes, 0);
  const weekStart = dayKey(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const weekMin = sessions.filter((s) => s.date >= weekStart).reduce((s, x) => s + x.minutes, 0);
  const done = assess.filter((a) => ['submitted', 'graded'].includes(a.status)).length;
  const upcoming = assess.filter((a) => a.dueDate && a.dueDate >= today && !['submitted', 'graded'].includes(a.status)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const exams = upcoming.filter((a) => ['exam', 'cla', 'quiz'].includes(a.kind));
  const grade = weightedGrade(assess);
  const att = attendance.length ? Math.round((attendance.filter((a) => a.status !== 'absent').length / attendance.length) * 100) : null;
  const weeks = useMemo(() => Array.from({ length: 10 }, (_, i) => {
    const s = startOfWeek(subWeeks(new Date(), 9 - i), { weekStartsOn: 1 });
    const k = dayKey(s);
    const e = dayKey(startOfWeek(subWeeks(new Date(), 8 - i), { weekStartsOn: 1 }));
    return { label: format(s, 'd MMM'), hours: +(sessions.filter((x) => x.date >= k && x.date < e).reduce((a, x) => a + x.minutes, 0) / 60).toFixed(1) };
  }), [sessions]);
  const perCourse = courses.map((c) => ({ name: c.code || c.name.slice(0, 14), grade: weightedGrade(assess.filter((a) => a.courseId === c.id)), color: c.color })).filter((c) => c.grade != null).map((c) => ({ ...c, grade: Math.round(c.grade!) }));

  return (
    <motion.div initial="hidden" animate="show" variants={stagger()} className="space-y-4">
      <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="Studied this week" value={minutesToLabel(weekMin) === '—' ? '0m' : minutesToLabel(weekMin)} sub={`${minutesToLabel(totalMin)} total`} icon={Clock} />
        <StatTile label="Assessments done" value={`${done}/${assess.length}`} icon={ClipboardList} />
        <StatTile label="Next exam / CLA" value={exams[0] ? `${differenceInCalendarDays(parseISO(exams[0].dueDate!), new Date())}d` : '—'} sub={exams[0]?.title ?? 'None scheduled'} icon={CalendarCheck} tone={exams[0] && differenceInCalendarDays(parseISO(exams[0].dueDate!), new Date()) < 7 ? 'warn' : undefined} />
        <StatTile label="Weighted grade" value={grade != null ? `${grade.toFixed(1)}%` : '—'} sub={grade != null ? 'From graded work' : 'No grades recorded yet'} icon={Trophy} />
        <StatTile label="Attendance" value={att != null ? `${att}%` : '—'} sub={att != null ? `${attendance.length} class${attendance.length === 1 ? '' : 'es'} logged` : 'Not logged yet'} icon={CalendarCheck} tone={att != null && att < 75 ? 'warn' : undefined} />
      </motion.div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <motion.div variants={fadeUp} className="lg:col-span-2">
          <Card title="Study hours per week" icon={Timer}>
            {!totalMin ? <EmptyState icon={Timer} title="No study sessions logged" body="Use the Study tab: start the timer or log a session." /> : (
              <div className="h-[210px]"><ResponsiveContainer><BarChart data={weeks}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" {...chartAxis} /><YAxis width={28} {...chartAxis} /><Tooltip {...chartTip} /><Bar dataKey="hours" name="Hours" fill="var(--accent)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
            )}
          </Card>
        </motion.div>
        <motion.div variants={fadeUp}>
          <Card title="Upcoming" icon={CalendarCheck}>
            {!upcoming.length ? <EmptyState icon={CalendarCheck} title="Nothing due" /> : upcoming.slice(0, 7).map((a) => {
              const d = differenceInCalendarDays(parseISO(a.dueDate!), new Date());
              return (
                <button key={a.id} onClick={() => onAssess(a)} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-[13px] hover:bg-s2">
                  <Badge>{a.kind === 'cla' ? 'CLA' : a.kind}</Badge>
                  <span className="flex-1 truncate">{a.title}</span>
                  <Badge color={d <= 2 ? 'var(--danger)' : d <= 7 ? 'var(--warning)' : undefined}>{d === 0 ? 'Today' : `${d}d`}</Badge>
                </button>
              );
            })}
          </Card>
        </motion.div>
      </div>
      <motion.div variants={fadeUp}>
        <Card title="Subject-wise performance" icon={Trophy}>
          {!perCourse.length ? <EmptyState icon={Trophy} title="No graded work yet" body="Add a score to an assessment and module performance shows up here." /> : (
            <div className="h-[200px]"><ResponsiveContainer><BarChart data={perCourse}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="name" {...chartAxis} /><YAxis domain={[0, 100]} width={28} {...chartAxis} /><Tooltip {...chartTip} /><Bar dataKey="grade" name="Grade %" fill="var(--accent-2)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
          )}
        </Card>
      </motion.div>
    </motion.div>
  );
}

function Modules({ courses, assess, sessions, attendance, onEdit }: { courses: Course[]; assess: Assignment[]; sessions: StudySession[]; attendance: Attendance[]; onEdit: (c: EditState) => void }) {
  const today = useToday();
  const mark = async (courseId: string, status: Attendance['status']) => {
    const existing = attendance.find((a) => a.courseId === courseId && a.date === today);
    if (existing) await repo('attendance').update(existing.id, { status });
    else await repo('attendance').create({ courseId, date: today, status });
    toast.success(`Marked ${status} for today`);
  };
  return (
    <>
      <div className="mb-3 flex justify-end"><Button icon={Plus} onClick={() => onEdit('new')}>Add module</Button></div>
      {!courses.length ? <div className="card"><EmptyState icon={BookOpen} title="No modules yet" body="Add the subjects you're taking this semester." action={<Button variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add module</Button>} /></div> : (
        <motion.div initial="hidden" animate="show" variants={stagger()} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {courses.map((c) => {
            const a = assess.filter((x) => x.courseId === c.id);
            const g = weightedGrade(a);
            const mins = sessions.filter((s) => s.courseId === c.id).reduce((s, x) => s + x.minutes, 0);
            const att = attendance.filter((x) => x.courseId === c.id);
            const todays = att.find((x) => x.date === today);
            const attPct = att.length ? Math.round((att.filter((x) => x.status !== 'absent').length / att.length) * 100) : null;
            return (
              <motion.div key={c.id} variants={fadeUp} className="card relative overflow-hidden p-4">
                <div className="absolute top-0 left-0 h-full w-1" style={{ background: c.color }} />
                <div className="mb-3 flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    {c.code && <div className="text-[11px] font-semibold tracking-wider text-subtle">{c.code}</div>}
                    <div className="text-[15px] font-semibold">{c.name}</div>
                    <div className="text-[12px] text-subtle">{[c.semester, c.lecturer, c.credits ? `${c.credits} credits` : ''].filter(Boolean).join(' · ') || ' '}</div>
                  </div>
                  {c.status !== 'active' && <Badge>{c.status}</Badge>}
                  <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => onEdit(c)} aria-label="Edit module" />
                </div>
                <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-md bg-s2 p-2"><div className="eyebrow">Grade</div><div className="num text-[14px] font-semibold">{g != null ? `${Math.round(g)}%` : '—'}</div></div>
                  <div className="rounded-md bg-s2 p-2"><div className="eyebrow">Studied</div><div className="num text-[14px] font-semibold">{mins ? minutesToLabel(mins) : '—'}</div></div>
                  <div className="rounded-md bg-s2 p-2"><div className="eyebrow">Attend.</div><div className="num text-[14px] font-semibold">{attPct != null ? `${attPct}%` : '—'}</div></div>
                </div>
                <div className="flex items-center gap-1 text-[11.5px]">
                  <span className="mr-1 text-subtle">Today:</span>
                  {(['present', 'late', 'absent'] as const).map((s) => (
                    <button key={s} onClick={() => mark(c.id, s)} className={cn('rounded-md border px-2 py-1 capitalize transition-colors', todays?.status === s ? 'border-transparent bg-accent/20 text-fg' : 'border-line text-muted hover:border-line-strong')}>{s}</button>
                  ))}
                  <span className="ml-auto text-subtle">{a.filter((x) => !['submitted', 'graded'].includes(x.status)).length} open</span>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </>
  );
}

function Assessments({ rows, courses, onEdit }: { rows: Assignment[]; courses: Course[]; onEdit: (a: EditState) => void }) {
  const [status, setStatus] = useState('open');
  const cmap = Object.fromEntries(courses.map((c) => [c.id, c]));
  const list = rows.filter((a) => status === 'all' || (status === 'open' ? !['submitted', 'graded'].includes(a.status) : a.status === status)).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const today = dayKey();
  return (
    <Card title="Assessment tracker" icon={ClipboardList} action={
      <div className="flex gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" aria-label="Status filter">
          <option value="open">Open</option><option value="all">All</option>{ASSESSMENT_STATUS.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
        </Select>
        <Button size="sm" variant="primary" icon={Plus} onClick={() => onEdit('new')}>Add</Button>
      </div>
    }>
      <DataTable rows={list} icon={ClipboardList} empty="No assessments here" onOpen={onEdit} columns={[
        { label: 'Assessment', render: (a) => <div><div className="font-medium">{a.title}</div><div className="text-[11.5px] text-subtle">{a.kind === 'cla' ? 'CLA' : a.kind}{a.courseId && cmap[a.courseId] ? ` · ${cmap[a.courseId].code || cmap[a.courseId].name}` : ''}</div></div> },
        { label: 'Due', render: (a) => a.dueDate ? <span className={cn('num', a.dueDate < today && !['submitted', 'graded'].includes(a.status) && 'text-danger')}>{format(parseISO(a.dueDate), 'd MMM')}{a.dueTime ? ` ${a.dueTime}` : ''}</span> : '—' },
        { label: 'Weight', render: (a) => (a.weight != null ? `${a.weight}%` : '—'), hideMobile: true },
        { label: 'Hours', render: (a) => `${a.actualH ?? 0}${a.estimateH ? ` / ${a.estimateH}` : ''}h`, hideMobile: true },
        {
          label: 'Status', render: (a) => (
            <select value={a.status} onClick={(e) => e.stopPropagation()} onChange={async (e) => {
              const s = e.target.value as Assignment['status'];
              await repo('assignments').update(a.id, { status: s });
              if (s === 'submitted' || s === 'graded') await award('task', `assess:${a.id}`, `Submitted: ${a.title}`);
              else await revoke('task', `assess:${a.id}`);
            }} className="rounded-md border border-line bg-s2 px-1.5 py-1 text-[12px]" style={{ color: STATUS_COLOR[a.status] }} aria-label="Status">
              {ASSESSMENT_STATUS.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
            </select>
          ),
        },
        { label: 'Score', render: (a) => (pct(a) != null ? <span className="num">{a.score}/{a.maxScore} <span className="text-subtle">({Math.round(pct(a)!)}%)</span></span> : '—') },
      ]} />
    </Card>
  );
}

function Study({ sessions, courses, programId }: { sessions: StudySession[]; courses: Course[]; programId?: string }) {
  const [courseId, setCourseId] = useState('');
  const [minutes, setMinutes] = useState('');
  const [topic, setTopic] = useState('');
  const [running, setRunning] = useState<number | null>(() => { try { return Number(localStorage.getItem('lifeos.studyTimer')) || null; } catch { return null; } });
  const [, tick] = useState(0);
  const iv = useRef<number>(0);
  useEffect(() => {
    if (!running) return;
    iv.current = window.setInterval(() => tick((t) => t + 1), 1000);
    return () => clearInterval(iv.current);
  }, [running]);
  const elapsed = running ? Math.floor((Date.now() - running) / 1000) : 0;
  const log = async (mins: number) => {
    if (!mins || mins < 1) return toast.error('Enter at least 1 minute');
    const c = courses.find((x) => x.id === courseId);
    const s = await repo('studySessions').create({ date: dayKey(), minutes: Math.round(mins), topic, courseId: courseId || null, programId: c?.programId ?? programId ?? null });
    await award('study', s.id, `Study: ${topic || c?.name || 'session'}`);
    setMinutes(''); setTopic('');
    toast.success(`Logged ${minutesToLabel(Math.round(mins))} of study`);
  };
  const toggle = async () => {
    if (running) {
      const mins = Math.max(1, Math.round((Date.now() - running) / 60000));
      setRunning(null);
      try { localStorage.removeItem('lifeos.studyTimer'); } catch { /* ignore */ }
      await log(mins);
    } else {
      const t = Date.now();
      setRunning(t);
      try { localStorage.setItem('lifeos.studyTimer', String(t)); } catch { /* ignore */ }
    }
  };
  const cmap = Object.fromEntries(courses.map((c) => [c.id, c]));
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_1fr]">
      <Card title="Log study" icon={Timer}>
        <div className="space-y-3">
          <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label="Module"><option value="">General / no module</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}</Select>
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topic (optional)" />
          <div className="flex items-center gap-3 rounded-lg border border-line bg-s2 p-3">
            <div className="num flex-1 text-[28px] font-semibold tracking-tight">{String(Math.floor(elapsed / 3600)).padStart(2, '0')}:{String(Math.floor((elapsed % 3600) / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}</div>
            <Button variant={running ? 'danger' : 'primary'} icon={running ? Square : Play} onClick={toggle}>{running ? 'Stop & log' : 'Start timer'}</Button>
          </div>
          <div className="flex gap-2">
            <Input type="number" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="…or enter minutes" />
            <Button onClick={() => log(Number(minutes))}>Log</Button>
          </div>
        </div>
      </Card>
      <Card title="Sessions" icon={Clock}>
        <DataTable rows={sessions.slice(0, 60)} icon={Clock} empty="No study sessions yet" columns={[
          { label: 'Date', render: (s) => <span className="num">{format(parseISO(s.date), 'EEE d MMM')}</span> },
          { label: 'Module', render: (s) => (s.courseId && cmap[s.courseId] ? cmap[s.courseId].name : <span className="text-subtle">General</span>) },
          { label: 'Topic', render: (s) => s.topic || '—', hideMobile: true },
          { label: 'Time', render: (s) => <span className="num">{minutesToLabel(s.minutes)}</span> },
          { label: '', render: (s) => <button className="text-[11.5px] text-subtle hover:text-danger" onClick={async () => { await repo('studySessions').remove(s.id); await revoke('study', s.id); }}>Remove</button> },
        ]} />
      </Card>
    </div>
  );
}

function AttendanceView({ courses, attendance }: { courses: Course[]; attendance: Attendance[] }) {
  const [date, setDate] = useState(dayKey());
  const set = async (courseId: string, status: Attendance['status'] | null) => {
    const ex = attendance.find((a) => a.courseId === courseId && a.date === date);
    if (!status) { if (ex) await repo('attendance').purge(ex.id); return; }
    if (ex) await repo('attendance').update(ex.id, { status });
    else await repo('attendance').create({ courseId, date, status });
  };
  if (!courses.length) return <div className="card"><EmptyState icon={CalendarCheck} title="Add modules first" body="Attendance is tracked per module." /></div>;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card title="Mark attendance" icon={CalendarCheck} action={<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 w-auto py-1 text-[12.5px]" />}>
        {courses.map((c) => {
          const cur = attendance.find((a) => a.courseId === c.id && a.date === date)?.status;
          return (
            <div key={c.id} className="flex items-center gap-2 border-b border-line py-2 last:border-0">
              <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
              <span className="flex-1 truncate text-[13.5px]">{c.name}</span>
              {(['present', 'late', 'absent', 'excused'] as const).map((s) => (
                <button key={s} onClick={() => set(c.id, cur === s ? null : s)} className={cn('rounded-md border px-2 py-1 text-[11.5px] capitalize', cur === s ? 'border-transparent bg-accent/20 text-fg' : 'border-line text-subtle hover:border-line-strong')}>{s}</button>
              ))}
            </div>
          );
        })}
      </Card>
      <Card title="Attendance statistics" icon={CalendarCheck}>
        {courses.map((c) => {
          const a = attendance.filter((x) => x.courseId === c.id);
          const p = a.length ? (a.filter((x) => x.status !== 'absent').length / a.length) * 100 : 0;
          return (
            <div key={c.id} className="mb-3">
              <div className="mb-1 flex justify-between text-[12.5px]"><span>{c.name}</span><span className="num text-subtle">{a.length ? `${Math.round(p)}% · ${a.filter((x) => x.status === 'absent').length} missed of ${a.length}` : 'Not logged'}</span></div>
              <Progress value={p} height={5} color={p < 75 && a.length ? 'var(--warning)' : c.color} />
            </div>
          );
        })}
      </Card>
    </div>
  );
}

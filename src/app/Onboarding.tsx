import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, ChevronLeft, Check } from 'lucide-react';
import { db } from '@/db/db';
import { repos, alive } from '@/db/repo';
import { PROJECT_STATUS, type Settings } from '@/db/schema';
import { saveSettings } from '@/hooks';
import { Button, Field, Input, Select, ease } from '@/design/ui';
import { ageFrom, cn } from '@/lib/utils';
import { Particles } from './Particles';

export const ACCENTS = [
  { name: 'Violet', a: '#8b7cff', b: '#4f8cff' },
  { name: 'Electric blue', a: '#4f8cff', b: '#22d3ee' },
  { name: 'Cyan', a: '#22d3ee', b: '#4f8cff' },
  { name: 'Emerald', a: '#34d399', b: '#22d3ee' },
  { name: 'Amber', a: '#f5b44a', b: '#ff7a59' },
  { name: 'Rose', a: '#fb7185', b: '#8b7cff' },
];

const STARTER_HABITS = ['Gym', 'Read', 'Journal', 'Plan tomorrow', 'Sleep before 1 AM'];

export function Onboarding({ settings: s }: { settings: Settings }) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(n);
  };
  const steps = [Welcome, You, Studies, Projects, Rhythm, Look, Done];
  const Step = steps[step];
  return (
    <div className="ambient relative flex min-h-dvh items-center justify-center overflow-hidden p-4">
      {!s.reduceMotion && <Particles />}
      <div className="relative z-10 w-full max-w-lg">
        {step > 0 && step < steps.length - 1 && (
          <div className="mb-5 flex gap-1.5">
            {steps.slice(1, -1).map((_, i) => (
              <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-s3">
                <motion.div className="h-full accent-gradient" initial={false} animate={{ width: i < step ? '100%' : '0%' }} transition={{ duration: 0.4, ease }} />
              </div>
            ))}
          </div>
        )}
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            initial={{ opacity: 0, x: dir * 30, filter: 'blur(6px)' }}
            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, x: dir * -30, filter: 'blur(6px)' }}
            transition={{ duration: 0.35, ease }}
          >
            <Step s={s} next={() => go(step + 1)} back={() => go(step - 1)} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

type StepProps = { s: Settings; next: () => void; back: () => void };

function Nav({ back, next, label = 'Continue', skip }: { back?: () => void; next: () => void; label?: string; skip?: boolean }) {
  return (
    <div className="mt-7 flex items-center gap-2">
      {back && <Button variant="ghost" icon={ChevronLeft} onClick={back}>Back</Button>}
      <div className="flex-1" />
      {skip && <Button variant="ghost" onClick={next}>Skip</Button>}
      <Button variant="primary" onClick={next}>
        {label} <ArrowRight size={15} />
      </Button>
    </div>
  );
}

function H({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="mb-6">
      <div className="eyebrow mb-2">{eyebrow}</div>
      <h2 className="text-[26px] font-semibold tracking-[-0.02em]">{title}</h2>
      {body && <p className="mt-2 text-[14px] leading-relaxed text-muted">{body}</p>}
    </div>
  );
}

function Welcome({ next }: StepProps) {
  return (
    <div className="text-center">
      <motion.div
        className="mx-auto mb-8 grid h-20 w-20 place-items-center rounded-[22px] accent-gradient shadow-[0_0_80px_-10px_var(--accent)]"
        initial={{ scale: 0.6, rotate: -20, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 160, damping: 14 }}
      >
        <motion.div className="h-7 w-7 rounded-full bg-white" animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 2.4 }} />
      </motion.div>
      <motion.h1 className="text-gradient text-[44px] font-bold tracking-[0.12em]" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
        LIFE OS
      </motion.h1>
      <motion.p className="mt-3 text-[15px] text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }}>
        Your life. Your decisions. Your evolution.
      </motion.p>
      <motion.p className="mx-auto mt-6 max-w-sm text-[13px] leading-relaxed text-subtle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
        Everything stays on this device. No account, no cloud, works offline. Setup takes about a minute, and you can change all of it later.
      </motion.p>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 }}>
        <Button variant="primary" className="mt-8 h-11 px-6 text-[14.5px]" onClick={next}>
          Begin <ArrowRight size={16} />
        </Button>
      </motion.div>
    </div>
  );
}

function You({ s, next, back }: StepProps) {
  const [name, setName] = useState(s.name);
  const [dob, setDob] = useState(s.dob ?? '');
  const [loc, setLoc] = useState(s.location);
  const age = ageFrom(dob);
  const save = async () => {
    await saveSettings({ name: name.trim(), dob: dob || null, location: loc.trim() });
    next();
  };
  return (
    <div className="card p-6">
      <H eyebrow="1 · You" title="Let's confirm the basics" body={s.name ? "Pre-filled from your profile. Edit anything that's off." : "Tell LIFE OS who you are. You can change all of this later."} />
      <div className="flex flex-col gap-3.5">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Date of birth" hint={age ? `You are ${age.years}. Next birthday in ${age.daysToBirthday} days.` : undefined}>
          <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
        </Field>
        <Field label="Primary location"><Input value={loc} onChange={(e) => setLoc(e.target.value)} /></Field>
      </div>
      <Nav back={back} next={save} />
    </div>
  );
}

function Studies({ next, back }: StepProps) {
  const programs = useLiveQuery(async () => alive(await db.programs.toArray()), []);
  return (
    <div className="card p-6">
      <H eyebrow="2 · Studies" title="Your academic programs" body="Each one gets its own workspace in Academics. Set each one's status." />
      <div className="flex flex-col gap-2">
        {programs && !programs.length && <p className="rounded-lg border border-dashed border-line-strong p-4 text-[13px] text-subtle">No programs yet. You can add your university or courses any time in Academics.</p>}
        {programs?.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-lg border border-line bg-s2 p-3">
            <div className="h-9 w-1 rounded-full" style={{ background: p.color }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium">{p.institution}{p.campus && <span className="text-subtle"> · {p.campus}</span>}</div>
              <div className="truncate text-[12.5px] text-muted">{p.degree} {p.field}</div>
            </div>
            <Select className="w-28" value={p.status} onChange={(e) => repos.programs.update(p.id, { status: e.target.value as typeof p.status })}>
              {['active', 'planned', 'paused', 'completed'].map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
            </Select>
          </div>
        ))}
      </div>
      <Nav back={back} next={next} />
    </div>
  );
}

function Projects({ next, back }: StepProps) {
  const projects = useLiveQuery(async () => alive(await db.projects.toArray()), []);
  return (
    <div className="card p-6">
      <H eyebrow="3 · Ventures" title="Where do your projects stand?" body="I haven't assumed any of these is active. Set each one's real status." />
      <div className="flex flex-col gap-2">
        {projects && !projects.length && <p className="rounded-lg border border-dashed border-line-strong p-4 text-[13px] text-subtle">No projects yet. Add startups or side projects any time in Projects &amp; Startups.</p>}
        {projects?.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-lg border border-line bg-s2 p-3">
            <div className="grid h-9 w-9 place-items-center rounded-lg text-[13px] font-bold" style={{ background: `color-mix(in oklab, ${p.color} 20%, transparent)`, color: p.color }}>{p.name[0]}</div>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium">{p.name}</div>
              <div className="truncate text-[12.5px] text-muted">{p.tagline}</div>
            </div>
            <Select className="w-32" value={p.status} onChange={(e) => repos.projects.update(p.id, { status: e.target.value as typeof p.status })}>
              {PROJECT_STATUS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
            </Select>
          </div>
        ))}
      </div>
      <Nav back={back} next={next} />
    </div>
  );
}

function Rhythm({ s, next, back }: StepProps) {
  const [r, setR] = useState(s.routine);
  const [habits, setHabits] = useState<string[]>([]);
  const save = async () => {
    await saveSettings({ routine: r });
    const existing = new Set((await db.habits.toArray()).map((h) => h.name.toLowerCase()));
    let i = 0;
    for (const h of habits) if (!existing.has(h.toLowerCase())) await repos.habits.create({ name: h, order: Date.now() + i++ });
    next();
  };
  return (
    <div className="card p-6">
      <H eyebrow="4 · Rhythm" title="How your days usually run" body="These are planning defaults, not rules. My Day uses them to shade college hours and suggest time." />
      <div className="grid grid-cols-2 gap-3">
        <Field label="College starts (incl. commute)"><Input type="time" value={r.collegeStart} onChange={(e) => setR({ ...r, collegeStart: e.target.value })} /></Field>
        <Field label="College ends"><Input type="time" value={r.collegeEnd} onChange={(e) => setR({ ...r, collegeEnd: e.target.value })} /></Field>
        <Field label="Dinner"><Input value={r.dinner} onChange={(e) => setR({ ...r, dinner: e.target.value })} /></Field>
        <Field label="Most productive">
          <Select value={r.nightOwl ? 'night' : 'morning'} onChange={(e) => setR({ ...r, nightOwl: e.target.value === 'night' })}>
            <option value="night">Night</option>
            <option value="morning">Morning</option>
          </Select>
        </Field>
      </div>
      <div className="mt-5">
        <div className="mb-2 text-[12px] font-medium text-muted">Start tracking any habits? (optional)</div>
        <div className="flex flex-wrap gap-1.5">
          {STARTER_HABITS.map((h) => {
            const on = habits.includes(h);
            return (
              <button key={h} onClick={() => setHabits(on ? habits.filter((x) => x !== h) : [...habits, h])} className={cn('flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] transition-colors', on ? 'border-accent/50 bg-accent/15 text-fg' : 'border-line text-muted hover:border-line-strong')} aria-pressed={on}>
                {on && <Check size={13} />} {h}
              </button>
            );
          })}
        </div>
      </div>
      <Nav back={back} next={save} />
    </div>
  );
}

function Look({ s, next, back }: StepProps) {
  return (
    <div className="card p-6">
      <H eyebrow="5 · Look" title="Make it yours" />
      <div className="mb-2 text-[12px] font-medium text-muted">Accent</div>
      <div className="grid grid-cols-3 gap-2">
        {ACCENTS.map((a) => (
          <button key={a.name} onClick={() => saveSettings({ accent: a.a, accent2: a.b })} className={cn('flex items-center gap-2 rounded-lg border p-2.5 text-[12.5px]', s.accent === a.a ? 'border-fg/40 bg-s3' : 'border-line hover:border-line-strong')}>
            <span className="h-5 w-5 rounded-full" style={{ background: `linear-gradient(135deg, ${a.a}, ${a.b})` }} />
            {a.name}
          </button>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Field label="Theme">
          <Select value={s.theme} onChange={(e) => saveSettings({ theme: e.target.value as Settings['theme'] })}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </Select>
        </Field>
        <Field label="Motion">
          <Select value={s.reduceMotion ? 'reduced' : 'full'} onChange={(e) => saveSettings({ reduceMotion: e.target.value === 'reduced' })}>
            <option value="full">Full animations</option>
            <option value="reduced">Reduced motion</option>
          </Select>
        </Field>
      </div>
      <Nav back={back} next={next} />
    </div>
  );
}

function Done({ s }: StepProps) {
  return (
    <div className="text-center">
      <motion.div className="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-full bg-success/15 text-success" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 15 }}>
        <Check size={30} />
      </motion.div>
      <h2 className="text-[28px] font-semibold tracking-tight">You're set, {s.name || 'friend'}.</h2>
      <p className="mx-auto mt-3 max-w-sm text-[14px] leading-relaxed text-muted">
        Your command center is empty on purpose. It fills up from what you actually do. Press <span className="text-fg">⌘K</span> anywhere to search or create.
      </p>
      <Button variant="primary" className="mt-8 h-11 px-6" onClick={() => saveSettings({ onboarded: true })}>
        Enter Command Center <ArrowRight size={16} />
      </Button>
    </div>
  );
}

# LIFE OS

> Your life. Your decisions. Your evolution.

A local-first personal operating system. React + TypeScript + Vite + Dexie (IndexedDB). It needs no account and no cloud, and works offline as an installable PWA.

## Run it

```bash
./run.sh            # dev server → http://localhost:5199
./run.sh build      # production build → dist/
./run.sh preview    # serve the production build (PWA + offline) → http://localhost:5200
./run.sh test       # unit tests (data layer, migrations, backup, parser)
```

`run.sh` uses the Node.js installed at `~/.local/node`. If you install Node another way, plain `npm run dev` / `npm run build` / `npm test` work too.

**Your data lives in the browser profile you open it in**, keyed to the address (e.g. `localhost:5199`). The same browser and address always show the same data. A different browser or device starts empty until you import a backup. See Settings → Data & backups.

## Keyboard

| Keys | Action |
|---|---|
| ⌘K / Ctrl+K | Command palette: search everything, jump anywhere, create anything, go to a date ("tomorrow", "fri", "2027-01-15") |
| Q | Quick capture |
| N | New task |
| G then H / D / C / T / G / J / L / I / S | Go to Home / My Day / Calendar / Tasks / Goals / Journal / Timeline / Inbox / Settings |
| ⌘↵ | Save the open form |

Task quick-add understands `Submit CLA report fri !high #uni`, which sets the due date, priority and tags.

## What's built (and tested)

| Area | Status |
|---|---|
| Foundation: design tokens, primitives, routing, responsive shell (sidebar + mobile bottom nav), onboarding, error boundaries | ✅ |
| Local DB: Zod-validated repositories, soft-delete Trash, schema versioning, JSON export/import (merge or replace, no duplicates), daily restore points, storage persistence | ✅ |
| Command Center: live clock, age, level, streak, completion %, quick actions (incl. expense & workout), 22 drag-and-drop configurable widgets (incl. fitness, study, finance, sleep, today's quests, On This Day) | ✅ |
| My Day: time-blocking timeline (drag tasks onto hours), agenda and checklist views, priorities, habits, estimate vs actual, carry-forward, nightly review | ✅ |
| Tasks: list, Kanban (drag between columns), by-date views, filters, sorting, subtasks, recurrence, goal/project links | ✅ |
| Calendar: day, week, month, year and agenda views, recurring events, drag-to-reschedule, browser reminders | ✅ |
| Goals: vision → yearly → quarterly → monthly → weekly hierarchy, milestones, linked tasks, visual goal map, Future Self | ✅ |
| Journal: markdown editor with autosave, prompts, mood, entry types, calendar navigation, heatmap, PIN lock | ✅ |
| Life Timeline: filters by year, category and person, Year in Review, auto-entries for achieved goals | ✅ |
| Quick Capture inbox: convert to task, journal, goal or timeline entry | ✅ |
| **Academics**: per-program workspaces, modules, assessment tracker (CLA, exam, weightage, hours, scores → weighted grade), study timer and sessions, attendance, study analytics | ✅ Phase 3 |
| **Projects & Startups**: founder dashboard, per-project workspace (profile, team, KPI trends, Kanban, Gantt roadmap, meeting journal, decision log, ideas, research, competitors, risks, documents, revenue and expenses). Launches are written to the Timeline | ✅ Phase 3 |
| **Career & Skills**: skill tree (current vs target), practice log (hours invested), course tracker, portfolio and resume versions | ✅ Phase 3 |
| **Fitness & Gym**: dashboard (week target, streak, volume, PRs, e1RM progression, muscle distribution), set-by-set logger with "last time" hints, routine builder and templates, exercise library, body metrics and progress photos (optional), nutrition with *your own* targets, exclusions and water | ✅ Phase 3 |
| **Health & Lifestyle**: daily check-in with metrics you choose (sleep, mood, energy, stress, water…), weekly, monthly and 90-day trends | ✅ Phase 3 |
| **Relationships**: friends, family, important people, romantic, dating, crushes (kept separate). Profiles, important dates, gift ideas, shared moments, social calendar. Private, never scored | ✅ Phase 3 |
| **Finance**: INR by default, configurable currency. Quick add, transactions, monthly budget, subscriptions, savings goals, net worth and debt repayment. No bank connections | ✅ Phase 3 |
| **Knowledge Vault**: nested pages, `[[wiki links]]` with automatic backlinks, 10 templates (book, course, meeting, idea, research, concept, snippet, quote, insight, article), favourites, tags, attachments. Quick Capture items convert to notes | ✅ Phase 4 |
| **Memories**: photos, videos, audio and documents stored as originals on-device (drag and drop). Gallery with lightbox, timeline, albums, travel journal, people, On This Day | ✅ Phase 4 |
| **Analytics**: day, week, month, quarter and year reports. Time allocation, productivity heatmap (weekday × hour), postponed tasks, overruns, stale projects, missed habits, attention balance, overspends. Markdown export | ✅ Phase 4 |
| **Life RPG**: level titles, 6 attributes with visible formulas, daily and weekly quests generated from the modules you use, your own monthly challenges and long-term missions, 28 achievements with an unlock card anywhere in the app | ✅ Phase 4 |
| **ORACLE**: works with **no AI** (local engine: summarize day or week, plan tomorrow around college and dinner and apply it as time blocks, overdue, projects, study plan, patterns, search). Optional Claude (Anthropic API, `claude-opus-5-5` with refusal fallback) or any OpenAI-compatible local model. Consent per request, sensitive data opt-in per message, an exact "what's sent" preview, AI vs data labels, API key encrypted with a non-extractable device key | ✅ Phase 4 |
| Multi-device sync | ⏳ Phase 6. Designed in `docs/ARCHITECTURE.md` §5 but not enabled |

**Everything is connected.** Memories can be added to the Life Timeline, Quick Capture converts to notes, and ORACLE reads across modules (only what you allow). Assessment deadlines, birthdays, subscription renewals and project milestones appear on the Calendar. Deadlines also surface on the Command Center. Workouts, study and practice earn XP. Project revenue shows up in Finance. Search (⌘K) covers every module.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the architecture, data model, sync design, roadmap and risks.

## ORACLE & privacy

- **Local only** (default): nothing leaves the device and no AI is involved.
- **Claude**: add an Anthropic API key in ORACLE → Provider settings. Requests go straight from your browser to `api.anthropic.com` and are billed to that key. The key is encrypted with a device key that can't be read or exported, and it's never in backups.
- **Local model**: point the OpenAI-compatible option at e.g. Ollama (`http://localhost:11434/v1`). The server must allow this origin via CORS.
- Journal, health, relationships and finance are **never sent** unless you tick them for that specific message. Private journal entries are never sent.

## Backups

Settings → Data & backups exports everything as JSON. Photos and files are embedded unless you untick them, and the size is shown. Import merges without duplicates, or replaces with an automatic snapshot first.

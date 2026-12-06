# LIFE OS — Architecture, Roadmap & Risks

> "Your life. Your decisions. Your evolution."

## 1. Principles

1. **Local-first.** IndexedDB is the source of truth. No account, no network needed for any core feature.
2. **Your data is portable.** Full JSON export/import, versioned backups, and schema migrations from day one.
3. **Everything links.** Every record has a stable `id`. Cross-links (`goalId`, `projectId`, `people[]`, …) make up the life graph that Past, Present and Future views are built from.
4. **Modular.** Each module is a folder with its own pages, hooks and schema. The module registry drives navigation, the command palette and search, so a new module means adding a folder plus one registry entry.
5. **Honest data.** No fake charts, no invented history. Empty states invite input. Generated content is always labelled as generated.
6. **Private by default.** Journal, relationships and finance are never sent to an AI provider without per-request consent that shows exactly what goes out.

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| Build | Vite + React 19 + TypeScript (strict) | Fast HMR, typed end-to-end |
| Styling | Tailwind CSS v4 + CSS-variable design tokens | Tokens make theming and accents trivial |
| Motion | `motion` (Motion for React) | Spring physics, layout animations, `useReducedMotion` |
| Icons | `lucide-react` | Consistent line icons |
| Storage | Dexie (IndexedDB) + `dexie-react-hooks` | Reactive live queries, versioned migrations |
| Validation | Zod | Every import and every write is validated |
| State | Zustand (UI state only; data lives in Dexie) | Tiny, no boilerplate |
| Routing | React Router | Nested layouts, lazy routes |
| Charts | Recharts | Composable, animatable |
| DnD | dnd-kit | Accessible drag-and-drop for Kanban, nav and widgets |
| Command palette | cmdk | Fast fuzzy, keyboard-first |
| Toasts | sonner | Polished, small |
| PWA | vite-plugin-pwa (Workbox) | Installable, offline |
| Tests | Vitest + fake-indexeddb | DB/migration/service tests run headless |

## 3. Source layout

```
src/
  app/            App shell, router, providers, error boundary
  design/         Tokens, primitives (Button, Card, Modal, Input…), motion presets
  db/             Dexie database, Zod schemas, migrations, seed, repositories
  services/       Domain logic: xp, streaks, search, backup, recurrence, ai/
  stores/         Zustand UI stores (palette, quick-add, sidebar)
  hooks/          Shared hooks (useNow, useSettings, useHotkeys…)
  modules/        One folder per module (command-center, tasks, journal, …)
  lib/            Pure utilities (dates, ids, format)
```

## 4. Data model

Every entity extends `Base { id, createdAt, updatedAt, deletedAt? }`. Setting `deletedAt` moves a record to **Trash** (recoverable). Hard deletion happens only from Trash, after confirmation.

Core tables (schema v1 → v2 → v3. v2 added 22 Phase 3 tables, v3 added notes, memories, media Blobs, quests, ORACLE chats and a non-exported key store. Each version is a tested Dexie migration): `settings`, `tasks`, `events`, `goals`, `journal`, `timeline`, `habits`, `habitLogs`, `dayPlans`, `projects`, `programs`, `courses`, `assignments`, `skills`, `workouts`, `transactions`, `people`, `notes`, `memories`, `lifestyle`, `xp`, `captures`, `collections`, `records`.

`collections` + `records` form the **custom tracker engine**: a user-defined collection declares typed fields (text, number, date, select, boolean, rating) and records store values. This is how you add new trackers without code.

**Migrations.** Dexie `version(n).stores(...).upgrade(tx => …)` handles structural changes. Export files carry `schemaVersion`, and importing an older export runs the same upgrade functions in memory before validation.

## 5. Sync architecture (Phase 6, designed now and not yet enabled)

IndexedDB on its own **does not** sync across devices. The plan:

- Every row already carries `id` (UUID), `updatedAt` (ms) and `deletedAt` (tombstone). That is the minimum needed for last-writer-wins sync with tombstones.
- `services/sync/` will expose a `SyncAdapter` interface (`pull(since)`, `push(changes)`). The first adapter targets **Supabase** (Postgres + Auth + Row-Level Security), with one table per entity, or one `records(jsonb)` table keyed by `(user_id, table, id)`.
- A local `outbox` table queues changes while offline, and a background loop flushes it.
- Conflicts: per-row last-writer-wins on `updatedAt`. Journal entries keep a conflict copy instead of overwriting.
- Optional end-to-end encryption for journal/relationships/finance before upload (WebCrypto AES-GCM, key derived from a passphrase that never leaves the device).
- Enabled from Settings → Sync, off by default. Local-only use stays fully supported.

## 6. AI (ORACLE) architecture (Phase 4, built)

`services/ai/`: `providers.ts` (Claude via the official `@anthropic-ai/sdk`: `claude-opus-5-5`, streaming, server-side refusal fallback, typed error mapping. Plus a provider-neutral OpenAI-compatible adapter for self-hosted models), `context.ts` (12 data categories that build deterministic, previewable context; the 4 sensitive ones are opt-in per message), `local.ts` (a no-AI engine that computes answers from stored data), and `secrets.ts` (AES-GCM with a non-extractable `CryptoKey` kept in IndexedDB and excluded from exports). Personal data goes only in the user turn inside `<life_os_context>`, with a stable system prompt that forbids inventing history.

## 7. Design system

- **Surfaces:** `--bg` #07080B → `--surface-1` #0E1015 → `--surface-2` #14171E → `--surface-3` #1B1F28, with hairline borders `rgba(255,255,255,.06–.10)`.
- **Text:** `--fg` #E8EAF0, `--fg-muted` #9298A8, `--fg-subtle` #5D6375.
- **Accent:** configurable, electric violet (#8B7CFF) by default, with blue (#4F8CFF), cyan, emerald and amber options. Gradients use accent → accent-2 only, sparingly (progress, level ring, focus glow).
- **Radius:** 10px cards and 8px controls. Not everything is rounded: tables and timelines use straight rules.
- **Type:** Inter (with system fallback). Tabular numerals for stats, and a tight tracking display style for headings.
- **Motion:** 180–260ms ease-out for UI and springs for layout. Every animation checks `prefers-reduced-motion` and the in-app "Reduce motion" setting.
- **Glass:** reserved for overlays (command palette, modals, mobile nav), using `backdrop-filter: blur(20px)` over a 70% surface.

## 8. Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 Foundation | Scaffold, tokens, primitives, DB + schemas + migrations, shell, routing, responsive nav, command palette, onboarding, settings, backup/restore, trash | **Done: unit + browser tested** |
| 2 Core life mgmt | Command Center, My Day, Calendar, Tasks, Goals, Journal, Timeline, Quick Capture | **Done: browser tested** (basic RPG, Analytics, Projects and Academics also shipped) |
| 3 Personal modules | Academics, Projects & Startups, Career & Skills, Fitness, Health, Relationships, Finance | **Done: schema v2 migration, unit + browser tested** |
| 4 Advanced | Knowledge Vault, Memories, Analytics, Life RPG, ORACLE | **Done: schema v3 migration (verified in a real browser), unit + browser tested** |
| 5 Reliability | PWA polish, offline tests, a11y audit, perf budget (main chunk is ~840 kB, so split vendors), E2E tests | Partial: PWA service worker + precache verified |
| 6 Multi-device | Supabase adapter, auth, outbox sync, E2E encryption, device management | Designed (§5) |

## 9. Technical risks

| Risk | Mitigation |
|---|---|
| Browser can evict IndexedDB under storage pressure | Call `navigator.storage.persist()`, show its status in Settings, offer one-click backups and a reminder to back up |
| Data stays in one browser profile and one origin | Backups + import, then Phase 6 sync. Documented clearly in the UI |
| Schema evolution over 5–10 years | Versioned Dexie migrations, `schemaVersion` in exports, migration tests |
| Large media (photos/video) in IndexedDB | Store Blobs in a separate table with quotas and a thumbnail pipeline. Later, optional File System Access API / cloud storage |
| Performance as data grows | Indexed queries, list virtualization for long lists, lazy-loaded modules |
| Privacy leakage to AI | Consent manifest per request; sensitive modules excluded by default |
| PIN lock is not encryption | Stated in the UI as a privacy screen. Real at-rest encryption arrives with the sync E2E key work |

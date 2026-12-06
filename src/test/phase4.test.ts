import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { repo } from '@/db/repo';
import { ensureSeed, SETTINGS_ID } from '@/db/seed';
import { backlinks, extractLinks, linkify } from '@/lib/wikilinks';
import { computeQuests, computeStats } from '@/services/quests';
import { buildReport, reportMarkdown, periodRange } from '@/services/reports';
import { applyTimeBlocks, routeLocal, runLocal } from '@/services/ai/local';
import { buildContext, DEFAULT_SHARE } from '@/services/ai/context';
import { decryptSecret, encryptSecret } from '@/services/ai/secrets';
import { complete, ProviderError } from '@/services/ai/providers';
import { exportAll, importAll } from '@/services/backup';
import { dayKey } from '@/lib/utils';
import { addDays, getDay } from 'date-fns';

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); await ensureSeed(); });
afterEach(() => vi.unstubAllGlobals());

describe('knowledge links', () => {
  it('extracts, linkifies and finds backlinks', () => {
    expect(extractLinks('See [[Unit Economics]] and [[MRR|monthly revenue]] and [[unit economics]]')).toEqual(['unit economics', 'mrr']);
    expect(linkify('[[MRR|monthly revenue]]')).toBe('[monthly revenue](#note:MRR)');
    const notes = [{ id: 'a', title: 'MRR', body: '' }, { id: 'b', title: 'Pricing', body: 'depends on [[mrr]]' }, { id: 'c', title: 'X', body: 'none' }];
    expect(backlinks(notes, notes[0]).map((n) => n.id)).toEqual(['b']);
  });
});

describe('quests & stats', () => {
  it('daily quest completes from real data with stable per-day ids', async () => {
    for (let i = 0; i < 3; i++) await repo('tasks').create({ title: `t${i}`, status: 'done', completedAt: Date.now() });
    const q = await computeQuests();
    const ship = q.daily.find((x) => x.title === 'Ship three things')!;
    expect(ship.done).toBe(true);
    expect(ship.id).toBe(`daily:Ship three things:${dayKey()}`);
    expect(q.daily.some((x) => x.title === 'Train')).toBe(false); // fitness unused → no fitness quest
  });
  it('stats are bounded 0..100 with formulas', async () => {
    const st = await computeStats();
    expect(st).toHaveLength(6);
    for (const s of st) { expect(s.value).toBeGreaterThanOrEqual(0); expect(s.value).toBeLessThanOrEqual(100); expect(s.formula).toBeTruthy(); }
  });
});

describe('reports', () => {
  it('counts, allocates time, flags postponed tasks, exports markdown', async () => {
    const now = new Date();
    await repo('tasks').create({ title: 'Deck', status: 'done', completedAt: now.getTime(), category: 'Alpha', actualMin: 90, estimateMin: 45 });
    await repo('tasks').create({ title: 'Tax forms', deferrals: 3 });
    await repo('studySessions').create({ date: dayKey(now), minutes: 60 });
    const r = await buildReport('week', now);
    expect(r.kpis.tasksDone).toBe(1);
    expect(r.allocation.find((a) => a.name === 'Alpha')?.minutes).toBe(90);
    expect(r.allocation.find((a) => a.name === 'Study')?.minutes).toBe(60);
    expect(r.observations.some((o) => o.kind === 'postponed' && o.text.includes('Tax forms') && o.text.includes('3 times'))).toBe(true);
    expect(r.observations.some((o) => o.kind === 'overrun')).toBe(true);
    expect(r.heat.flat().reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1);
    expect(reportMarkdown(r, 'INR')).toContain(`# LIFE OS report: ${periodRange('week', now).label}`);
  });
});

describe('ORACLE local engine', () => {
  it('plans tomorrow around college and dinner, and applies blocks', async () => {
    const t = await repo('tasks').create({ title: 'Write pitch', estimateMin: 60, priority: 'high' });
    const now = new Date();
    const r = await runLocal('tomorrow', '', now);
    expect(r.action?.blocks[0].taskId).toBe(t.id);
    const tm = +r.action!.blocks[0].time.slice(0, 2) * 60 + +r.action!.blocks[0].time.slice(3);
    const tomorrowWeekday = ![0, 6].includes(getDay(addDays(now, 1)));
    if (tomorrowWeekday) expect(tm >= 17 * 60 || tm + 60 <= 8 * 60 + 15).toBe(true); // never during college
    expect(tm >= 20 * 60 && tm < 21 * 60).toBe(false); // never during dinner
    await applyTimeBlocks(r.action!);
    const after = await db.tasks.get(t.id);
    expect(after?.plannedFor).toBe(dayKey(addDays(now, 1)));
    expect(after?.blockStart).toBe(r.action!.blocks[0].time);
  });
  it('routes questions and never invents data', async () => {
    expect(routeLocal('what should I do tomorrow?')).toBe('tomorrow');
    expect(routeLocal('am I behind on anything')).toBe('overdue');
    const r = await runLocal('search', 'quantum basketweaving');
    expect(r.markdown).toContain("couldn't find anything");
    expect((await runLocal('overdue')).markdown).toContain('Nothing overdue');
  });
});

describe('ORACLE consent & secrets', () => {
  it('excludes sensitive categories unless requested; private journal never shared', async () => {
    await repo('journal').create({ date: dayKey(), body: 'SECRET-PRIVATE', private: true });
    await repo('journal').create({ date: dayKey(), body: 'shared-ok' });
    await repo('transactions').create({ date: dayKey(), amount: 999, description: 'x' });
    const def = await buildContext(DEFAULT_SHARE);
    expect(def).not.toContain('shared-ok');
    expect(def).not.toContain('## Finance');
    const withJ = await buildContext(['journal', 'finance']);
    expect(withJ).toContain('shared-ok');
    expect(withJ).not.toContain('SECRET-PRIVATE');
    expect(withJ).toContain('Expenses 999');
  });
  it('encrypts keys with a non-extractable device key', async () => {
    const c = await encryptSecret('sk-ant-test-123');
    expect(c).not.toContain('sk-ant');
    expect(await decryptSecret(c)).toBe('sk-ant-test-123');
    const k = await db.keys.get('device');
    expect(k?.key.extractable).toBe(false);
  });
});

describe('ORACLE providers (network mocked)', () => {
  const sse = (events: object[]) => new ReadableStream({ start(c) { for (const e of events) c.enqueue(new TextEncoder().encode(`event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`)); c.close(); } });
  it('Claude: sends model, fallbacks and beta header; streams text', async () => {
    let body: Record<string, unknown> = {};
    let headers: { get(k: string): string | null } = new Headers();
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body)); const h = init.headers as unknown as { get?: (k: string) => string | null }; headers = typeof h?.get === 'function' ? (h as { get(k: string): string | null }) : new Headers(init.headers);
      return new Response(sse([
        { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello ' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'there' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } },
        { type: 'message_stop' },
      ]), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }));
    const chunks: string[] = [];
    const r = await complete('anthropic', { system: 'sys', turns: [{ role: 'user', content: 'hi' }], model: 'claude-opus-5-5', apiKey: 'sk-test', onText: (t) => chunks.push(t) });
    expect(r.text).toBe('Hello there');
    expect(chunks).toEqual(['Hello ', 'there']);
    expect(body).toMatchObject({ model: 'claude-opus-5-5', fallbacks: 'default', system: 'sys', stream: true });
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(headers.get('authorization')).toBe('Bearer sk-test'); // SDK 1.x sends API keys as a bearer token
  });
  it('Claude: maps auth errors and refusals to friendly messages', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), { status: 401, headers: { 'content-type': 'application/json' } })));
    await expect(complete('anthropic', { system: 's', turns: [{ role: 'user', content: 'hi' }], model: 'claude-opus-5-5', apiKey: 'bad' })).rejects.toThrow(/rejected/);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(sse([
      { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } },
      { type: 'message_delta', delta: { stop_reason: 'refusal', stop_sequence: null, stop_details: { type: 'refusal', category: null, explanation: 'policy' } }, usage: { output_tokens: 0 } },
      { type: 'message_stop' },
    ]), { status: 200, headers: { 'content-type': 'text/event-stream' } })));
    await expect(complete('anthropic', { system: 's', turns: [{ role: 'user', content: 'hi' }], model: 'claude-opus-5-5', apiKey: 'k' })).rejects.toBeInstanceOf(ProviderError);
  });
  it('OpenAI-compatible: posts chat completion to base URL', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ model: 'llama3.1', choices: [{ message: { content: 'local answer' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', f);
    const r = await complete('openai', { system: 's', turns: [{ role: 'user', content: 'q' }], model: 'llama3.1', apiKey: '', baseUrl: 'http://localhost:11434/v1/' });
    expect(r.text).toBe('local answer');
    expect((f.mock.calls[0] as unknown[])[0]).toBe('http://localhost:11434/v1/chat/completions');
  });
});

describe('backup v3', () => {
  it('round-trips media files and never exports the AI key', async () => {
    // fake-indexeddb can't persist Blobs, so the media table is stubbed with real Blobs; real IndexedDB is checked in the browser.
    await db.settings.update(SETTINGS_ID, { ai: { provider: 'anthropic', model: '', baseUrl: '', keyCipher: 'CIPHER', saveHistory: true } });
    const blob = new Blob(['hello-photo'], { type: 'image/png' });
    const row = { id: 'm1', createdAt: 1, updatedAt: 1, deletedAt: null, name: 'a.png', type: 'image/png', size: blob.size, kind: 'image' as const, thumb: null, blob };
    vi.spyOn(db.media, 'toArray').mockResolvedValue([row]);
    await repo('memories').create({ title: 'First', date: '2026-01-01', mediaIds: ['m1'] });
    const file = await exportAll();
    expect(JSON.stringify(file)).not.toContain('CIPHER');
    const dataUrl = (file.data.media as { dataUrl: string }[])[0].dataUrl;
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(await (await fetch(dataUrl)).text()).toBe('hello-photo');
    const put = vi.spyOn(db.media, 'put').mockResolvedValue('m1');
    vi.spyOn(db.media, 'clear').mockResolvedValue();
    vi.spyOn(db.media, 'get').mockResolvedValue(undefined);
    await Promise.all(db.tables.filter((t) => t.name !== 'media').map((t) => t.clear()));
    const r = await importAll(JSON.parse(JSON.stringify(file)), 'replace');
    expect(r.invalid).toHaveLength(0);
    const stored = put.mock.calls[0][0] as typeof row;
    expect(stored).toMatchObject({ id: 'm1', name: 'a.png', type: 'image/png', kind: 'image' });
    expect(new TextDecoder().decode(await stored.blob.arrayBuffer())).toBe('hello-photo');
    expect((await db.memories.toArray())[0].mediaIds).toEqual(['m1']);
    vi.restoreAllMocks();
  });
});

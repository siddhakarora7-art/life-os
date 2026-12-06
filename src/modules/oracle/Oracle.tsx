import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Sparkles, Send, Settings2, ShieldCheck, Lock, Eye, Cpu, Database, Plus, Trash, Square, CalendarPlus, TriangleAlert, MessageSquare, KeyRound } from 'lucide-react';
import { db } from '@/db/db';
import { alive, repo } from '@/db/repo';
import type { AIChat, AIMessage, Settings } from '@/db/schema';
import { Badge, Button, Field, Input, Modal, PageHeader, Select, confirm } from '@/design/ui';
import { saveSettings, useSettings } from '@/hooks';
import { CATEGORIES, DEFAULT_SHARE, buildContext } from '@/services/ai/context';
import { SKILLS, applyTimeBlocks, routeLocal, runLocal, type LocalAction, type SkillId } from '@/services/ai/local';
import { PROVIDERS, ProviderError, SYSTEM_PROMPT, complete, type ChatTurn } from '@/services/ai/providers';
import { decryptSecret, encryptSecret } from '@/services/ai/secrets';
import { cn, uid } from '@/lib/utils';
import { toast } from 'sonner';

type Msg = AIMessage & { action?: LocalAction; pending?: boolean; error?: boolean; note?: string };

function Markdown({ text }: { text: string }) {
  return (
    <div className="prose-life text-[14px]">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => (href?.startsWith('/') ? <Link to={href} className="text-accent underline underline-offset-2">{children}</Link> : <a href={href} target="_blank" rel="noreferrer">{children}</a>) }}>{text}</ReactMarkdown>
    </div>
  );
}

export default function Oracle() {
  const s = useSettings();
  const ai = s?.ai ?? { provider: 'local' as const, model: '', baseUrl: '', keyCipher: null, saveHistory: true };
  const chats = useLiveQuery(async () => alive(await db.aiChats.toArray()).sort((a, b) => b.updatedAt - a.updatedAt), []);
  const [chatId, setChatId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [share, setShare] = useState<string[]>(DEFAULT_SHARE);
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [forceLocal, setForceLocal] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const useAI = ai.provider !== 'local' && !forceLocal;
  const providerLabel = ai.provider === 'local' ? 'Local only' : PROVIDERS[ai.provider].label;

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs]);
  const openChat = (c: AIChat | null) => { setChatId(c?.id ?? null); setMsgs(c?.messages ?? []); };

  const persist = async (all: Msg[]) => {
    if (!ai.saveHistory) return;
    const clean = all.filter((m) => !m.pending).map(({ action: _a, pending: _p, error: _e, note: _n, ...m }) => m);
    if (!clean.length) return;
    if (chatId) await repo('aiChats').update(chatId, { messages: clean });
    else {
      const c = await repo('aiChats').create({ title: clean.find((m) => m.role === 'user')?.content.slice(0, 60) || 'Conversation', messages: clean });
      setChatId(c.id);
    }
  };

  const ask = async (text: string, skill?: SkillId) => {
    if (!text.trim() || busy) return;
    const userMsg: Msg = { id: uid(), role: 'user', content: text, at: Date.now(), shared: [] };
    const base = [...msgs, userMsg];
    setMsgs(base);
    setInput('');
    setBusy(true);
    try {
      if (!useAI || skill) {
        const r = await runLocal(skill ?? routeLocal(text), text);
        const out: Msg = { id: uid(), role: 'local', content: r.markdown, at: Date.now(), shared: [], action: r.action };
        setMsgs([...base, out]);
        await persist([...base, out]);
        return;
      }
      // External AI: requires a key (except local OpenAI-compatible servers), and an explicit first-time acknowledgement.
      const provider = ai.provider === 'local' ? null : ai.provider;
      if (!provider) return;
      const ackKey = `lifeos.aiAck.${provider}`;
      let acked = false;
      try { acked = localStorage.getItem(ackKey) === '1'; } catch { /* ignore */ }
      if (!acked) {
        const ok = await confirm({ title: `Send data to ${providerLabel}?`, message: <>Your question and the data categories you ticked will be sent to <b>{provider === 'anthropic' ? 'Anthropic (api.anthropic.com)' : ai.baseUrl || 'your endpoint'}</b>. Nothing else leaves this device. You can preview the exact text with <i>Preview what’s sent</i> before every request.</>, confirmLabel: 'I understand' });
        if (!ok) { setMsgs(msgs); return; }
        try { localStorage.setItem(ackKey, '1'); } catch { /* ignore */ }
      }
      let apiKey = '';
      if (ai.keyCipher) apiKey = await decryptSecret(ai.keyCipher);
      if (PROVIDERS[provider].needsKey && !apiKey) { toast.error('Add an API key in Provider settings first'); setSettingsOpen(true); setMsgs(msgs); return; }
      const context = await buildContext(share, text);
      const history: ChatTurn[] = msgs.filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error).slice(-10).map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
      const turns: ChatTurn[] = [...history, { role: 'user', content: `<life_os_context>\n${context}\n</life_os_context>\n\n${text}` }];
      const pending: Msg = { id: uid(), role: 'assistant', content: '', at: Date.now(), shared: share, provider, model: ai.model || PROVIDERS[provider].defaultModel, pending: true };
      setMsgs([...base, pending]);
      abort.current = new AbortController();
      const r = await complete(provider, {
        system: SYSTEM_PROMPT, turns, model: ai.model || PROVIDERS[provider].defaultModel, apiKey, baseUrl: ai.baseUrl, signal: abort.current.signal,
        onText: (t) => setMsgs((cur) => cur.map((m) => (m.id === pending.id ? { ...m, content: m.content + t } : m))),
      });
      const done: Msg = { ...pending, content: r.text, model: r.model, pending: false, note: r.note };
      const all = [...base, done];
      setMsgs(all);
      await persist(all);
      // Sensitive categories are opt-in per request: untick them after use.
      setShare((cur) => cur.filter((id) => !CATEGORIES.find((c) => c.id === id)?.sensitive));
    } catch (e) {
      const err: Msg = { id: uid(), role: 'assistant', content: e instanceof ProviderError ? e.message : `Something went wrong: ${(e as Error).message}`, at: Date.now(), shared: [], error: true };
      setMsgs((cur) => [...cur.filter((m) => !m.pending), err]);
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  return (
    <>
      <PageHeader eyebrow="Insight" title="ORACLE" icon={Sparkles}
        description={<span className="flex items-center gap-1.5">{ai.provider === 'local' ? <><Cpu size={13} className="text-success" /> Local mode: answers are computed on this device from your data. No AI, no network.</> : <><ShieldCheck size={13} className="text-success" /> {providerLabel}. Only the categories you tick are sent, per request.</>}</span>}
        actions={<Button icon={Settings2} onClick={() => setSettingsOpen(true)}>Provider settings</Button>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="card hidden h-fit p-3 lg:block">
          <Button variant="primary" icon={Plus} className="mb-3 w-full" onClick={() => openChat(null)}>New conversation</Button>
          {!ai.saveHistory ? <div className="px-1 text-[12px] text-subtle">History saving is off.</div> : !chats?.length ? <div className="px-1 text-[12px] text-subtle">Conversations are saved on this device.</div> : chats.map((c) => (
            <div key={c.id} className={cn('group flex items-center gap-1 rounded-md', chatId === c.id ? 'bg-s3' : 'hover:bg-s2')}>
              <button onClick={() => openChat(c)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[12.5px]"><MessageSquare size={12} className="shrink-0 text-subtle" /><span className="truncate">{c.title}</span></button>
              <button onClick={async () => { if (await confirm({ title: 'Delete conversation?', danger: true, confirmLabel: 'Delete' })) { await repo('aiChats').remove(c.id); if (chatId === c.id) openChat(null); } }} className="pr-2 text-subtle opacity-0 group-hover:opacity-100 hover:text-danger" aria-label="Delete conversation"><Trash size={12} /></button>
            </div>
          ))}
        </aside>

        <section className="card flex min-h-[72vh] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 md:p-6">
            {!msgs.length && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-lg py-10 text-center">
                <motion.div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl accent-gradient shadow-[0_0_60px_-10px_var(--accent)]" animate={{ rotate: [0, 6, -6, 0] }} transition={{ repeat: Infinity, duration: 6 }}><Sparkles className="text-white" /></motion.div>
                <div className="text-[20px] font-semibold">Ask about your life</div>
                <p className="mt-2 text-[13px] text-muted">ORACLE only knows what you've recorded in LIFE OS, and it never makes things up. Answers marked <b>From your data</b> are computed on this device. Answers marked <b>AI suggestion</b> came from {ai.provider === 'local' ? 'an AI provider (none configured)' : providerLabel}.</p>
              </motion.div>
            )}
            <AnimatePresence initial={false}>
              {msgs.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                  {m.role === 'user' ? (
                    <div className="max-w-[80%] rounded-2xl rounded-br-md bg-accent/20 px-4 py-2.5 text-[14px] whitespace-pre-wrap">{m.content}</div>
                  ) : (
                    <div className={cn('w-full max-w-[92%] rounded-2xl rounded-bl-md border px-4 py-3', m.error ? 'border-danger/30 bg-danger/5' : m.role === 'local' ? 'border-success/20 bg-s2/60' : 'border-accent/25 bg-accent/5')}>
                      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {m.error ? <Badge color="var(--danger)"><TriangleAlert size={10} />Error</Badge> : m.role === 'local' ? <Badge color="var(--success)"><Database size={10} />From your data · computed on this device</Badge> : <Badge color="var(--accent)"><Sparkles size={10} />AI suggestion · {m.model}</Badge>}
                        {m.role === 'assistant' && !m.error && m.shared.length > 0 && <span className="text-subtle">Shared: {m.shared.map((id) => CATEGORIES.find((c) => c.id === id)?.label).join(', ')}</span>}
                      </div>
                      {m.pending && !m.content ? <div className="flex gap-1 py-2">{[0, 1, 2].map((i) => <motion.span key={i} className="h-2 w-2 rounded-full bg-accent" animate={{ opacity: [0.2, 1, 0.2] }} transition={{ repeat: Infinity, duration: 1, delay: i * 0.15 }} />)}</div> : <Markdown text={m.content} />}
                      {m.note && <div className="mt-2 text-[11.5px] text-subtle">{m.note}</div>}
                      {m.action && <Button size="sm" variant="primary" icon={CalendarPlus} className="mt-3" onClick={async () => { await applyTimeBlocks(m.action!); toast.success('Added to tomorrow in My Day'); setMsgs((cur) => cur.map((x) => (x.id === m.id ? { ...x, action: undefined, content: x.content + '\n\n✅ *Applied to My Day.*' } : x))); }}>{m.action.label}</Button>}
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
            <div ref={endRef} />
          </div>

          <div className="border-t border-line p-3 md:p-4">
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {SKILLS.map((sk) => <button key={sk.id} disabled={busy} onClick={() => ask(sk.label, sk.id)} className="rounded-full border border-line px-3 py-1 text-[12px] text-muted transition-colors hover:border-accent/40 hover:text-fg disabled:opacity-50">{sk.label}</button>)}
            </div>
            {useAI && (
              <div className="mb-2.5 rounded-lg border border-line bg-s2/50 p-2.5">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
                  <ShieldCheck size={12} className="text-success" /> Data shared with {providerLabel} for this message:
                  <button onClick={async () => setPreview(`SYSTEM PROMPT\n${'─'.repeat(40)}\n${SYSTEM_PROMPT}\n\nCONTEXT\n${'─'.repeat(40)}\n${await buildContext(share, input)}\n\nQUESTION\n${'─'.repeat(40)}\n${input || '(your message)'}`)} className="ml-auto flex items-center gap-1 text-accent"><Eye size={12} /> Preview what’s sent</button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {CATEGORIES.map((c) => {
                    const on = share.includes(c.id);
                    return (
                      <button key={c.id} title={c.description} onClick={() => setShare(on ? share.filter((x) => x !== c.id) : [...share, c.id])} aria-pressed={on}
                        className={cn('flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px]', on ? (c.sensitive ? 'border-warning/50 bg-warning/15 text-fg' : 'border-accent/40 bg-accent/15 text-fg') : 'border-line text-subtle')}>
                        {c.sensitive && <Lock size={10} />}{c.label}
                      </button>
                    );
                  })}
                </div>
                {share.some((id) => CATEGORIES.find((c) => c.id === id)?.sensitive) && <div className="mt-1.5 text-[11px] text-warning">Sensitive data is included in this message only. It's unticked again after sending.</div>}
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex items-end gap-2">
              <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input); } }} rows={1} placeholder={useAI ? 'Ask ORACLE anything about your life…' : 'Ask about your data: "what\'s overdue", "plan tomorrow", or search…'} className="input max-h-40 min-h-[42px] flex-1 resize-none" aria-label="Message ORACLE" />
              {busy && abort.current ? <Button type="button" variant="danger" size="icon" icon={Square} onClick={() => abort.current?.abort()} aria-label="Stop" /> : <Button type="submit" variant="primary" size="icon" icon={Send} disabled={busy || !input.trim()} aria-label="Send" />}
            </form>
            {ai.provider !== 'local' && <label className="mt-2 flex items-center gap-1.5 text-[11.5px] text-subtle"><input type="checkbox" checked={forceLocal} onChange={(e) => setForceLocal(e.target.checked)} className="accent-[var(--accent)]" /> Answer locally (don't contact {providerLabel})</label>}
          </div>
        </section>
      </div>
      <Modal open={!!preview} onClose={() => setPreview(null)} title="Exactly what will be sent" size="lg">
        <p className="mb-2 text-[12.5px] text-subtle">This is the complete text sent to {providerLabel} with your next message, plus earlier turns of this conversation. Nothing else is shared.</p>
        <pre className="max-h-[60vh] overflow-auto rounded-lg bg-s2 p-3 text-[11.5px] leading-relaxed whitespace-pre-wrap text-muted">{preview}</pre>
      </Modal>
      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="ORACLE provider settings">{settingsOpen && s && <ProviderSettings ai={ai} onDone={() => setSettingsOpen(false)} />}</Modal>
    </>
  );
}

function ProviderSettings({ ai, onDone }: { ai: Settings['ai']; onDone: () => void }) {
  const [v, setV] = useState({ provider: ai.provider, model: ai.model, baseUrl: ai.baseUrl, saveHistory: ai.saveHistory });
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(!!ai.keyCipher);
  const info = v.provider === 'local' ? null : PROVIDERS[v.provider];
  const model = useMemo(() => v.model || info?.defaultModel || '', [v.model, info]);
  const save = async () => {
    let keyCipher = hasKey ? ai.keyCipher : null;
    if (key.trim()) keyCipher = await encryptSecret(key.trim());
    await saveSettings({ ai: { ...v, model: v.provider === 'local' ? '' : v.model, keyCipher } });
    setKey('');
    toast.success('ORACLE settings saved');
    onDone();
  };
  return (
    <div className="space-y-4">
      <Field label="Provider">
        <Select value={v.provider} onChange={(e) => setV({ ...v, provider: e.target.value as Settings['ai']['provider'], model: '' })}>
          <option value="local">Local only (no AI, nothing leaves this device)</option>
          <option value="anthropic">{PROVIDERS.anthropic.label}</option>
          <option value="openai">{PROVIDERS.openai.label}</option>
        </Select>
      </Field>
      {info && (
        <>
          <p className="text-[12.5px] leading-relaxed text-subtle">{info.help}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Model" hint={v.provider === 'anthropic' ? 'Default: claude-opus-5-5' : undefined}><Input value={v.model} onChange={(e) => setV({ ...v, model: e.target.value })} placeholder={info.defaultModel} /></Field>
            {v.provider === 'openai' && <Field label="Base URL"><Input value={v.baseUrl} onChange={(e) => setV({ ...v, baseUrl: e.target.value })} placeholder="http://localhost:11434/v1" /></Field>}
          </div>
          <Field label={`API key${info.needsKey ? '' : ' (optional)'}`} hint="Encrypted with a device key that can't be exported. Never included in backups.">
            {hasKey && !key ? (
              <div className="flex items-center gap-2"><Badge color="var(--success)"><KeyRound size={10} /> Saved, encrypted on this device</Badge><Button size="sm" variant="ghost" onClick={() => setHasKey(false)}>Replace / remove</Button></div>
            ) : <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={v.provider === 'anthropic' ? 'sk-ant-…' : 'Leave empty for local servers'} autoComplete="off" />}
          </Field>
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-[12px] leading-relaxed text-muted">
            <b className="text-fg">Before you enable this:</b> requests go from this browser directly to {v.provider === 'anthropic' ? 'Anthropic' : 'your endpoint'} using your key, and usage is billed to that account. Journal, relationships, health and finance data are never sent unless you tick them for a specific message. Model used: <code>{model}</code>.
          </div>
        </>
      )}
      <label className="flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" checked={v.saveHistory} onChange={(e) => setV({ ...v, saveHistory: e.target.checked })} className="accent-[var(--accent)]" /> Save conversations on this device</label>
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></div>
    </div>
  );
}

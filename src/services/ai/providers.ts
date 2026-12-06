import Anthropic from '@anthropic-ai/sdk';

export type ProviderId = 'local' | 'anthropic' | 'openai';
export interface ChatTurn { role: 'user' | 'assistant'; content: string }
export interface CompleteOpts { system: string; turns: ChatTurn[]; model: string; apiKey: string; baseUrl?: string; onText?: (t: string) => void; signal?: AbortSignal }
export interface CompleteResult { text: string; model: string; note?: string }

export const PROVIDERS: Record<Exclude<ProviderId, 'local'>, { label: string; defaultModel: string; needsKey: boolean; help: string }> = {
  anthropic: { label: 'Claude (Anthropic API)', defaultModel: 'claude-opus-5-5', needsKey: true, help: 'Requires an Anthropic API key from the Claude Console. Requests go directly from this browser to api.anthropic.com.' },
  openai: { label: 'OpenAI-compatible endpoint (e.g. Ollama, LM Studio)', defaultModel: 'llama3.1', needsKey: false, help: 'Any server exposing /v1/chat/completions. With a local model (e.g. http://localhost:11434/v1), nothing leaves your machine.' },
};

export const SYSTEM_PROMPT = `You are ORACLE, the private assistant inside LIFE OS, a personal operating system for one person.
Use only the personal data provided in the <life_os_context> block. Never invent events, history, numbers, people or achievements that are not in that block. If something isn't there, say you don't have that information.
When you suggest plans or advice, label them clearly as suggestions. Be concrete, warm and concise, and use short markdown sections and bullet lists.
Respect what the data shows about routine and protected time (recovery, family, friends, reading). Don't moralise or guilt; consistency over perfection.
Never give medical, legal or investment advice beyond general, clearly-labelled information. Never assign scores to people.`;

export class ProviderError extends Error {}

/** Claude via the official SDK. The key is user-supplied, used only in this browser, never sent anywhere but Anthropic. */
async function anthropicComplete(o: CompleteOpts): Promise<CompleteResult> {
  const client = new Anthropic({ apiKey: o.apiKey, dangerouslyAllowBrowser: true });
  try {
    const stream = client.beta.messages.stream(
      {
        model: o.model || 'claude-opus-5-5',
        max_tokens: 16000,
        system: o.system,
        messages: o.turns,
        output_config: { effort: 'medium' },
        // On a policy decline, the API re-runs the request on a fallback model it picks — no model list to maintain.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { signal: o.signal },
    );
    let text = '';
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        text += event.delta.text;
        o.onText?.(event.delta.text);
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') throw new ProviderError(`Claude declined this request${final.stop_details?.explanation ? `: ${final.stop_details.explanation}` : '.'}`);
    const fellBack = (final.usage.iterations ?? []).some((it) => it.type === 'fallback_message');
    return { text, model: final.model, note: final.stop_reason === 'max_tokens' ? 'Response was cut off at the length limit.' : fellBack ? `Answered by fallback model ${final.model}.` : undefined };
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ProviderError('The API key was rejected. Check it in Provider settings.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new ProviderError('This API key does not have access to that model.');
    if (e instanceof Anthropic.NotFoundError) throw new ProviderError(`Model "${o.model}" was not found. Check the model ID in Provider settings.`);
    if (e instanceof Anthropic.RateLimitError) throw new ProviderError('Rate limited by Anthropic. Wait a moment and try again.');
    if (e instanceof Anthropic.APIUserAbortError) throw new ProviderError('Stopped.');
    if (e instanceof Anthropic.APIConnectionError) throw new ProviderError('Could not reach api.anthropic.com. Are you offline?');
    if (e instanceof Anthropic.APIError) throw new ProviderError(`Anthropic API error ${e.status ?? ''}: ${e.message}`);
    throw e;
  }
}

/** Non-Claude, provider-neutral adapter for local/self-hosted models speaking the OpenAI chat format. */
async function openaiCompatibleComplete(o: CompleteOpts): Promise<CompleteResult> {
  const base = (o.baseUrl || 'http://localhost:11434/v1').replace(/\/$/, '');
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: o.signal,
      headers: { 'content-type': 'application/json', ...(o.apiKey ? { authorization: `Bearer ${o.apiKey}` } : {}) },
      body: JSON.stringify({ model: o.model, messages: [{ role: 'system', content: o.system }, ...o.turns], stream: false }),
    });
  } catch {
    throw new ProviderError(`Could not reach ${base}. Is the server running and does it allow requests from this origin (CORS)?`);
  }
  if (!res.ok) throw new ProviderError(`Endpoint returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? '';
  o.onText?.(text);
  return { text, model: data.model ?? o.model };
}

export function complete(provider: Exclude<ProviderId, 'local'>, o: CompleteOpts) {
  return provider === 'anthropic' ? anthropicComplete(o) : openaiCompatibleComplete(o);
}

/** [[Wiki links]] — the backbone of backlinks in the Knowledge Vault. Matching is by title, case-insensitive. */
const RE = /\[\[([^\[\]|]{1,200})(?:\|([^\[\]]{1,200}))?\]\]/g;

export function extractLinks(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(RE)) out.add(m[1].trim().toLowerCase());
  return [...out];
}

/** Notes whose body links to `title`. */
export function backlinks<T extends { id: string; title: string; body: string }>(notes: T[], target: { id: string; title: string }) {
  const t = target.title.trim().toLowerCase();
  return notes.filter((n) => n.id !== target.id && extractLinks(n.body).includes(t));
}

/** Convert [[Title|label]] into markdown links the renderer can intercept. */
export function linkify(body: string) {
  return body.replace(RE, (_, title: string, label?: string) => `[${(label ?? title).trim()}](#note:${encodeURIComponent(title.trim())})`);
}

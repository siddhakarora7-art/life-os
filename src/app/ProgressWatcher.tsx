import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { computeQuests } from '@/services/quests';
import { computeAchievements } from '@/services/achievements';
import { award, revoke } from '@/services/xp';
import { useUI } from '@/stores/ui';

const SEEN = 'lifeos.seenAchievements';
const TIER_RANK: Record<string, number> = { bronze: 0, silver: 1, gold: 2, mythic: 3 };

/**
 * App-wide: keeps quest bonuses in sync with real progress (awarded once per period, revoked if progress drops
 * within the same period) and celebrates achievements the moment they unlock, wherever you are.
 */
export function ProgressWatcher() {
  const snap = useLiveQuery(async () => ({ q: await computeQuests(), a: await computeAchievements() }), []);
  const busy = useRef(false);
  useEffect(() => {
    if (!snap || busy.current) return;
    busy.current = true;
    (async () => {
      for (const q of [...snap.q.daily, ...snap.q.weekly]) {
        if (q.done) {
          const ev = await award('quest', q.id, `Quest: ${q.title}`, q.reward);
          if (ev) toast.success(`Quest complete: ${q.title} · +${q.reward} XP`);
        } else await revoke('quest', q.id);
      }
      let seen: string[] | null = null;
      try { seen = JSON.parse(localStorage.getItem(SEEN) ?? 'null'); } catch { /* ignore */ }
      const unlocked = snap.a.filter((a) => a.unlocked);
      if (seen) {
        const fresh = unlocked.filter((a) => !seen!.includes(a.id)).sort((x, y) => TIER_RANK[y.tier] - TIER_RANK[x.tier]);
        if (fresh.length) {
          useUI.getState().fireAchievement({ title: fresh[0].title, desc: fresh[0].desc, tier: fresh[0].tier });
          fresh.slice(1).forEach((a) => toast.success(`Achievement unlocked: ${a.title}`));
        }
      }
      try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...(seen ?? []), ...unlocked.map((a) => a.id)])])); } catch { /* ignore */ }
    })().finally(() => { busy.current = false; });
  }, [snap]);
  return null;
}

import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Crown, Trophy } from 'lucide-react';
import { useUI } from '@/stores/ui';
import { Button } from '@/design/ui';

function prefersReduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.reduceMotion === 'true';
}

function Confetti({ trigger }: { trigger: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!trigger || prefersReduced()) return;
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = innerWidth * dpr;
    c.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement);
    const colors = [css.getPropertyValue('--accent'), css.getPropertyValue('--accent-2'), '#ffffff', '#3ccf91', '#f5b44a'];
    const parts = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 120,
      y: innerHeight * 0.42,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 13 - 4,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.3,
      w: Math.random() * 6 + 3,
      h: Math.random() * 3 + 2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    const start = performance.now();
    let raf = 0;
    const frame = (t: number) => {
      const el = t - start;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of parts) {
        p.vy += 0.32;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - el / 1900);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (el < 1900) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [trigger]);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-[80] h-full w-full" aria-hidden />;
}

const TIER: Record<string, string> = { bronze: '#c08457', silver: '#b8c0d0', gold: '#f5b44a', mythic: '#a78bfa' };

export function Celebrations() {
  const { levelUp, dismissLevelUp, celebrate, achievement, fireAchievement } = useUI();
  useEffect(() => {
    if (!achievement) return;
    const t = setTimeout(() => fireAchievement(null), 4200);
    return () => clearTimeout(t);
  }, [achievement, fireAchievement]);
  useEffect(() => {
    if (!levelUp) return;
    const t = setTimeout(dismissLevelUp, 4500);
    return () => clearTimeout(t);
  }, [levelUp, dismissLevelUp]);
  return (
    <>
      <Confetti trigger={celebrate} />
      <AnimatePresence>
        {achievement && (
          <motion.button
            onClick={() => fireAchievement(null)}
            className="glass fixed top-5 left-1/2 z-[75] flex w-[min(92vw,380px)] -translate-x-1/2 items-center gap-3.5 rounded-2xl p-4 text-left shadow-[var(--shadow-pop)]"
            initial={{ y: -90, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -60, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            role="status" aria-live="polite"
          >
            <motion.div initial={{ rotate: -25, scale: 0 }} animate={{ rotate: 0, scale: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 300, damping: 12 }}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${TIER[achievement.tier] ?? 'var(--accent)'} 25%, transparent)`, boxShadow: `0 0 30px -6px ${TIER[achievement.tier]}` }}>
              <Trophy size={22} style={{ color: TIER[achievement.tier] }} />
            </motion.div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-semibold tracking-[0.14em] uppercase" style={{ color: TIER[achievement.tier] }}>Achievement unlocked · {achievement.tier}</div>
              <div className="text-[16px] font-semibold">{achievement.title}</div>
              <div className="truncate text-[12px] text-muted">{achievement.desc}</div>
            </div>
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {levelUp && (
          <motion.div className="fixed inset-0 z-[70] grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="status" aria-live="polite">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={dismissLevelUp} />
            <motion.div
              className="glass relative flex w-full max-w-sm flex-col items-center rounded-2xl px-8 py-9 text-center"
              initial={{ scale: 0.8, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            >
              <motion.div
                className="mb-4 grid h-20 w-20 place-items-center rounded-full accent-gradient shadow-[0_0_60px_-6px_var(--accent)]"
                initial={{ rotate: -90, scale: 0 }}
                animate={{ rotate: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 14, delay: 0.1 }}
              >
                <Crown size={34} className="text-white" />
              </motion.div>
              <div className="eyebrow mb-1">Level up</div>
              <motion.div className="text-gradient text-5xl font-bold tracking-tight" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
                Level {levelUp}
              </motion.div>
              <p className="mt-3 text-[13.5px] text-muted">Consistency compounds. Keep going.</p>
              <Button variant="primary" className="mt-6" onClick={dismissLevelUp}>
                Continue
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

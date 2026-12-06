import { create } from 'zustand';

export type QuickAddKind = 'task' | 'journal' | 'event' | 'goal' | 'timeline' | 'capture' | 'habit';

interface UIState {
  paletteOpen: boolean;
  setPalette: (v: boolean) => void;
  quickAdd: { kind: QuickAddKind; defaults?: Record<string, unknown> } | null;
  openQuickAdd: (kind: QuickAddKind, defaults?: Record<string, unknown>) => void;
  closeQuickAdd: () => void;
  mobileNavOpen: boolean;
  setMobileNav: (v: boolean) => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  /** Celebration overlays */
  levelUp: number | null;
  celebrate: number; // bump to fire confetti
  fireLevelUp: (level: number) => void;
  dismissLevelUp: () => void;
  fireConfetti: () => void;
  achievement: { title: string; desc: string; tier: string } | null;
  fireAchievement: (a: { title: string; desc: string; tier: string } | null) => void;
  journalUnlocked: boolean;
  setJournalUnlocked: (v: boolean) => void;
}

const loadCollapsed = () => {
  try {
    return localStorage.getItem('lifeos.sidebarCollapsed') === '1';
  } catch {
    return false;
  }
};

export const useUI = create<UIState>((set) => ({
  paletteOpen: false,
  setPalette: (v) => set({ paletteOpen: v }),
  quickAdd: null,
  openQuickAdd: (kind, defaults) => set({ quickAdd: { kind, defaults }, paletteOpen: false }),
  closeQuickAdd: () => set({ quickAdd: null }),
  mobileNavOpen: false,
  setMobileNav: (v) => set({ mobileNavOpen: v }),
  sidebarCollapsed: loadCollapsed(),
  toggleSidebar: () =>
    set((s) => {
      try {
        localStorage.setItem('lifeos.sidebarCollapsed', s.sidebarCollapsed ? '0' : '1');
      } catch {
        /* ignore */
      }
      return { sidebarCollapsed: !s.sidebarCollapsed };
    }),
  levelUp: null,
  celebrate: 0,
  fireLevelUp: (level) => set((s) => ({ levelUp: level, celebrate: s.celebrate + 1 })),
  dismissLevelUp: () => set({ levelUp: null }),
  fireConfetti: () => set((s) => ({ celebrate: s.celebrate + 1 })),
  achievement: null,
  fireAchievement: (a) => set((s) => ({ achievement: a, celebrate: a ? s.celebrate + 1 : s.celebrate })),
  journalUnlocked: false,
  setJournalUnlocked: (v) => set({ journalUnlocked: v }),
}));

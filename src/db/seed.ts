import { db } from './db';
import { repos } from './repo';
import { EMPTY_PROFILE, type SeedProfile } from './profile';

export const SETTINGS_ID = 'main';

// Optional, git-ignored personal profile. Absent in the public repo/hosted build → empty profile.
const local = import.meta.glob<{ default: SeedProfile }>('./seed.local.ts', { eager: true });
let seedProfile: SeedProfile = Object.values(local)[0]?.default ?? EMPTY_PROFILE;

/** Tests (and future import flows) can swap the starter profile. */
export function setSeedProfile(p: SeedProfile) {
  seedProfile = p;
}

/**
 * First-run seed: only facts the user supplied. No invented grades, income,
 * measurements, achievements or relationships — everything else starts empty.
 * Every record is editable afterwards.
 */
export async function ensureSeed() {
  return db.transaction('rw', [db.settings, db.projects, db.programs], async () => {
    const existing = await db.settings.get(SETTINGS_ID);
    if (existing) return false;
    const now = Date.now();
    await repos.settings.put({ id: SETTINGS_ID, createdAt: now, updatedAt: now, ...seedProfile.settings, onboarded: false });
    for (const p of seedProfile.programs) await repos.programs.create(p);
    for (const p of seedProfile.projects) await repos.projects.create(p);
    return true;
  });
}

import type { Program, Project, Settings } from './schema';

/**
 * A starter profile used on first run. The public build ships the empty one below;
 * a personal profile can live in `src/db/seed.local.ts` (git-ignored) so private
 * details never enter the repository or the hosted site.
 */
export interface SeedProfile {
  settings: Partial<Pick<Settings, 'name' | 'dob' | 'location' | 'timezone' | 'currency' | 'relationshipStatus' | 'headline'>>;
  programs: Partial<Program>[];
  projects: Partial<Project>[];
}

export const EMPTY_PROFILE: SeedProfile = { settings: {}, programs: [], projects: [] };

// Copy to `seed.local.ts` (git-ignored) to pre-fill onboarding with your own details on local builds.
import type { SeedProfile } from './profile';

const profile: SeedProfile = {
  settings: { name: 'Your name', dob: '2000-01-31', location: 'City, Country', currency: 'INR' },
  programs: [{ institution: 'Your university', degree: 'BSc', field: 'Your field', color: '#4f8cff' }],
  projects: [{ name: 'Your project', tagline: 'What it is', status: 'idea', color: '#3ccf91' }],
};
export default profile;

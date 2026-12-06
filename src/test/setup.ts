import 'fake-indexeddb/auto';
import { setSeedProfile } from '@/db/seed';

// Tests use a fictional profile so they never depend on (or reveal) anyone's real data.
setSeedProfile({
  settings: { name: 'Test User', dob: '2000-05-15', location: 'Testville', timezone: 'UTC', currency: 'INR', relationshipStatus: 'Single' },
  programs: [
    { institution: 'Test University', campus: 'Main campus', degree: 'BSc', field: 'Computer Science', color: '#4f8cff' },
    { institution: 'Example Institute', degree: 'BBA', field: 'Business', color: '#8b7cff' },
  ],
  projects: [
    { name: 'Alpha', tagline: 'Primary startup focus', status: 'building', primary: true, color: '#3ccf91' },
    { name: 'Beta', tagline: 'Concept', status: 'idea', color: '#4f8cff' },
    { name: 'Gamma', tagline: 'Community', status: 'idea', color: '#f5b44a' },
  ],
});

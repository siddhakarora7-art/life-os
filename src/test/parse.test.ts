import { describe, expect, it } from 'vitest';
import { parseTaskInput, parseDateWord } from '@/lib/parse';

const NOW = new Date('2026-12-06T10:00:00'); // Sunday

describe('quick-add parser', () => {
  it('extracts date, priority and tags', () => {
    expect(parseTaskInput('Submit CLA report tomorrow !high #uni', NOW)).toEqual({ title: 'Submit CLA report', tags: ['uni'], priority: 'high', dueDate: '2026-12-07' });
  });
  it('handles weekdays and numeric priorities', () => {
    expect(parseTaskInput('Pitch practice fri !1 #startup #pitch', NOW)).toEqual({ title: 'Pitch practice', tags: ['startup', 'pitch'], priority: 'urgent', dueDate: '2026-12-11' });
  });
  it('leaves plain titles alone', () => {
    expect(parseTaskInput('Read Zero to One', NOW)).toEqual({ title: 'Read Zero to One', tags: [], priority: 'none', dueDate: null });
  });
  it('does not eat words that merely contain day names', () => {
    expect(parseTaskInput('Monday.com research', NOW).dueDate).toBeNull();
  });
  it('parses date words', () => {
    expect(parseDateWord('in 3 days', NOW)).toBe('2026-12-09');
    expect(parseDateWord('2027-01-15', NOW)).toBe('2027-01-15');
    expect(parseDateWord('banana', NOW)).toBeNull();
  });
});

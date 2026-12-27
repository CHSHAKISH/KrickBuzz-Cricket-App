import { describe, expect, it } from 'vitest';
import { problemWithLine } from './check-line.js';
import { lineFor } from './commentary.js';
import { LINES } from './lines.js';
import { SITUATIONS } from './situation.js';

const ball = {
  seq: 1,
  striker: 'Dhruv Cactuswala',
  bowler: 'Rudra Avalani',
  batRuns: 0,
  extra: null,
  wicket: null,
};

describe('the lines written in advance', () => {
  it.each(SITUATIONS)('has enough different, true lines for %s', (situation) => {
    const lines = LINES[situation];

    expect(lines.filter((line) => problemWithLine(line, situation) !== null)).toEqual([]);
    expect(new Set(lines).size).toBe(lines.length);
    expect(lines.length).toBeGreaterThanOrEqual(15);
    // Otherwise the steps of `lineFor` would skip some of them.
    expect(lines.length % 7).not.toBe(0);
  });
});

describe('lineFor', () => {
  it('uses every line before one comes back', () => {
    const count = LINES.dot.length;
    const used = Array.from({ length: count }, (_, i) => lineFor({ ...ball, seq: 500 + i }));

    expect(new Set(used).size).toBe(count);
    expect(lineFor({ ...ball, seq: 500 + count })).toBe(used[0]);
  });

  it('fills in family names, and names the player who is out', () => {
    const wicket = { kind: 'run_out', player: 'Farhan Talonji', fielder: 'Yash Lagoonia' } as const;
    const lines = Array.from({ length: LINES.run_out.length }, (_, seq) =>
      lineFor({ ...ball, seq, wicket }),
    ).join(' ');

    expect(lines).toContain('Talonji');
    expect(lines).toContain('Lagoonia');
    expect(lines).not.toMatch(/Cactuswala|Farhan|[{}]/);
  });

  it('has something to say even when no line was written for it', () => {
    expect(lineFor({ ...ball, batRuns: 5 })).toBe('Avalani to Cactuswala.');
  });
});

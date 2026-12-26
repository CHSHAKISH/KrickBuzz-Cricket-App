import type { Ball } from '@krikbuzz/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { bowled, FakeMatch, four, single, wide } from '../../test/fake-match.js';
import { fromCurrentRun } from '../match/match-state.js';
import { howOut, InningsCard } from './scorecard.js';

describe('scorecard', () => {
  it('shows batting, extras, wickets and bowling that add up', () => {
    const server = new FakeMatch();
    server.bowl(four);
    server.bowl(wide);
    server.bowl(bowled);
    server.bowl(single);
    const match = fromCurrentRun(server.current(), null);
    const [innings] = match.innings;
    if (!innings) throw new Error('No innings');
    render(<InningsCard match={match} innings={innings} />);

    const row = (name: string) =>
      within(screen.getByRole('row', { name: new RegExp(`^${name}\\b`) }))
        .getAllByRole('cell')
        .map(({ textContent }) => textContent);
    expect(screen.getByRole('article', { name: 'Reds' }).textContent).toContain('6/1 (0.3 overs)');
    expect(row('Reds Player1')).toEqual(['4', '2', '1', '0', '200']);
    expect(row('Reds Player3')).toEqual(['1', '1', '0', '0', '100']);
    expect(row('Blues Player11')).toEqual(['0.3', '0', '6', '1', '12.0']);
    expect(screen.getByText('Extras: 1')).toBeDefined();
    expect(screen.getByText('5/1 (Player1, 0.2)')).toBeDefined();
    expect(screen.getByText(/^Reds Player4, Reds Player5/)).toBeDefined();
  });

  it.each<[NonNullable<Ball['wicket']>['kind'], string | null, string]>([
    ['bowled', null, 'b Rao'],
    ['lbw', null, 'lbw b Rao'],
    ['caught', 'Ajit Sen', 'c Sen b Rao'],
    ['caught', 'Dev Rao', 'c and b Rao'],
    ['stumped', 'Ajit Sen', 'st Sen b Rao'],
    ['run_out', 'Ajit Sen', 'run out (Sen)'],
  ])('writes %s by %s as "%s"', (kind, fielder, expected) => {
    const batter = {
      name: 'A',
      runs: 0,
      balls: 1,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      dismissal: { kind, bowler: 'Dev Rao', fielder },
    };

    expect(howOut(batter, { striker: null, nonStriker: null })).toBe(expected);
    expect(howOut({ ...batter, dismissal: null }, { striker: 'A', nonStriker: 'B' })).toBe(
      'batting',
    );
  });
});

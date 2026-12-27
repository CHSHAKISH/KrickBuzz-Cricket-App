import { describe, expect, it } from 'vitest';
import { problemWithLine } from './check-line.js';
import type { Situation } from './situation.js';

describe('problemWithLine', () => {
  it.each<[Situation, string]>([
    ['dot', 'Nothing doing for {batter}, well bowled {bowler}.'],
    ['single', '{batter} takes a single and moves along.'],
    ['four', 'Four! {batter} finds the boundary off {bowler}.'],
    ['six', '{batter} goes all the way! That is six.'],
    ['caught', 'Gone! {fielder} holds the catch and {batter} has to go.'],
    ['leg_bye', 'Off the pads of {batter}, and they run.'],
  ])('accepts for %s: %s', (situation, line) => {
    expect(problemWithLine(line, situation)).toBeNull();
  });

  it.each<[string, Situation, string]>([
    ['length', 'dot', '{batter}.'],
    ['characters', 'dot', '{batter} is on 42 and waits.'],
    ['characters', 'dot', '{batter} waits <b>patiently</b>.'],
    ['characters', 'dot', '{batter} waits patiently'],
    ['unknown blank {fielder}', 'bowled', '{fielder} watches {batter} walk off.'],
    ['unknown blank {team}', 'dot', '{team} can only watch {batter}.'],
    ['no player', 'dot', 'Nothing comes of that ball.'],
    ['unknown name', 'dot', '{batter} waits, and Kohli watches.'],
    ['not in our data: covers', 'four', 'Four! {batter} beats the covers.'],
    ['not in our data: yorker', 'bowled', 'A perfect yorker from {bowler}!'],
    ['not in our data: six', 'four', '{batter} nearly hits six there.'],
    ['not in our data: fifty', 'single', '{batter} brings up a fifty!'],
    ['not in our data: his', 'bowled', '{batter} loses his wicket to {bowler}.'],
    ['not in our data: spins', 'stumped', 'The ball spins and {batter} is gone.'],
    ['not true here', 'wide', "A wide from {bowler} adds to {batter}'s tally."],
    ['not true here', 'lbw', 'A smart bite, {batter} is caught out by {bowler}.'],
    ['not true here', 'caught', 'The stumps are down and {batter} is out.'],
    ['not true here', 'three', 'Three out! {batter} keeps running.'],
    ['not in our data: another', 'dot', 'Just another dot from {bowler}.'],
  ])('finds "%s" in a line for %s: %s', (problem, situation, line) => {
    expect(problemWithLine(line, situation)).toBe(problem);
  });

  it('is not fooled by capitals, or by harmless words that contain others', () => {
    expect(problemWithLine('YORKER from {bowler} beats {batter}!', 'dot')).not.toBeNull();
    expect(problemWithLine('{batter} is disappointed with that.', 'dot')).toBeNull();
  });
});

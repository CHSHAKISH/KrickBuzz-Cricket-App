import { describe, expect, it } from 'vitest';
import { problemWithText } from './check-text.js';

const names = ['Farhan Talonji', 'Coastal Comets', 'Desert Falcons'];
const check = (text: string) => problemWithText(text, names, { min: 10, max: 100, chasing: false });

describe('problemWithText', () => {
  it.each([
    'Talonji tears through the batting',
    'Farhan Talonji rips the heart out of the Comets innings',
    'A brisk start, then the Falcons bowlers took over!',
    'A partnership that held the innings together',
  ])('accepts "%s"', (text) => {
    expect(check(text)).toBeNull();
  });

  it('accepts a chase in the second innings', () => {
    const text = 'The Falcons chase with real courage';
    expect(problemWithText(text, names, { min: 10, max: 100, chasing: true })).toBeNull();
  });

  it.each([
    ['Too short', 'length'],
    ['Talonji takes 6 wickets', 'number'],
    ['Talonji takes six wickets', 'word six'],
    ['Talonji leads with a gritty half-twenty', 'word twenty'],
    ['Over fifteen explodes', 'word fifteen'],
    ['The Falcons beat the Comets', 'result'],
    ['The Comets lost their way badly', 'result'],
    ['Mirajkar tears through the batting', 'name Mirajkar'],
    ['Talonji and the Hawks run riot', 'name Hawks'],
    ['Talonji is unplayable and he knows it', 'word he'],
    ['A brisk start by the MonFalcons', 'name Falcons'],
    ['A roaring chase from the Comets', 'a chase'],
    ['The Comets tumble early', 'time'],
    ['A lovely cover drive by Talonji', 'word cover'],
    ['<b>Talonji tears through</b>', 'unusual character'],
  ])('refuses "%s"', (text, problem) => {
    expect(check(text)).toContain(problem);
  });
});

import { describe, expect, it } from 'vitest';
import { CLEAR_ABUSE, FINE, HIDDEN_ABUSE } from '../../../test/moderation-messages.js';
import { judge } from './judge.js';

describe('judge', () => {
  it.each(CLEAR_ABUSE)('blocks "$text" without AI', ({ text }) => {
    expect(judge(text)).toBe('blocked');
  });

  it.each(FINE)('does not block "$text"', ({ text }) => {
    expect(judge(text)).not.toBe('blocked');
  });

  it.each(HIDDEN_ABUSE)('never calls "$text" harmless', ({ text }) => {
    expect(judge(text)).not.toBe('harmless');
  });

  it.each([
    'What a six! 🔥',
    '6 6 6 6',
    'Come on Tideman!',
    'वाह',
    '👏👏',
    'Great over by Bolton-Rao',
  ])('needs no AI for "%s"', (text) => {
    expect(judge(text)).toBe('harmless');
  });

  it.each(['what an idiot', 'साले', 'sh1t', 'they will die'])('has doubts about "%s"', (text) => {
    expect(judge(text)).toBe('doubtful');
  });

  it.each([
    'snigger',
    'Pakistan',
    'Randiv',
    'assess the pass',
    'a bit chilly',
    'Fukushima',
    '****',
  ])('is not fooled by "%s"', (text) => {
    expect(judge(text)).toBe('unknown');
  });

  it('is quick, even with a text made to slow it down', () => {
    const start = performance.now();
    for (const letter of ['a', 'f', '*', 'f*', 'as', 'भो', 'f ']) {
      judge(letter.repeat(200 / letter.length));
      judge(`${letter.repeat(150)}!`);
    }
    expect(performance.now() - start).toBeLessThan(250);
  });
});

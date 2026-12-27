import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiUnavailableError } from './ai/ports.js';
import { Moderator } from './moderator.js';

const ask = vi.fn();
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
let moderator: Moderator;
const aiSays = (allowed: boolean) => ask.mockResolvedValue({ value: { allowed }, model: 'm' });

beforeEach(() => {
  vi.resetAllMocks();
  moderator = new Moderator({ ask }, log);
});

describe('Moderator', () => {
  it('settles clear cases without AI', async () => {
    expect(await moderator.allows('f u c k you')).toBe(false);
    expect(await moderator.allows('What a six!')).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('lets AI judge the rest', async () => {
    aiSays(false);
    expect(await moderator.allows('Go back to your village')).toBe(false);
    aiSays(true);
    expect(await moderator.allows('That idiot of a pitch!')).toBe(true);
  });

  it('asks only once about a repeated message', async () => {
    aiSays(false);
    await moderator.allows('Nobody likes them');
    expect(await moderator.allows('NOBODY likes them')).toBe(false);
    expect(ask).toHaveBeenCalledOnce();
  });

  it('stops doubtful messages while no AI is available, and lets others through', async () => {
    ask.mockRejectedValue(new AiUnavailableError('none'));
    expect(await moderator.allows('what an idiot')).toBe(false);
    expect(await moderator.allows('Lovely evening for some samosas')).toBe(true);
    expect(log.error).not.toHaveBeenCalled();
  });

  it('asks again later instead of remembering a guess', async () => {
    ask.mockRejectedValueOnce(new AiUnavailableError('none'));
    await moderator.allows('what an idiot');
    aiSays(true);
    expect(await moderator.allows('what an idiot')).toBe(true);
  });

  it('keeps the chat going after an unexpected error', async () => {
    ask.mockRejectedValue(new Error('broken'));
    expect(await moderator.allows('Lovely evening for some samosas')).toBe(true);
    expect(log.error).toHaveBeenCalledOnce();
  });
});

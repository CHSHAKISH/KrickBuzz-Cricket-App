import { describe, expect, it } from 'vitest';
import { AppError } from './errors.js';

describe('AppError', () => {
  it('carries a kind, a stable code and the original cause', () => {
    const cause = new Error('duplicate key');
    const error = new AppError('conflict', 'ALREADY_PREDICTED', 'You already predicted.', {
      cause,
    });

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      kind: 'conflict',
      code: 'ALREADY_PREDICTED',
      message: 'You already predicted.',
      cause,
    });
  });
});

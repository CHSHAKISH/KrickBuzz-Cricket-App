import type { z } from 'zod';
import { AppError } from '../../application/errors.js';

/** Checks untrusted input and names the first field that is wrong. */
export function validate<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  field?: string,
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const name = [field, ...(issue?.path ?? [])].filter((part) => part !== undefined).join('.');
  throw new AppError(
    'invalid_input',
    'INVALID_INPUT',
    `${name === '' ? 'Request' : name}: ${issue?.message ?? 'is not valid'}`,
  );
}

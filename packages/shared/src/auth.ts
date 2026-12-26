import { z } from 'zod';

export const ROLES = ['fan', 'admin'] as const;

/** Trimmed and lower-cased, so the same address can never have two accounts. */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** Letters, numbers and ordinary punctuation; no line breaks or invisible control characters. */
const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u, 'Contains characters that are not allowed');

export const signupSchema = z.object({
  email: emailSchema,
  password: z.string().min(8).max(128),
  name: nameSchema,
});

/** Looser than sign-up on purpose: a wrong password is a failed login, not a format error. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: z.enum(ROLES),
});

export const authResponseSchema = z.object({ token: z.string(), user: userSchema });

export type Role = (typeof ROLES)[number];
export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type User = z.infer<typeof userSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;

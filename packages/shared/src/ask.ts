import { z } from 'zod';

export const MAX_QUESTION_LENGTH = 200;

export const askSchema = z.object({
  question: z.string().trim().min(1, 'Ask a question').max(MAX_QUESTION_LENGTH),
});

export const answerSchema = z.object({
  answer: z.string(),
  /** False if the saved match data cannot answer the question. */
  answered: z.boolean(),
});

export type Answer = z.infer<typeof answerSchema>;

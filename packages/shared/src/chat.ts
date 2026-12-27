import { z } from 'zod';

export const MAX_CHAT_LENGTH = 200;

/**
 * Characters that show nothing, or turn text around: they can hide words from moderation or
 * break the page. The two joiners (200C, 200D) stay, because Hindi and many emoji need them.
 */
const HIDDEN = /[\p{Cc}\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu;

export const chatSchema = z.object({
  text: z
    .string()
    .max(MAX_CHAT_LENGTH * 4)
    .transform((text) =>
      text.replaceAll(/\s/g, ' ').replaceAll(HIDDEN, '').replaceAll(/ +/g, ' ').trim(),
    )
    .pipe(
      z
        .string()
        .max(MAX_CHAT_LENGTH)
        .regex(/[\p{L}\p{N}\p{P}\p{S}]/u, 'Write a message'),
    ),
});

/** One message of a fan. A higher `id` was sent later. */
export const chatMessageSchema = z.object({
  type: z.literal('chat'),
  matchId: z.string(),
  id: z.number().int().positive(),
  user: z.object({ id: z.string(), name: z.string() }),
  text: z.string(),
  at: z.iso.datetime(),
});

export const chatResponseSchema = z.object({ message: chatMessageSchema });
/** The newest messages, oldest first. */
export const chatHistorySchema = z.object({ messages: z.array(chatMessageSchema) });

export type ChatMessage = z.infer<typeof chatMessageSchema>;

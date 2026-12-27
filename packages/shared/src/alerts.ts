import { z } from 'zod';

/** What a browser gives a site that may send it notifications. */
export const alertSubscriptionSchema = z.object({
  /** An address at the push service of the browser's maker. Knowing it is enough to use it. */
  endpoint: z.url({ protocol: /^https$/ }).max(1_000),
  /** Used to encrypt alerts, so the push service cannot read them. */
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{87}=?$/),
    auth: z.string().regex(/^[\w-]{22}(==)?$/),
  }),
});

export const alertStopSchema = alertSubscriptionSchema.pick({ endpoint: true });
export const alertKeySchema = z.object({ publicKey: z.string() });
/** Alerts are for one run of the match and end with it. */
export const alertsOnSchema = z.object({ run: z.number().int().positive() });

export type AlertSubscription = z.infer<typeof alertSubscriptionSchema>;
export type AlertKey = z.infer<typeof alertKeySchema>;
export type AlertsOn = z.infer<typeof alertsOnSchema>;

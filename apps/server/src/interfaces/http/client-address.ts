import type { Request } from 'express';

/**
 * Identifies who is calling, for rate limits. One home or phone usually controls
 * a whole IPv6 /64 block, so those addresses count as a single caller.
 */
export function clientAddress(req: Pick<Request, 'ip'>): string {
  const ip = (req.ip ?? 'unknown').replace(/^::ffff:(?=\d+\.)/i, '');
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::');
  const start = head === '' ? [] : head.split(':');
  const end = tail === undefined || tail === '' ? [] : tail.split(':');
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
  return `${[...start, ...zeros, ...end].slice(0, 4).join(':')}::/64`;
}

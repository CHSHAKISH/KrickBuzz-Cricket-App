import type { IncomingMessage } from 'node:http';
import proxyAddr from 'proxy-addr';

/**
 * Identifies who is calling, for limits. One home or phone usually controls a
 * whole IPv6 /64 block, so those addresses count as a single caller.
 */
export function groupAddress(address: string | undefined): string {
  const ip = (address ?? 'unknown').replace(/^::ffff:(?=\d+\.)/i, '');
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::');
  const start = head === '' ? [] : head.split(':');
  const end = tail === undefined || tail === '' ? [] : tail.split(':');
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
  return `${[...start, ...zeros, ...end].slice(0, 4).join(':')}::/64`;
}

/** Reads the address the same way Express does, for requests that bypass Express. */
export function addressOf(req: IncomingMessage, trustedProxies: number): string {
  return groupAddress(proxyAddr(req, (_address, hop) => hop < trustedProxies));
}

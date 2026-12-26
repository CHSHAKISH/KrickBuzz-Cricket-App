import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { addressOf, groupAddress } from './client-address.js';

describe('groupAddress', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
    ['2001:db8:1:2::9', '2001:db8:1:2::/64'],
    ['2001:db8::9', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('groups %s as %s', (ip, expected) => {
    expect(groupAddress(ip)).toBe(expected);
  });
});

describe('addressOf', () => {
  const request = {
    headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.7' },
    socket: { remoteAddress: '10.0.0.1' },
  } as unknown as IncomingMessage;

  it('believes only as many proxies as it is told to', () => {
    expect(addressOf(request, 0)).toBe('10.0.0.1');
    // The caller made up 1.1.1.1; our one proxy added the real address after it.
    expect(addressOf(request, 1)).toBe('203.0.113.7');
  });
});

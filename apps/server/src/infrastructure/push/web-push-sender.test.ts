import { createECDH } from 'node:crypto';
import { importJWK, jwtVerify } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { WebPushSender } from './web-push-sender.js';

const phoneKeys = createECDH('prime256v1');
const phone = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/private-address',
  keys: {
    p256dh: phoneKeys.generateKeys('base64url'),
    auth: Buffer.alloc(16, 7).toString('base64url'),
  },
};
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const service = vi.fn<typeof fetch>();
const create = (secret = 's'.repeat(32)) =>
  new WebPushSender({ secret, siteUrl: 'https://krikbuzz.test', fetch: service }, log);

describe('WebPushSender', () => {
  it('sends an encrypted alert, signed with the key that browsers know', async () => {
    service.mockResolvedValue(new Response(null, { status: 201 }));
    const sender = create();

    await expect(sender.send(phone, 'Wicket! MM 120/5')).resolves.toBe('sent');
    const [address, request] = service.mock.calls[0] ?? [];
    const headers = new Headers(request?.headers);
    expect(address).toBe(phone.endpoint);
    expect(request?.redirect).toBe('manual');
    expect(Object.fromEntries(headers)).toMatchObject({
      'content-encoding': 'aes128gcm',
      ttl: '90',
      topic: 'wicket',
      urgency: 'high',
    });
    expect(Buffer.from(request?.body as Uint8Array).toString('latin1')).not.toContain('Wicket');

    const [, token = '', key = ''] =
      /^vapid t=(.+), ?k=(.+)$/.exec(headers.get('authorization') ?? '') ?? [];
    expect(key).toBe(sender.publicKey);
    const point = Buffer.from(key, 'base64url');
    const [x, y] = [point.subarray(1, 33), point.subarray(33)].map((n) => n.toString('base64url'));
    const publicKey = await importJWK({ kty: 'EC', crv: 'P-256', x: x ?? '', y: y ?? '' }, 'ES256');
    const { payload } = await jwtVerify(token, publicKey);
    expect(payload).toMatchObject({
      aud: 'https://fcm.googleapis.com',
      sub: 'https://krikbuzz.test',
    });
  });

  it.each([
    [404, 'gone'],
    [410, 'gone'],
    [403, 'gone'],
    [429, 'failed'],
    [500, 'failed'],
    [302, 'failed'],
  ])(
    'understands the answer %i as %s, and keeps the address out of the logs',
    async (status, outcome) => {
      service.mockResolvedValue(new Response(null, { status }));

      await expect(create().send(phone, 'text')).resolves.toBe(outcome);
      expect(JSON.stringify(log.warn.mock.calls)).not.toContain('private-address');
    },
  );

  it('survives a push service that cannot be reached', async () => {
    service.mockRejectedValue(new TypeError('fetch failed'));
    await expect(create().send(phone, 'text')).resolves.toBe('failed');
  });

  it('gives up on keys that only look right', async () => {
    service.mockClear();
    const keys = { ...phone.keys, p256dh: 'A'.repeat(87) };
    await expect(create().send({ ...phone, keys }, 'text')).resolves.toBe('gone');
    expect(service).not.toHaveBeenCalled();
  });

  it('has the same keys after a restart, and others for another secret', () => {
    expect(create().publicKey).toBe(create().publicKey);
    expect(create().publicKey).not.toBe(create('t'.repeat(32)).publicKey);
    expect(Buffer.from(create().publicKey, 'base64url')).toHaveLength(65);
  });
});

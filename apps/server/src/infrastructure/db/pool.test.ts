import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { X509Certificate } from 'node:crypto';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../logger.js';
import { createPool } from './pool.js';

const logger = createLogger('silent');

describe('createPool', () => {
  it.each(['', '?sslmode=no-verify', '?ssl=0', '?sslmode=disable&uselibpqcompat=true'])(
    'checks the server certificate whatever the address says: "%s"',
    async (query) => {
      const pool = createPool({
        connectionString: `postgres://user:secret@db.example.com:5432/app${query}`,
        logger,
        ssl: 'verify',
      });
      // The client is where the address and the options are finally combined.
      const client = new pg.Client(pool.options);

      expect(client).toMatchObject({
        host: 'db.example.com',
        ssl: {
          rejectUnauthorized: true,
          ca: expect.stringContaining('BEGIN CERTIFICATE') as string,
        },
      });
      await pool.end();
    },
  );

  it('sends no password to a server that offers no encryption', async () => {
    const received: Buffer[] = [];
    const server = createServer((socket) => {
      socket.on('error', () => undefined);
      socket.on('data', (data) => {
        received.push(data);
        // "N" is how PostgreSQL says it has no TLS.
        socket.write('N');
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const pool = createPool({
      connectionString: `postgres://user:secret@127.0.0.1:${port}/app`,
      logger,
      ssl: 'verify',
    });

    await expect(pool.query('SELECT 1')).rejects.toThrow(/SSL/);
    // Only the 8-byte question "do you support TLS?" was sent.
    expect(Buffer.concat(received)).toHaveLength(8);
    await pool.end();
    server.close();
  });

  it('ships root certificates that stay valid for at least a year', async () => {
    const pool = createPool({ connectionString: 'postgres://db/app', logger, ssl: 'verify' });
    const { ca } = pool.options.ssl as { ca: string };
    const roots = ca.match(/-----BEGIN[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
    const inOneYear = Date.now() + 365 * 24 * 60 * 60_000;

    expect(roots).toHaveLength(2);
    for (const root of roots) {
      expect(new Date(new X509Certificate(root).validTo).getTime()).toBeGreaterThan(inOneYear);
    }
    await pool.end();
  });
});

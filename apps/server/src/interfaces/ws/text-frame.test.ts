import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { encodeTextFrame } from './text-frame.js';
import { eventually } from '../../../test/eventually.js';

describe('encodeTextFrame', () => {
  it('is understood by a real client at every length, mixed with normal messages', async () => {
    const texts = [0, 1, 125, 126, 127, 1_000, 65_535].map((length) => 'x'.repeat(length));
    texts.push('ठाकुर – six! 🏏');
    const http = createServer().listen(0);
    const server = new WebSocketServer({ noServer: true, perMessageDeflate: false });
    http.on('upgrade', (req, socket, head) => {
      server.handleUpgrade(req, socket, head, (ws) => {
        for (const text of texts) {
          socket.write(encodeTextFrame(text));
          ws.send('normal');
        }
      });
    });

    const received: string[] = [];
    const client = new WebSocket(`ws://localhost:${(http.address() as AddressInfo).port}`);
    client.on('message', (data: Buffer, isBinary) => {
      expect(isBinary).toBe(false);
      received.push(data.toString());
    });
    await eventually(() => {
      expect(received).toHaveLength(texts.length * 2);
    });
    client.terminate();
    http.close();

    expect(received).toEqual(texts.flatMap((text) => [text, 'normal']));
  });

  it('refuses a message that needs a different format', () => {
    expect(() => encodeTextFrame('x'.repeat(65_536))).toThrow(RangeError);
  });
});

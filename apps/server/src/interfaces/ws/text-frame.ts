const FINAL_TEXT = 0x81;
const LENGTH_IN_NEXT_2_BYTES = 126;

/**
 * Encodes one WebSocket text message (RFC 6455, section 5.2). Frames from a
 * server are not masked, so the same bytes are valid for every connection.
 * Building them once per ball instead of once per fan is what lets a very
 * small server replay thousands of balls to many fans at the same time.
 */
export function encodeTextFrame(text: string): Buffer {
  const payload = Buffer.from(text);
  if (payload.length > 0xffff) throw new RangeError('The message is too long for one frame.');
  const short = payload.length < LENGTH_IN_NEXT_2_BYTES;
  const header = Buffer.alloc(short ? 2 : 4);
  header.writeUInt8(FINAL_TEXT, 0);
  header.writeUInt8(short ? payload.length : LENGTH_IN_NEXT_2_BYTES, 1);
  if (!short) header.writeUInt16BE(payload.length, 2);
  return Buffer.concat([header, payload]);
}

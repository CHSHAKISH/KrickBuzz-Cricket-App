/**
 * Connects many fans to a running server and checks the promises of the brief:
 * every ball reaches every fan within a second, and fans who drop out get
 * everything they missed, in order.
 *
 *   npm run load-test -- --url https://example.com --clients 50 --seconds 45
 */
import { parseArgs } from 'node:util';
import { liveMessageSchema, matchSummarySchema, type Ball } from '@krikbuzz/shared';
import { WebSocket } from 'ws';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:3000' },
    match: { type: 'string', default: 'demo' },
    clients: { type: 'string', default: '50' },
    seconds: { type: 'string', default: '45' },
    /** Where fans start: a ball number, or `now`. */
    since: { type: 'string', default: 'now' },
  },
});
const base = values.url.replace(/\/$/, '');
const clientCount = Number(values.clients);
const seconds = Number(values.seconds);
const LIMIT_MS = 1_000;
const AWAY_MS = 6_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Wall-clock time that cannot jump during the test. */
const now = () => performance.timeOrigin + performance.now();

interface Clock {
  roundTrip: number;
  /** Add this to our time to get the server's time. */
  offset: number;
}
let clock: Clock = { roundTrip: Infinity, offset: 0 };

class Fan {
  readonly seqs: number[] = [];
  /** When each live ball arrived. Replayed balls are old by definition, so they are left out. */
  readonly liveArrivals = new Map<number, number>();
  gap = false;
  unexpectedCloses = 0;
  private socket: WebSocket | undefined;

  constructor(readonly start: number) {}

  connect(): Promise<void> {
    const since = this.seqs.at(-1) ?? this.start;
    const socket = new WebSocket(
      `${base.replace(/^http/, 'ws')}/ws?matchId=${values.match}&since=${since}`,
    );
    this.socket = socket;
    let lastReplayed = Infinity;
    let pingedAt = 0;
    let serverTime = 0;
    let welcomedAt = 0;
    socket.on('message', (data: Buffer) => {
      const arrived = now();
      const message = liveMessageSchema.parse(JSON.parse(data.toString()));
      if (message.type === 'welcome') {
        this.gap ||= message.gap;
        lastReplayed = message.lastSeq;
        serverTime = Date.parse(message.serverTime);
        welcomedAt = arrived;
        pingedAt = now();
        socket.ping();
        return;
      }
      if (message.type === 'ball') this.receive(message, arrived, lastReplayed);
    });
    socket.on('pong', () => {
      // The quickest reply gives the most accurate idea of the server's clock.
      const roundTrip = now() - pingedAt;
      if (roundTrip < clock.roundTrip) {
        clock = { roundTrip, offset: serverTime - (welcomedAt - roundTrip / 2) };
      }
    });
    return new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
      socket.once('close', () => {
        if (this.socket === socket) this.unexpectedCloses += 1;
      });
    });
  }

  /** Vanishes without saying goodbye, like a phone entering a tunnel. */
  drop(): void {
    const socket = this.socket;
    this.socket = undefined;
    socket?.terminate();
  }

  private receive(ball: Ball, arrived: number, lastReplayed: number): void {
    this.seqs.push(ball.seq);
    sentAt.set(ball.seq, Date.parse(ball.at));
    if (ball.seq > lastReplayed) this.liveArrivals.set(ball.seq, arrived);
  }
}

const sentAt = new Map<number, number>();

function describe(values: number[]): string {
  const sorted = values.toSorted((a, b) => a - b);
  const at = (share: number) =>
    Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? NaN);
  return `median ${at(0.5)} ms, 95% ${at(0.95)} ms, slowest ${at(1)} ms`;
}

const response = await fetch(`${base}/api/matches/${values.match}`);
if (!response.ok) throw new Error(`The server answered ${response.status}.`);
const { lastSeq } = matchSummarySchema.parse(await response.json());
const start = values.since === 'now' ? lastSeq : Number(values.since);

console.log(`${clientCount} fans, ${seconds} s, starting after ball ${start}, on ${base}`);
const fans = Array.from({ length: clientCount }, () => new Fan(start));
const connecting = now();
await Promise.all(fans.map((fan) => fan.connect()));
console.log(`All connected in ${Math.round(now() - connecting)} ms`);

const travellers = fans.slice(0, Math.ceil(clientCount / 5));
await sleep((seconds * 1_000) / 3);
for (const fan of travellers) fan.drop();
await sleep(AWAY_MS);
await Promise.all(travellers.map((fan) => fan.connect()));
await sleep(Math.max(0, (seconds * 2_000) / 3 - AWAY_MS));

// Only judge balls that everyone has had a full second to receive.
const deadline = now() + clock.offset - LIMIT_MS;
for (const fan of fans) fan.drop();
const end = Math.max(...[...sentAt].filter(([, at]) => at <= deadline).map(([seq]) => seq));

const problems: string[] = [];
fans.forEach((fan, index) => {
  const seqs = fan.seqs.filter((seq) => seq <= end);
  const first = seqs[0] ?? end + 1;
  const complete = seqs.length === end - first + 1 && seqs.every((seq, i) => seq === first + i);
  if (!complete) problems.push(`fan ${index} has missing, repeated or misplaced balls`);
  if (first !== start + 1 && !fan.gap) problems.push(`fan ${index} started at ${first}`);
  if (fan.unexpectedCloses > 0) problems.push(`fan ${index} was disconnected`);
});

const delays: number[] = [];
const spreads: number[] = [];
for (const [seq, at] of sentAt) {
  if (seq > end) continue;
  const arrivals = fans.flatMap((fan) => fan.liveArrivals.get(seq) ?? []);
  if (arrivals.length === 0) continue;
  delays.push(...arrivals.map((arrived) => arrived + clock.offset - at));
  spreads.push(Math.max(...arrivals) - Math.min(...arrivals));
}
const late = delays.filter((delay) => delay > LIMIT_MS).length;
if (late > 0) problems.push(`${late} deliveries took more than ${LIMIT_MS} ms`);
if (spreads.length === 0) problems.push('no live balls arrived');

const times = [...sentAt].toSorted(([a], [b]) => a - b).filter(([seq]) => seq > lastSeq);
const pauses = times.slice(1).map(([, at], i) => at - (times[i]?.[1] ?? at));

console.log(`Live balls:              ${spreads.length} (${delays.length} deliveries)`);
console.log(`Saved to received:       ${describe(delays)}`);
console.log(`First fan to last fan:   ${describe(spreads)}`);
console.log(`Longest wait for a ball: ${Math.max(0, ...pauses)} ms`);
console.log(`Dropped and returned:    ${travellers.length} fans, away ${AWAY_MS / 1_000} s`);
console.log(problems.length === 0 ? 'PASS' : `FAIL\n  ${problems.slice(0, 10).join('\n  ')}`);
process.exit(problems.length === 0 ? 0 : 1);

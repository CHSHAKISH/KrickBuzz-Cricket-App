import { describe, expect, it } from 'vitest';
import { isPushService } from './push-services.js';
import { wicketText } from './wicket-text.js';

describe('push services', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc:123',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-pn1p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/QAbc',
  ])('allows %s', (endpoint) => {
    expect(isPushService(endpoint)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://localhost/x',
    'https://169.254.169.254/latest/meta-data',
    'https://redis:6379/',
    'https://fcm.googleapis.com:8443/x',
    'https://fcm.googleapis.com@evil.example/x',
    'https://name:secret@fcm.googleapis.com/x',
    'https://fcm.googleapis.com.evil.example/x',
    'https://evil-push.apple.com.example/x',
    'https://notpush.apple.com/x',
    'https://notify.windows.com/x',
    'nonsense',
  ])('refuses %s', (endpoint) => {
    expect(isPushService(endpoint)).toBe(false);
  });
});

describe('words of an alert', () => {
  const score = {
    runs: 120,
    wickets: 5,
    legalBalls: 92,
    overs: '15.2',
    runRate: 7.8,
    target: null,
  };
  const text = (wicket: Parameters<typeof wicketText>[0]['wicket']) =>
    wicketText({ wicket, bowler: 'B Quick', score }, 'MM');

  it('gives the score and how the batter got out', () => {
    expect(text({ kind: 'caught', player: 'A Bat', fielder: 'C Safe' })).toEqual({
      title: 'Wicket! MM 120/5 (15.2)',
      body: 'A Bat is out, caught by C Safe. Bowler: B Quick.',
    });
    expect(text({ kind: 'bowled', player: 'A Bat', fielder: null })?.body).toBe(
      'A Bat is out, bowled. Bowler: B Quick.',
    );
  });

  it('gives the bowler no credit for a run-out', () => {
    expect(text({ kind: 'run_out', player: 'A Bat', fielder: 'C Safe' })?.body).toBe(
      'A Bat is out, run out by C Safe.',
    );
  });

  it('has nothing to say about other balls', () => {
    expect(text(null)).toBeNull();
  });
});

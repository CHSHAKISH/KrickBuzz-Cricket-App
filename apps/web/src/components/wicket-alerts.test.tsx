import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WicketAlerts } from './wicket-alerts.js';

const SUBSCRIPTION = { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'k', auth: 'a' } };
let permission: NotificationPermission;
let subscribed: boolean;
let calls: string[];
let answer: () => Response;

const subscription = {
  ...SUBSCRIPTION,
  toJSON: () => SUBSCRIPTION,
  unsubscribe: () => {
    subscribed = false;
    return Promise.resolve(true);
  },
};

beforeEach(() => {
  localStorage.clear();
  permission = 'default';
  subscribed = false;
  calls = [];
  answer = () => Response.json({ run: 4 }, { status: 201 });
  vi.stubGlobal('fetch', (path: string, { method }: RequestInit) => {
    calls.push(`${method ?? ''} ${path}`);
    return Promise.resolve(path.endsWith('key') ? Response.json({ publicKey: 'BK' }) : answer());
  });
  vi.stubGlobal('PushManager', vi.fn());
  vi.stubGlobal('Notification', {
    get permission() {
      return permission;
    },
    requestPermission: () => {
      if (permission === 'default') permission = 'granted';
      return Promise.resolve(permission);
    },
  });
  const registration = {
    pushManager: {
      getSubscription: () => Promise.resolve(subscribed ? subscription : null),
      subscribe: () => {
        subscribed = true;
        return Promise.resolve(subscription);
      },
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: () => Promise.resolve(registration),
      ready: Promise.resolve(registration),
    },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

const button = (checked: boolean) =>
  screen.findByRole('switch', { name: 'Wicket alerts', checked });

describe('WicketAlerts', () => {
  it('is off until the fan turns it on, and can be turned off again', async () => {
    render(<WicketAlerts run={4} />);
    expect(calls).toEqual([]);
    fireEvent.click(await button(false));
    fireEvent.click(await button(true));
    await button(false);

    expect(subscribed).toBe(false);
    expect(calls).toEqual([
      'GET /api/alerts/key',
      'POST /api/matches/demo/alerts',
      'DELETE /api/matches/demo/alerts',
    ]);
  });

  it('remembers the choice, but only for this match', async () => {
    render(<WicketAlerts run={4} />);
    fireEvent.click(await button(false));
    await button(true);
    cleanup();
    render(<WicketAlerts run={4} />);
    await button(true);
    cleanup();
    render(<WicketAlerts run={5} />);
    await button(false);
  });

  it('explains what to do when notifications are blocked', async () => {
    permission = 'denied';
    render(<WicketAlerts run={4} />);
    fireEvent.click(await button(false));

    expect(await screen.findByText(/Notifications are blocked/)).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('shows the reason when the server refuses', async () => {
    answer = () =>
      Response.json({ error: { code: 'ALERTS_FULL', message: 'Too many fans.' } }, { status: 503 });
    render(<WicketAlerts run={4} />);
    fireEvent.click(await button(false));

    expect(await screen.findByText('Too many fans.')).toBeTruthy();
    await button(false);
  });

  it('tells iPhone users to install the app first, and hides where nothing can work', () => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla (iPhone)');
    render(<WicketAlerts run={4} />);
    expect(screen.getByText(/Add to Home Screen/)).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();

    agent.mockReturnValue('Old browser');
    cleanup();
    const { container } = render(<WicketAlerts run={4} />);
    expect(container.childElementCount).toBe(0);
    agent.mockRestore();
  });
});

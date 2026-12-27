import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './styles/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.js';
import { SessionStore } from './auth/session-store.js';
import { MatchStore } from './match/match-store.js';

const match = new MatchStore('demo');
match.start();
const session = new SessionStore();
session.start();

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');
// Not in development, where it would keep showing old code.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Without it the app still works, only not offline.
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}
createRoot(root).render(
  <StrictMode>
    <App match={match} session={session} />
  </StrictMode>,
);

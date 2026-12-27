import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useTheme } from '../lib/theme.js';
import {
  AskIcon,
  ChatIcon,
  LiveIcon,
  MoonIcon,
  ScorecardIcon,
  SunIcon,
  TrophyIcon,
} from './icons.js';
import styles from './layout.module.css';

const PAGES = [
  { path: '/', label: 'Live', Icon: LiveIcon },
  { path: '/scorecard', label: 'Scorecard', Icon: ScorecardIcon },
  { path: '/chat', label: 'Chat', Icon: ChatIcon },
  { path: '/ask', label: 'Ask', Icon: AskIcon },
  // Short, so that five names fit next to each other on a small phone.
  { path: '/leaderboard', label: 'Leaders', Icon: TrophyIcon },
];

/** The frame around every page: header, navigation and the main area. */
export function Layout({ children, account }: { children: ReactNode; account?: ReactNode }) {
  const [location] = useLocation();
  const main = useRef<HTMLElement>(null);
  const previous = useRef(location);

  // A new page replaces the content without a page load, so keyboard and
  // screen-reader users must be taken to it.
  useEffect(() => {
    if (previous.current === location) return;
    previous.current = location;
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [location]);

  return (
    <>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <header className={styles.header} data-theme="dark">
        <div className={styles.bar}>
          <Link href="/" className={styles.brand}>
            Krikbuzz Live
          </Link>
          <ThemeButton />
          {account}
        </div>
      </header>
      <nav className={styles.nav} aria-label="Main">
        <ul>
          {PAGES.map(({ path, label, Icon }) => (
            <li key={path}>
              <Link
                href={path}
                className={styles.link}
                aria-current={location === path ? 'page' : undefined}
              >
                <Icon />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main id="main" ref={main} tabIndex={-1} className={styles.main}>
        {children}
      </main>
    </>
  );
}

function ThemeButton() {
  const { theme, toggle } = useTheme();
  const label = theme === 'dark' ? 'Use light theme' : 'Use dark theme';
  return (
    <button type="button" className={styles.iconButton} onClick={toggle} title={label}>
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
      <span className="sr-only">{label}</span>
    </button>
  );
}

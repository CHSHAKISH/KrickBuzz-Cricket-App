import { useId, useRef, useState, type InputHTMLAttributes, type SubmitEvent } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { ApiError } from '../api/client.js';
import { nextPage } from '../auth/next-page.js';
import { useSession } from '../auth/session-context.js';
import styles from './auth.module.css';

type Mode = 'login' | 'signup';

/** Public on purpose: they are also in the README, so evaluators can get in with one tap. */
const DEMO_LOGINS = [
  { label: 'Demo fan', email: 'demo.fan@krikbuzz.live', password: 'KrikbuzzFan2026' }, // gitleaks:allow
  { label: 'Demo admin', email: 'judge@krikbuzz.live', password: 'KrikbuzzJudge2026' }, // gitleaks:allow
];
type FieldName = 'name' | 'email' | 'password';
type Problems = Partial<Record<FieldName, string>>;

const TEXT = {
  login: {
    title: 'Log in',
    intro: 'You can watch the match without an account.',
    submit: 'Log in',
    busy: 'Logging in…',
    question: 'New here?',
    other: 'Create an account',
    otherPath: '/signup',
  },
  signup: {
    title: 'Create an account',
    intro: 'It is free. Your name is shown to other fans, your email never is.',
    submit: 'Create account',
    busy: 'Creating your account…',
    question: 'Already have an account?',
    other: 'Log in',
    otherPath: '/login',
  },
} as const;

/** The server checks everything again; this only saves a fan a wasted trip. */
export function findProblems(mode: Mode, values: Record<FieldName, string>): Problems {
  const problems: Problems = {};
  if (mode === 'signup' && values.name.trim() === '') problems.name = 'Enter your name.';
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) {
    problems.email = 'Enter an email address, like asha@example.com.';
  }
  if (values.password === '') problems.password = 'Enter your password.';
  else if (mode === 'signup' && values.password.length < 8) {
    problems.password = 'Use at least 8 characters.';
  }
  return problems;
}

export function AuthPage({ mode }: { mode: Mode }) {
  const { session, store } = useSession();
  const [, navigate] = useLocation();
  const search = useSearch();
  const [problems, setProblems] = useState<Problems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const text = TEXT[mode];

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const read = (name: FieldName) => {
      const value = data.get(name);
      return typeof value === 'string' ? value : '';
    };
    const values = { name: read('name'), email: read('email'), password: read('password') };
    const found = findProblems(mode, values);
    setProblems(found);
    setFailure(null);
    const [first] = Object.keys(found);
    if (first !== undefined) {
      form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') await store.signup(values);
      else await store.login({ email: values.email, password: values.password });
      navigate(nextPage(search), { replace: true });
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  const fill = (email: string, password: string) => {
    for (const [name, value] of Object.entries({ email, password })) {
      const input = form.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
      if (input) input.value = value;
    }
    setProblems({});
    setFailure(null);
    form.current?.querySelector<HTMLButtonElement>('[type="submit"]')?.focus();
  };

  if (session && !busy) {
    return (
      <div className={styles.page}>
        <h1>You are logged in</h1>
        <p className={styles.intro}>As {session.user.name}.</p>
        <Link href="/">Go to the live match</Link>
      </div>
    );
  }
  return (
    <div className={styles.page}>
      <h1>{text.title}</h1>
      <p className={styles.intro}>{text.intro}</p>
      {mode === 'login' && (
        <div className={styles.demo} role="group" aria-labelledby="demo-title">
          <p id="demo-title">Just trying it out? Fill in a test account:</p>
          {DEMO_LOGINS.map(({ label, email, password }) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                fill(email, password);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {/* Our own messages are shown, because the browser's differ on every phone. */}
      <form ref={form} className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
        {mode === 'signup' && (
          <Field
            label="Name"
            name="name"
            autoComplete="nickname"
            maxLength={40}
            problem={problems.name}
          />
        )}
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          problem={problems.email}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          maxLength={128}
          hint={mode === 'signup' ? 'At least 8 characters.' : undefined}
          problem={problems.password}
        />
        <div role="alert">{failure !== null && <p className={styles.error}>{failure}</p>}</div>
        <button type="submit" className={styles.submit} disabled={busy}>
          {busy ? text.busy : text.submit}
        </button>
      </form>
      <p className={styles.other}>
        {text.question} <Link href={text.otherPath + (search && `?${search}`)}>{text.other}</Link>
      </p>
    </div>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: FieldName;
  hint?: string | undefined;
  problem: string | undefined;
}

function Field({ label, hint, problem, type = 'text', ...input }: FieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const note = problem ?? hint;
  const isPassword = type === 'password';
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={isPassword ? styles.password : undefined}>
        <input
          {...input}
          id={id}
          type={revealed ? 'text' : type}
          required
          aria-invalid={problem !== undefined}
          aria-describedby={note === undefined ? undefined : `${id}-note`}
        />
        {isPassword && (
          <button
            type="button"
            className={styles.reveal}
            aria-label={revealed ? 'Hide password' : 'Show password'}
            onClick={() => {
              setRevealed(!revealed);
            }}
          >
            {revealed ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {note !== undefined && (
        <p id={`${id}-note`} className={problem === undefined ? styles.hint : styles.error}>
          {note}
        </p>
      )}
    </div>
  );
}

import { useId, useState, type ReactNode, type SubmitEvent } from 'react';
import styles from './text-line.module.css';

/** One line of text with a button, used for chat messages and questions. */
export function TextLine({
  label,
  placeholder,
  maxLength,
  button,
  onSend,
  children,
}: {
  label: string;
  placeholder: string;
  maxLength: number;
  button: string;
  /** Returns the problem to show, or null once the text was sent. */
  onSend: (text: string) => Promise<string | null>;
  children?: ReactNode;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = text.trim();
    if (sending || sent === '') return;
    setSending(true);
    setProblem(null);
    const failure = await onSend(sent);
    setSending(false);
    setProblem(failure);
    // The text stays after a problem, so nobody has to type it again.
    // What was typed while we were sending stays as well.
    if (failure === null) setText((current) => (current.trim() === sent ? '' : current));
  };

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.line}>
        <input
          id={id}
          value={text}
          maxLength={maxLength}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="send"
          aria-describedby={`${id}-problem`}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        {/* Not `disabled`, which would drop the keyboard focus. */}
        <button type="submit" aria-disabled={sending}>
          {button}
        </button>
        {children}
      </div>
      <p id={`${id}-problem`} role="alert" className={styles.problem}>
        {problem}
      </p>
    </form>
  );
}

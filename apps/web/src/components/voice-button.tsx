import { useEffect, useRef, useState } from 'react';
import { allowSpeaking, listen, speak, stopSpeaking, VoiceError } from '../voice/voice.js';
import { MicIcon, StopIcon } from './icons.js';
import styles from './voice-button.module.css';

type State = 'idle' | 'listening' | 'answering';

const LABELS: Record<State, string> = {
  idle: 'Ask by voice',
  listening: 'Stop listening',
  answering: 'Stop the answer',
};

/** Hears one question, and reads the answer aloud. A second tap stops it at any point. */
export function VoiceButton({
  onQuestion,
  onProblem,
}: {
  /** Returns the answer to read, or null if there is none. */
  onQuestion: (question: string) => Promise<string | null>;
  onProblem: (problem: string | null) => void;
}) {
  const [state, setState] = useState<State>('idle');
  const running = useRef<AbortController>(null);

  const stop = () => {
    running.current?.abort();
    running.current = null;
    stopSpeaking();
  };
  // Nobody wants a voice from a page they have left.
  useEffect(() => stop, []);

  const start = async () => {
    const control = new AbortController();
    running.current = control;
    const isCurrent = () => running.current === control;
    onProblem(null);
    allowSpeaking();
    setState('listening');
    try {
      const question = await listen(control.signal);
      if (question === null) return;
      setState('answering');
      const answer = await onQuestion(question);
      if (answer !== null && isCurrent()) await speak(answer);
    } catch (error) {
      onProblem(error instanceof VoiceError ? error.message : 'Voice did not work. Please type.');
    } finally {
      // After a stop, a newer question may already be running.
      if (isCurrent()) setState('idle');
    }
  };

  return (
    <>
      <button
        type="button"
        className={styles.button}
        data-state={state}
        aria-label={LABELS[state]}
        title={LABELS[state]}
        onClick={() => {
          if (state === 'idle') void start();
          else {
            stop();
            setState('idle');
          }
        }}
      >
        {state === 'idle' ? <MicIcon /> : <StopIcon />}
      </button>
      <span role="status" className="sr-only">
        {state === 'listening' && 'Listening'}
      </span>
    </>
  );
}

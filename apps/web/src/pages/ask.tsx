import { MAX_QUESTION_LENGTH, type Answer } from '@krikbuzz/shared';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import { TextLine } from '../components/text-line.js';
import { VoiceButton } from '../components/voice-button.js';
import { canListen } from '../voice/voice.js';
import styles from './talk.module.css';

const IDEAS = [
  'Who is the top scorer?',
  'What is the run rate?',
  'Who has the most wickets?',
  'Who is winning?',
];

interface Exchange {
  id: number;
  question: string;
  /** Null while we wait. */
  answer: Answer | null;
}

export function AskPage() {
  const [exchanges, setExchanges] = useState<readonly Exchange[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const newest = useRef<HTMLLIElement>(null);
  const waiting = exchanges[0]?.answer === null;

  // On a phone the answer could otherwise appear outside the visible part of the page.
  useEffect(() => {
    newest.current?.scrollIntoView({ block: 'nearest' });
  }, [exchanges]);

  /** Either the answer, or a problem to show. */
  const ask = async (question: string): Promise<{ answer?: string; problem?: string }> => {
    const id = (exchanges[0]?.id ?? 0) + 1;
    setProblem(null);
    setExchanges((list) => [{ id, question, answer: null }, ...list]);
    try {
      const answer = await api<Answer>('/api/matches/demo/ask', {
        method: 'POST',
        body: { question },
      });
      setExchanges((list) => list.map((item) => (item.id === id ? { ...item, answer } : item)));
      return { answer: answer.answer };
    } catch (error) {
      setExchanges((list) => list.filter((item) => item.id !== id));
      const known = error instanceof ApiError;
      return { problem: known ? error.message : 'Something went wrong. Try again.' };
    }
  };
  const askAloud = async (spoken: string) => {
    if (waiting) {
      setProblem('One moment. The last question is still being answered.');
      return null;
    }
    const { answer, problem: failure } = await ask(spoken.slice(0, MAX_QUESTION_LENGTH));
    setProblem(failure ?? null);
    return answer ?? failure ?? null;
  };
  const askIdea = async (idea: string) => {
    if (!waiting) setProblem((await ask(idea)).problem ?? null);
  };

  return (
    <div className={styles.page}>
      <h1>Ask the match</h1>
      <p className={styles.note}>
        AI works out what you mean. Every number in the answer comes from the saved balls.
        {canListen() && ' Tap the microphone to ask aloud and hear the answer.'}
      </p>
      <TextLine
        label="Your question"
        placeholder="Who is the top scorer?"
        maxLength={MAX_QUESTION_LENGTH}
        button="Ask"
        onSend={async (question) => (await ask(question)).problem ?? null}
      >
        {canListen() && <VoiceButton onQuestion={askAloud} onProblem={setProblem} />}
      </TextLine>
      <p role="alert" className={styles.failure}>
        {problem}
      </p>
      <p role="status" className="sr-only">
        {waiting ? 'Looking it up' : exchanges[0]?.answer?.answer}
      </p>
      {exchanges.length > 0 && (
        <ol className={styles.list} aria-label="Your questions, newest first">
          {exchanges.map(({ id, question, answer }, index) => (
            <li key={id} ref={index === 0 ? newest : undefined}>
              <p className={styles.question}>{question}</p>
              <p className={answer?.answered === false ? styles.note : undefined}>
                {answer?.answer ?? 'Looking it up…'}
              </p>
            </li>
          ))}
        </ol>
      )}
      <ul className={styles.ideas} aria-label="Questions to try">
        {IDEAS.map((idea) => (
          <li key={idea}>
            <button type="button" aria-disabled={waiting} onClick={() => void askIdea(idea)}>
              {idea}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { MAX_CHAT_LENGTH, type ChatMessage, type LiveMessage } from '@krikbuzz/shared';
import { Link } from 'wouter';
import { api, ApiError } from '../api/client.js';
import { useSession } from '../auth/session-context.js';
import { TextLine } from '../components/text-line.js';
import { useLiveList, type LiveList } from '../lib/use-live-list.js';
import styles from './talk.module.css';

const PATH = '/api/matches/demo/chat';
/** Older ones are dropped, so a long evening does not slow down the phone. */
const SHOWN = 150;

/** Newest first, like the ball-by-ball list. */
const CHAT: LiveList<ChatMessage> = {
  path: PATH,
  read: (answer) => (answer as { messages: ChatMessage[] }).messages,
  pick: (message: LiveMessage) => (message.type === 'chat' ? message : null),
  merge: (list, added) =>
    [...new Map([...list, ...added].map((message) => [message.id, message])).values()]
      .sort((a, b) => b.id - a.id)
      .slice(0, SHOWN),
};

const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export function ChatPage() {
  const { session, store } = useSession();
  const { items: messages, error, reload, add } = useLiveList(CHAT);

  const send = async (text: string): Promise<string | null> => {
    if (!session) return null;
    try {
      const { message } = await api<{ message: ChatMessage }>(PATH, {
        method: 'POST',
        body: { text },
        token: session.token,
      });
      add(message);
      return null;
    } catch (problem) {
      if (!(problem instanceof ApiError)) return 'Something went wrong. Try again.';
      if (problem.status === 401) store.logout();
      return problem.status === 429
        ? 'You are writing very fast. Wait a few seconds and send it again.'
        : problem.message;
    }
  };

  return (
    <div className={styles.page}>
      <h1>Fan chat</h1>
      {session ? (
        <TextLine
          label="Your message"
          placeholder="What a match!"
          maxLength={MAX_CHAT_LENGTH}
          button="Send"
          onSend={send}
        />
      ) : (
        <p className={styles.note}>
          Everyone can read the chat. <Link href="/login?next=/chat">Log in to write</Link>
        </p>
      )}
      {messages === null && error === null && <p role="status">Loading the chat…</p>}
      {error !== null && (
        <div role="alert" className={styles.problem}>
          <p>{error}</p>
          <button type="button" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {messages?.length === 0 && (
        <p className={styles.note}>No messages yet. Say hello to the other fans.</p>
      )}
      {messages && messages.length > 0 && (
        <ol className={styles.list} aria-label="Messages, newest first">
          {messages.map(({ id, user, text, at }) => (
            <li key={id} className={user.id === session?.user.id ? styles.mine : undefined}>
              <p className={styles.who}>
                <strong>
                  {user.name}
                  {user.id === session?.user.id && ' (you)'}
                </strong>{' '}
                <time dateTime={at}>{clock.format(new Date(at))}</time>
              </p>
              <p dir="auto">{text}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

import type { LiveMessage, Summary } from '@krikbuzz/shared';
import { useLiveList, type LiveList } from '../lib/use-live-list.js';
import styles from './innings-story.module.css';

const keyOf = ({ run, innings }: Summary) => run * 2 + innings;

/** Newest first. The AI version of a story replaces our own, never the other way round. */
const STORIES: LiveList<Summary> = {
  path: '/api/matches/demo/summaries',
  read: (answer) => (answer as { summaries: Summary[] }).summaries,
  pick: (message: LiveMessage) => (message.type === 'summary' ? message : null),
  merge: (list, added) => {
    const stories = new Map<number, Summary>();
    for (const story of [...list, ...added]) {
      if (!stories.get(keyOf(story))?.byAi) stories.set(keyOf(story), story);
    }
    return [...stories.values()].sort((a, b) => keyOf(b) - keyOf(a)).slice(0, 4);
  },
};

const titleOf = ({ battingTeam }: Summary) => `${battingTeam.name} innings`;

/** The innings that finished last, closed until the fan opens it. */
export function InningsStory() {
  const { items } = useLiveList(STORIES);
  const newest = items?.[0];
  // Nothing is shown while loading or after an error: the match below matters more.
  if (!newest) return null;
  return (
    <details className={styles.card}>
      <summary>Story of the {titleOf(newest)}</summary>
      <Story story={newest} />
    </details>
  );
}

/** The stories of the last two matches. */
export function InningsStories() {
  const { items } = useLiveList(STORIES);
  if (!items || items.length === 0) return null;
  return (
    <section className={styles.stories} aria-labelledby="stories-title">
      <h2 id="stories-title">Finished innings</h2>
      {items.map((story) => (
        <article key={keyOf(story)} className={styles.card}>
          <h3>{titleOf(story)}</h3>
          <Story story={story} />
        </article>
      ))}
    </section>
  );
}

function Story({ story: { text, highlights, byAi } }: { story: Summary }) {
  return (
    <div className={styles.story}>
      <p>{text}</p>
      <ul>
        {highlights.map(({ title, detail }) => (
          <li key={detail}>
            <strong>{title}</strong>
            <span>{detail}</span>
          </li>
        ))}
      </ul>
      {byAi && <p className={styles.source}>Headlines by AI, numbers from the saved balls.</p>}
    </div>
  );
}

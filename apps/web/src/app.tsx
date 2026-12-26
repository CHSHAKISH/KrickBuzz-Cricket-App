import { Link, Route, Switch } from 'wouter';
import { ErrorBoundary } from './components/error-boundary.js';
import { Layout } from './components/layout.js';
import { Message } from './components/message.js';
import { MatchProvider } from './match/match-context.js';
import type { MatchStore } from './match/match-store.js';
import { LivePage } from './pages/live.js';
import { MatchPage } from './pages/match-page.js';
import { ScorecardPage } from './pages/scorecard.js';

export function App({ match }: { match: MatchStore }) {
  return (
    <MatchProvider store={match}>
      <Layout>
        <ErrorBoundary>
          <Switch>
            <Route path="/">
              <MatchPage>{(state) => <LivePage match={state} />}</MatchPage>
            </Route>
            <Route path="/scorecard">
              <MatchPage>{(state) => <ScorecardPage match={state} />}</MatchPage>
            </Route>
            <Route>
              <Message title="This page does not exist">
                <p>The link may be old or mistyped.</p>
                <Link href="/">Go to the live match</Link>
              </Message>
            </Route>
          </Switch>
        </ErrorBoundary>
      </Layout>
    </MatchProvider>
  );
}

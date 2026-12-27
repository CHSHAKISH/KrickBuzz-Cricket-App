import { useState } from 'react';
import { Link, Route, Switch } from 'wouter';
import { SessionProvider } from './auth/session-context.js';
import type { SessionStore } from './auth/session-store.js';
import { Account } from './components/account.js';
import { ErrorBoundary } from './components/error-boundary.js';
import { Layout } from './components/layout.js';
import { Message } from './components/message.js';
import { MatchProvider } from './match/match-context.js';
import type { MatchStore } from './match/match-store.js';
import { AskPage } from './pages/ask.js';
import { AuthPage } from './pages/auth.js';
import { ChatPage } from './pages/chat.js';
import { LeaderboardPage } from './pages/leaderboard.js';
import { LivePage } from './pages/live.js';
import { MatchPage } from './pages/match-page.js';
import { ScorecardPage } from './pages/scorecard.js';
import { PredictionProvider } from './predictions/prediction-context.js';
import { PredictionStore } from './predictions/prediction-store.js';

export function App({ match, session }: { match: MatchStore; session: SessionStore }) {
  const [predictions] = useState(() => new PredictionStore('demo', match, session));
  return (
    <SessionProvider store={session}>
      <MatchProvider store={match}>
        <PredictionProvider store={predictions}>
          <Layout account={<Account />}>
            <ErrorBoundary>
              <Switch>
                <Route path="/">
                  <MatchPage>{(state) => <LivePage match={state} />}</MatchPage>
                </Route>
                <Route path="/scorecard">
                  <MatchPage>{(state) => <ScorecardPage match={state} />}</MatchPage>
                </Route>
                <Route path="/chat">
                  <MatchPage>{() => <ChatPage />}</MatchPage>
                </Route>
                <Route path="/ask">
                  <MatchPage>{() => <AskPage />}</MatchPage>
                </Route>
                <Route path="/leaderboard">
                  <LeaderboardPage />
                </Route>
                {/* The keys give each form a clean start. */}
                <Route path="/login">
                  <AuthPage key="login" mode="login" />
                </Route>
                <Route path="/signup">
                  <AuthPage key="signup" mode="signup" />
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
        </PredictionProvider>
      </MatchProvider>
    </SessionProvider>
  );
}

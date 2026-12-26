import { Link, Route, Switch } from 'wouter';
import { Layout } from './components/layout.js';
import { Message } from './components/message.js';

export function App() {
  return (
    <Layout>
      <Switch>
        <Route path="/">
          <Message title="The live match appears here" />
        </Route>
        <Route path="/scorecard">
          <Message title="The scorecard appears here" />
        </Route>
        <Route>
          <Message title="This page does not exist">
            <p>The link may be old or mistyped.</p>
            <Link href="/">Go to the live match</Link>
          </Message>
        </Route>
      </Switch>
    </Layout>
  );
}

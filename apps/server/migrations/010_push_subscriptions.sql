-- Phones that asked for wicket alerts. They need no account, so there is no user here.
CREATE TABLE push_subscriptions (
  endpoint     text PRIMARY KEY CHECK (length(endpoint) <= 1000),
  match_id     text NOT NULL REFERENCES matches (id),
  -- Alerts end with this run, because the matches never stop.
  run          integer NOT NULL,
  p256dh       text NOT NULL,
  auth         text NOT NULL,
  last_sent_at timestamptz
);

CREATE INDEX push_subscriptions_run ON push_subscriptions (match_id, run);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

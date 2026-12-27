-- Only messages that passed moderation. Blocked ones are not kept anywhere.
CREATE TABLE chat_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id   text NOT NULL REFERENCES matches (id),
  user_id    uuid NOT NULL REFERENCES users (id),
  text       text NOT NULL CHECK (length(text) BETWEEN 1 AND 400),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX chat_messages_newest ON chat_messages (match_id, id DESC);

-- When each fan last tried to send something. It lives here and not in the memory of a
-- server, so a fan cannot send twice as much by reaching both servers.
CREATE TABLE chat_attempts (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  times   timestamptz[] NOT NULL
);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_attempts ENABLE ROW LEVEL SECURITY;

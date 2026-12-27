CREATE TABLE innings_summaries (
  match_id   text NOT NULL,
  run        integer NOT NULL,
  innings    smallint NOT NULL,
  text       text NOT NULL,
  -- [{"title": "...", "detail": "..."}], always three.
  highlights jsonb NOT NULL CHECK (jsonb_array_length(highlights) = 3),
  -- Which AI model wrote it; null while it has only our own words.
  model      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, run, innings),
  FOREIGN KEY (match_id, run, innings) REFERENCES innings (match_id, run, innings)
);

ALTER TABLE innings_summaries ENABLE ROW LEVEL SECURITY;

-- Only lines the AI wrote live, for the moments that matter. Every other line is worked
-- out from its ball, so storing it would only cost space.
CREATE TABLE commentary (
  match_id   text NOT NULL,
  seq        integer NOT NULL,
  text       text NOT NULL CHECK (length(text) BETWEEN 1 AND 200),
  model      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq),
  -- Cleaned up together with its ball.
  FOREIGN KEY (match_id, seq) REFERENCES balls (match_id, seq) ON DELETE CASCADE
);

ALTER TABLE commentary ENABLE ROW LEVEL SECURITY;

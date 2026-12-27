CREATE TABLE predictions (
  match_id   text NOT NULL REFERENCES matches (id),
  run        integer NOT NULL CHECK (run >= 1),
  innings    smallint NOT NULL CHECK (innings IN (1, 2)),
  over       smallint NOT NULL CHECK (over BETWEEN 1 AND 20),
  user_id    uuid NOT NULL REFERENCES users (id),
  bucket     text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'scored', 'void')),
  runs       smallint CHECK (runs >= 0),
  points     smallint CHECK (points >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- One prediction per fan per over, however many requests arrive at once.
  PRIMARY KEY (match_id, run, innings, over, user_id),
  CHECK ((status = 'scored') = (runs IS NOT NULL)),
  CHECK ((status = 'scored') = (points IS NOT NULL))
);

-- Finds the overs still to be scored without reading the scored ones.
CREATE INDEX predictions_open ON predictions (match_id, run, innings, over) WHERE status = 'open';
-- Serves the leaderboard and each fan's own page.
CREATE INDEX predictions_by_fan ON predictions (match_id, user_id, run);

ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;

-- Saves a prediction unless its over has started.
--
-- FOR SHARE is what makes the lock exact. Saving a ball updates the same row, so either
-- the ball is saved first and we see it, or it waits until we have finished. Each
-- statement in a function sees everything saved before it, which one long statement
-- would not. The lock lasts only for this one call, so it does not hold up the match.
CREATE FUNCTION place_prediction(
  p_match_id text, p_user_id uuid, p_run integer, p_innings smallint, p_over smallint,
  p_bucket text, OUT outcome text, OUT placed_run integer
) LANGUAGE plpgsql AS $$
DECLARE
  newest_seq   integer;
  last_run     integer;
  last_innings integer;
  last_over    integer;
  innings_over boolean;
BEGIN
  SELECT m.last_seq, m.current_run INTO newest_seq, last_run
  FROM matches m WHERE m.id = p_match_id FOR SHARE;
  IF NOT FOUND THEN
    outcome := 'match_not_found';
    RETURN;
  END IF;

  SELECT b.innings, b.over, i.end_reason IS NOT NULL
  INTO last_innings, last_over, innings_over
  FROM balls b
  JOIN innings i ON i.match_id = b.match_id AND i.run = b.run AND i.innings = b.innings
  WHERE b.match_id = p_match_id AND b.seq = newest_seq;

  IF NOT FOUND THEN
    last_innings := 1;
    last_over := 0;
  ELSIF innings_over THEN
    -- What comes next is the first over of the second innings, or of a new run.
    IF last_innings = 2 THEN
      last_run := last_run + 1;
    END IF;
    last_innings := 3 - last_innings;
    last_over := 0;
  END IF;

  placed_run := COALESCE(p_run, last_run);
  IF placed_run > last_run + 1 THEN
    outcome := 'too_early';
  ELSIF (placed_run, p_innings::integer, p_over::integer) <= (last_run, last_innings, last_over) THEN
    outcome := 'locked';
  ELSE
    INSERT INTO predictions (match_id, run, innings, over, user_id, bucket)
    VALUES (p_match_id, placed_run, p_innings, p_over, p_user_id, p_bucket)
    ON CONFLICT DO NOTHING;
    outcome := CASE WHEN FOUND THEN 'placed' ELSE 'duplicate' END;
  END IF;
END
$$;

-- Supabase can offer functions through its web API. Only our server may use this one.
REVOKE EXECUTE ON FUNCTION place_prediction FROM PUBLIC;

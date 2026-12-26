CREATE TABLE matches (
  id          text PRIMARY KEY,
  title       text NOT NULL,
  -- Source of the next ball number. Updating it locks the row, so balls get numbers one at a time.
  last_seq    integer NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  -- Which play-through of an endless match is in progress.
  current_run integer NOT NULL DEFAULT 1 CHECK (current_run >= 1),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE innings (
  match_id     text NOT NULL REFERENCES matches (id),
  run          integer NOT NULL,
  innings      smallint NOT NULL CHECK (innings IN (1, 2)),
  batting_team text NOT NULL,
  bowling_team text NOT NULL,
  target       integer CHECK (target > 0),
  runs         integer NOT NULL CHECK (runs >= 0),
  wickets      smallint NOT NULL CHECK (wickets BETWEEN 0 AND 10),
  legal_balls  smallint NOT NULL CHECK (legal_balls BETWEEN 0 AND 120),
  end_reason   text CHECK (end_reason IN ('target_reached', 'all_out', 'overs_complete')),
  PRIMARY KEY (match_id, run, innings)
);

CREATE TABLE balls (
  match_id          text NOT NULL REFERENCES matches (id),
  seq               integer NOT NULL CHECK (seq > 0),
  run               integer NOT NULL,
  innings           smallint NOT NULL CHECK (innings IN (1, 2)),
  over              smallint NOT NULL CHECK (over BETWEEN 1 AND 20),
  ball              smallint NOT NULL CHECK (ball BETWEEN 1 AND 6),
  striker           text NOT NULL,
  non_striker       text NOT NULL,
  bowler            text NOT NULL,
  bat_runs          smallint NOT NULL CHECK (bat_runs BETWEEN 0 AND 6),
  extra_kind        text CHECK (extra_kind IN ('wide', 'no_ball', 'bye', 'leg_bye')),
  extra_runs        smallint CHECK (extra_runs > 0),
  wicket_kind       text CHECK (wicket_kind IN ('bowled', 'caught', 'lbw', 'run_out', 'stumped')),
  wicket_end        text CHECK (wicket_end IN ('striker', 'non_striker')),
  fielder           text,
  -- The total straight after this ball, so replay needs no recalculation.
  score_runs        integer NOT NULL CHECK (score_runs >= 0),
  score_wickets     smallint NOT NULL CHECK (score_wickets BETWEEN 0 AND 10),
  score_legal_balls smallint NOT NULL CHECK (score_legal_balls BETWEEN 0 AND 120),
  created_at        timestamptz NOT NULL DEFAULT now(),
  -- Also the index that serves "every ball after seq".
  PRIMARY KEY (match_id, seq),
  CHECK ((extra_kind IS NULL) = (extra_runs IS NULL)),
  CHECK ((wicket_kind IS NULL) = (wicket_end IS NULL))
);

CREATE INDEX balls_by_run ON balls (match_id, run, seq);

-- Whoever holds the unexpired lease is the only process producing balls.
CREATE TABLE simulator_lease (
  match_id   text PRIMARY KEY REFERENCES matches (id),
  holder     text NOT NULL,
  expires_at timestamptz NOT NULL
);

INSERT INTO matches (id, title) VALUES ('demo', 'Krikbuzz Premier Demo T20');

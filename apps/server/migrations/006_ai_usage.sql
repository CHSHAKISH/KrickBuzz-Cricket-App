-- How many calls each feature has made to each AI model today. It is stored, because a
-- restart must not forget what was already used, and several servers share one allowance.
CREATE TABLE ai_usage (
  day     date NOT NULL,
  purpose text NOT NULL,
  model   text NOT NULL,
  calls   integer NOT NULL CHECK (calls >= 0),
  PRIMARY KEY (day, purpose, model)
);

ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;

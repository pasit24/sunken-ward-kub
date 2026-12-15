CREATE TABLE IF NOT EXISTS auth_challenges (
  nonce text PRIMARY KEY, wallet text NOT NULL, browser text NOT NULL, message text NOT NULL, until bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY, wallet text NOT NULL, until bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS accepted_quests (
  wallet text NOT NULL, day integer NOT NULL, PRIMARY KEY(wallet,day)
);
CREATE TABLE IF NOT EXISTS runs (
  id text PRIMARY KEY, wallet text NOT NULL, mode text NOT NULL, options jsonb NOT NULL,
  quest_day integer NOT NULL DEFAULT 0, created bigint NOT NULL, expires bigint NOT NULL,
  status text NOT NULL DEFAULT 'active', next_seq integer NOT NULL DEFAULT 0,
  input_count integer NOT NULL DEFAULT 0, tick_count integer NOT NULL DEFAULT 0, result jsonb
);
ALTER TABLE runs ADD COLUMN IF NOT EXISTS replay_version integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS runs_wallet_created ON runs(wallet,created DESC);
CREATE TABLE IF NOT EXISTS input_batches (
  run text NOT NULL REFERENCES runs(id), seq integer NOT NULL,
  offset_index integer NOT NULL, digest text NOT NULL, inputs jsonb NOT NULL, PRIMARY KEY(run,seq)
);
CREATE TABLE IF NOT EXISTS earned_daily (
  wallet text NOT NULL, day integer NOT NULL, run text UNIQUE NOT NULL REFERENCES runs(id), PRIMARY KEY(wallet,day)
);

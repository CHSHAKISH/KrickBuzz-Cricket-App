# Krikbuzz Live

A real-time cricket match centre for the phone. Every ball reaches every fan within a second, a fan who loses the network catches up without missing one, and AI adds commentary, answers and moderation without ever inventing a number.

**Live:** <https://krikbuzz-live-pim8.onrender.com> · **Design and trade-offs:** [ARCHITECTURE.md](ARCHITECTURE.md)

A simulated T20 match (id `demo`) runs all day, with a ball every 2.3 seconds.

## For evaluators: try it in two minutes

Open the live link. Watching, the scorecard, Ask and the leaderboard need no login. To predict or chat, log in (or create your own account, no email is sent).

| Role  | Email                    | Password            |
| ----- | ------------------------ | ------------------- |
| Fan   | `demo.fan@krikbuzz.live` | `KrikbuzzFan2026`   |
| Admin | `judge@krikbuzz.live`    | `KrikbuzzJudge2026` |

These accounts are only for testing. The admin can do one thing extra: bowl balls at once with `POST /api/matches/demo/simulate`.

| Where         | Try this                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| **Live**      | The score moves by itself. Predict the next over. Turn on wicket alerts. After an innings, open its story |
| **Scorecard** | Batting, bowling, extras and fall of wickets. Turn on flight mode and reload: it still opens              |
| **Chat**      | Send a message, then an insult (it is refused). Six messages in 10 seconds: the sixth is refused          |
| **Ask**       | "Who is the top scorer?", then "How many people are in the stadium?" The microphone asks by voice         |
| **Leaders**   | Points for all matches or this match                                                                      |

The first visit after a quiet spell can take a few seconds.

## Feature status

| Feature                   | Status | Notes                                                                                                                            |
| ------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| M1 Auth and roles         | Done   | Argon2id, 24-hour tokens, role read from the database on each request                                                            |
| M2 Live feed              | Done   | Every ball has a sequence number without holes; score, overs and run rate are worked out from the balls                          |
| M3 Realtime and replay    | Done   | WebSocket; missed balls first and in order, then live ones                                                                       |
| M4 Predictions            | Done   | Locked by the database, one per fan and over, 10 / 3 / 0 points, live leaderboard                                                |
| M5 Fan chat               | Done   | 5 messages in 10 seconds (429), word lists plus AI moderation (422)                                                              |
| M6 Commentary and Ask     | Done   | See [what the AI does](#what-the-ai-does)                                                                                        |
| M7 Product quality        | Done   | Made for phones; loading, empty and error states; keyboard and screen reader; light and dark                                     |
| G1 Two servers with Redis | Done   | `docker-compose.scale.yml`, tested with 50 fans on every push. The live link runs one server, which is what the free plan allows |
| G2 Innings summary        | Done   | Three highlights after each innings                                                                                              |
| Bonus: offline scorecard  | Done   | Installable app; opens without a network and says how old the score is                                                           |
| Bonus: wicket alerts      | Done   | Web Push, only if the fan wants them, at most one every 2 minutes. On an iPhone the app must be on the home screen               |
| Bonus: voice "Ask"        | Done   | Needs a browser with speech recognition, such as Chrome or Safari                                                                |

## Run it locally

You need Node.js 24 and Docker.

```sh
cp .env.example .env
npm install
docker compose up -d --wait
npm run dev
```

Then open <http://localhost:5173>. The API runs beside it at <http://localhost:3000/api/health>.

[`.env.example`](.env.example) explains every setting and works as it is. The AI keys are optional: without them the match, chat and Ask still work, with ready-made text and simpler rules.

## Local logins

The live logins are [at the top](#for-evaluators-try-it-in-two-minutes). Locally, sign up as a fan, or use the admin `admin@krikbuzz.local` / `dev-only-admin-password` from `.env.example`. The server refuses to start in production with this example password.

## API

| Request                                                       | Login | Answer                                                |
| ------------------------------------------------------------- | ----- | ----------------------------------------------------- |
| `GET /api/health`                                             | -     | `{ "status": "ok" }`                                  |
| `POST /api/auth/signup` `{email, password, name}`             | -     | `{ "token", "user" }`                                 |
| `POST /api/auth/login` `{email, password}`                    | -     | `{ "token", "user" }`                                 |
| `GET /api/matches`                                            | -     | All matches with their score                          |
| `GET /api/matches/:id/balls?since=<seq>`                      | -     | `{ "balls": [...] }`, every ball after `seq`          |
| `GET /api/matches/:id/scorecard`                              | -     | Batters, bowlers, extras, fall of wickets             |
| `POST /api/matches/:id/predictions` `{innings, over, bucket}` | Fan   | 201; 409 if the over has started or was predicted     |
| `GET /api/matches/:id/leaderboard`                            | -     | The best 50 fans; `?scope=run` for this match only    |
| `POST /api/matches/:id/chat` `{text}`                         | Fan   | 201; 422 for abuse; 429 for the sixth message in 10 s |
| `POST /api/matches/:id/ask` `{question}`                      | -     | `{ "answer", "answered" }`                            |
| `POST /api/matches/:id/simulate` `{balls}`                    | Admin | Bowls up to 30 balls at once; 403 for fans            |
| `WS /ws?matchId=<id>&since=<seq>`                             | -     | Missed balls in order, then every live ball           |

Overs count from 1. `bucket` is `0-5`, `6-10` or `11+`. Every error looks like `{ "error": { "code", "message", "requestId" } }`.

## Tests

| Command                                | What it checks                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm test`                             | 722 unit and integration tests, with real Postgres and Redis                                             |
| `npm run test:contract`                | 27 tests of the required contract from outside, against any address                                      |
| `npm run test:e2e`                     | 13 journeys in Chrome, each on a phone and a desktop screen, including accessibility and working offline |
| `npm run load-test`                    | 50 fans, 10 of whom drop out and return: every ball, in order, within a second                           |
| `npm run eval-ask -w @krikbuzz/server` | 37 questions to the real AI models, compared with the right answers                                      |

GitHub runs all but the last on every push, together with formatting, lint, types and a scan of the whole history for secrets.

Contract, browser and load tests need a running server. This starts two, behind a load balancer and joined by Redis:

```sh
docker compose -f docker-compose.yml -f docker-compose.scale.yml up -d --build --wait
npm run load-test -- --url http://localhost:8080
CONTRACT_URL=http://localhost:8080 npm run test:contract
npm run test:e2e
```

To test the live link:

```sh
npm run load-test -- --url https://krikbuzz-live-pim8.onrender.com
CONTRACT_URL=https://krikbuzz-live-pim8.onrender.com npm run test:contract
```

On a public address the contract tests only read. `CONTRACT_WRITE=yes` adds the tests that create accounts, predictions and messages.

Measured on the live link with 50 fans connecting from India: every ball reached every fan, half of them within 0.1 seconds and the slowest after 0.26 seconds.

## What the AI does

The rule behind all of it: **AI chooses words or looks things up; our own code supplies every number.**

| Feature         | What the AI does                                                                         | What keeps it honest                                                                                        | Without AI                          |
| --------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Commentary      | Wrote the bank of lines used for every ball; writes a new one for some wickets and sixes | A checker in code refuses numbers, names and events that are not in the data of the ball                    | Every ball keeps its ready line     |
| Ask the match   | Turns the question into lookups from a fixed list                                        | Our code reads the saved balls and writes the sentence. The AI never sees a score, so it has none to invent | A word matcher for common questions |
| Moderation      | Judges messages that the word lists are not sure about                                   | It can only answer allowed or not allowed                                                                   | Doubtful messages are blocked       |
| Innings summary | Picks three of the facts we found and writes the headlines                               | Numbers are printed by our code; every headline is checked                                                  | Our own headlines                   |

About 37,500 balls are bowled each day, and the free plans allow a few hundred AI calls. So most lines were written by AI in advance, and the live calls go to big moments.

Models, in order: gpt-oss-120b, qwen3.8-27b and gpt-oss-20b on Groq, then gemini-3.5-flash-lite. If one fails or has used its daily share, the next one answers.

## AI usage log

This project was built with an AI assistant, and it uses AI while it runs.

**While building**

| Tool                    | Used for                                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code (Anthropic) | Planning, code, tests, reviews and documents, directed and approved step by step by the author. Its commits carry a `Co-Authored-By` line |
| Models on Groq          | First version of the commentary bank, through `tools/generate-commentary.ts`                                                              |
| Claude                  | Rewrote lines of that bank that had passed the checker but were wrong cricket, such as an lbw that was "caught out"                       |

**While running:** the features in the table above. The table `ai_usage` counts the calls per day, feature and model, and never stores what a fan wrote.

**What we learned from testing the AI**

- Told not to invent, models still did it dozens of times while writing the bank. So code checks every line, and instructions are never trusted alone.
- Ask gave the right answer to 36 of 36 test questions on 27 December 2026. After later changes to the instructions, a run answered almost only by Gemini gave 34 of 37: two calls failed because the service was overloaded, and one question got a true answer where a refusal was expected. No run stated a false fact.
- Moderation judged 19 of 19 test messages correctly.

## Known limits

- The live link runs on a free server with 0.1 CPU and 5 GB of traffic a month. That is enough for about 7,500 hours of watching.
- One server accepts 1,000 fans. [ARCHITECTURE.md](ARCHITECTURE.md#what-breaks-first-at-100000-fans) says what breaks first beyond that.
- Balls are kept for about two hours. A fan who was away longer gets the full current match instead.
- The checks for AI text know lists of words. An unusual wording could still pass, but never a number we did not supply.

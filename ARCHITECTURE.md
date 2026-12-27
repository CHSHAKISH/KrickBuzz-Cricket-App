# Architecture

## Overview

```mermaid
flowchart LR
  subgraph phone["Fan's phone"]
    app["React app<br/>works out the score from balls"]
    sw["Service worker<br/>offline copy, wicket alerts"]
  end
  subgraph server["Server (one or more)"]
    api["HTTP API"]
    hub["WebSocket hub"]
    feed["Ball feed<br/>recent balls in memory"]
    sim["Simulator<br/>one server at a time"]
    after["After each ball<br/>commentary, summaries, scoring, alerts"]
  end
  db[("Postgres<br/>the only truth")]
  redis(["Redis pub/sub"])
  ai["AI models<br/>Groq, Gemini"]
  push["Push services<br/>of the browser makers"]

  app <-->|"/ws, balls"| hub
  app -->|"/api"| api
  api <--> db
  sim -->|"1. save"| db
  sim -->|"2. announce"| feed
  sim --> after
  feed --> hub
  feed <-->|"balls for other servers"| redis
  feed -.->|"anything missing?"| db
  after -.->|"never waited for"| ai
  after -.-> push
  push -.-> sw
  api -.-> ai
```

One process serves the web app, the API and the WebSocket hub. Any number of them can run side by side.

The code is one repository in TypeScript:

| Folder            | Content                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared` | Message formats (Zod) and the cricket rules, used by the server **and** the phone                                                                                               |
| `apps/server`     | `domain` (rules), `application` (use cases and the interfaces they need), `infrastructure` (Postgres, Redis, AI, push), `interfaces` (HTTP, WebSocket). `main.ts` connects them |
| `apps/web`        | React app                                                                                                                                                                       |

Inner layers never import outer ones; the lint check fails if they do. So the cricket rules are tested without a database, and Redis or an AI provider can be exchanged in one place.

## The life of a ball

1. The simulator plays the next ball. Only one server does this at a time: it holds a lease in Postgres, and another takes over if it stops.
2. **One SQL statement** gives the ball the next number, saves it and updates the score. If anything fails, nothing is saved and no number is used up. So `seq` has no holes and no repeats, even when two servers try at once.
3. Only then is it announced, on this server directly and to others through Redis.
4. Each hub encodes it once and writes the same bytes to every fan.
5. Commentary by AI, innings summaries, prediction points and wicket alerts follow afterwards. None of them can hold up a ball.

The next ball is due 2.3 seconds later. That leaves room for a change of servers within the 3 seconds that are allowed.

## How a reconnecting fan gets every missed ball

The phone connects with the last number it has: `/ws?matchId=demo&since=481`.

1. The server answers with the newest number it knows and sends every ball after 481, in order. They come from memory, so a thousand fans returning together do not reach the database.
2. Balls bowled in the meantime wait their turn. The fan joins the live feed in the same step in which nothing is left to replay, so no ball can fall between the two.
3. The phone checks each number too. If one is missing, or its own score differs from the server's, it loads the match again.

If Redis loses a message, the feed sees a hole in the numbers, or a silence of 3 seconds, and reads the missing balls from Postgres. **Redis makes things fast; it is never needed for them to be right.**

Balls are kept for about two hours. A fan who was away longer is told so (`gap: true`) and loads the current match.

## How the AI is stopped from inventing stats

By construction, not by asking nicely:

- **Ask:** the model gets the question and the names, but no score. It may only return entries from a list of 24 lookups. Our code reads the saved balls, does the sums and writes the sentence. There is no field through which a number, or anything a fan talks the model into, could reach the answer.
- **Commentary:** the bank of lines has blanks that our code fills. A checker refuses any number, name or event that is not in the data of the ball, such as a shot we never recorded.
- **Summaries:** our code finds the facts and prints their numbers. The model picks three and writes headlines, which are checked in the same way.

## Data model

```mermaid
erDiagram
  matches ||--o{ innings : has
  matches ||--o{ balls : has
  balls ||--o| commentary : "AI line"
  innings ||--o| innings_summaries : "story"
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  users ||--o| chat_attempts : "rate limit"
  matches ||--o{ predictions : on
  matches ||--o{ chat_messages : in
  matches ||--o{ push_subscriptions : "alerts for"
  matches ||--o| simulator_lease : "bowled by"

  matches {
    text id PK
    int last_seq "source of the next number"
    int current_run
  }
  balls {
    text match_id PK
    int seq PK
    int run
    int innings
    int over
    int score_runs "total after this ball"
  }
  innings {
    text match_id PK
    int run PK
    int innings PK
    int runs
    int wickets
    int legal_balls
  }
  users {
    uuid id PK
    text email UK
    text password_hash
    text role "fan or admin"
  }
  predictions {
    text match_id PK
    int run PK
    int innings PK
    int over PK
    uuid user_id PK
    text bucket
    text status "open, scored, void"
    int points
  }
```

`ai_usage` counts AI calls per day, and `schema_migrations` lists applied migrations. The match never ends: when one play-through is over, `run` goes up by one, while `seq` just goes on.

The important rules live in the database, because only there do they hold for several servers and simultaneous requests:

| Rule                                    | How                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| No lost or repeated ball                | One statement that locks the row of the match                                                        |
| One prediction per fan and over         | The primary key                                                                                      |
| No prediction after the over began      | `place_prediction` takes a shared lock on the same row, so a ball being saved at that moment is seen |
| Points are given once                   | Only rows that are still `open` are scored                                                           |
| 5 chat messages in 10 seconds           | The times are kept in a row per fan, not in the memory of one server                                 |
| One wicket alert per phone in 2 minutes | One statement finds the phones and marks them                                                        |

## Security

- Passwords are hashed with Argon2id. Tokens are short, signed and expire after a day. They hold no role: it is read from the database on each request, so it can be taken away at once.
- Sign-up always creates a fan. The one admin comes from the server's settings.
- Every input is checked by a schema and every SQL value is a parameter.
- The token is kept in the browser's storage, so the main defence is that foreign scripts cannot run: a strict content security policy without exceptions, and no HTML from users.
- Limits for logins, chat, predictions, questions, alerts, connections and message sizes.
- Alerts are sent to addresses that come from outside. Only the push services of the browser makers are allowed, so nobody can point our server at another machine.
- Text from fans reaches the AI as data. The AI can return only fixed choices and has no access to anything.

## Trade-offs

| Decision                                   | Instead of                 | What we gain                                                 | What it costs                                                     |
| ------------------------------------------ | -------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| Plain `ws`                                 | Socket.IO                  | Any client can connect, as the contract asks; small messages | We wrote reconnecting and heartbeats ourselves                    |
| The phone works out the scorecard          | Sending it after each ball | About 400 bytes a ball                                       | The rules must run in both places, so they are one shared package |
| Postgres as truth, Redis only as messenger | Redis streams              | Redis can fail without losing a ball                         | A server that missed a message is up to 3 seconds late            |
| One process for everything                 | Separate services          | Fits a free server, simple to run                            | Web pages and live balls share one CPU                            |
| Commentary mostly written in advance       | An AI call for every ball  | Instant, free and always checked                             | Lines repeat after a while                                        |
| AI picks lookups, code writes answers      | AI writes, code checks     | No invented number can appear                                | Only questions that fit the 24 lookups are answered               |
| Doubtful chat is blocked when AI is down   | Letting it through         | Nobody is hurt by an outage                                  | Some harmless messages are refused                                |
| Balls kept for two hours                   | For ever                   | Fits a free database                                         | No history of old matches                                         |

## What breaks first at 100,000 fans

In this order:

1. **Our own limit.** One server accepts 1,000 connections and then answers 503. That is on purpose: a clear refusal is better than a crash for everyone.
2. **Outgoing traffic.** A ball is about 415 bytes. For 100,000 fans that is 41 MB per ball, or 18 MB every second. The free 5 GB a month would be gone in less than 5 minutes.
3. **CPU and memory of the hub.** 100,000 writes every 2.3 seconds, and the memory of as many connections, are too much for one small process.
4. **Everybody returning at once** after a restart. Phones already wait a random time before they reconnect, and replays come from memory.
5. **Postgres comes late**, because watching never touches it. Predictions do: 100,000 in the seconds before an over would need a queue.

What we would do:

- Many hub servers behind a load balancer, with the simulator, the API and the hub as separate services. The hub already works on several servers with Redis; a test with two runs on every push.
- About 20 hubs with 5,000 fans each. Redis then sends each ball 20 times, not 100,000 times.
- The web app and the current match from a CDN. Its answer would be the same for everyone and could be kept for a second.
- Smaller messages: short field names or a binary format would save more than half.
- Leaderboard in a Redis sorted set, and predictions written in batches.

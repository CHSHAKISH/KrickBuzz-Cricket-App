# Krikbuzz Live

A real-time, mobile-first cricket match centre: live ball-by-ball scores, over predictions, fan chat and AI answers grounded in match data.

> In development. Setup steps, test logins, feature status and the AI usage log will be completed as features land.

## Run it locally

You need Node.js 24 and Docker.

```sh
cp .env.example .env
npm install
docker compose up -d --wait
npm run dev
```

Then open <http://localhost:5173>. The API runs beside it at <http://localhost:3000/api/health>.

| Command                | What it does                     |
| ---------------------- | -------------------------------- |
| `npm run dev`          | Runs the server and the web app  |
| `npm test`             | Runs the tests                   |
| `npm run lint`         | Checks code quality and layering |
| `npm run typecheck`    | Checks types                     |
| `npm run format:check` | Checks formatting                |
| `npm run build`        | Builds for production            |

## Test realtime delivery

With a server running, this connects 50 fans, makes some of them drop out and return, and checks that every ball arrives in order within a second:

```sh
npm run load-test -- --url http://localhost:3000 --clients 50 --seconds 45
```

To run two servers behind a load balancer, sharing balls through Redis:

```sh
docker compose -f docker-compose.yml -f docker-compose.scale.yml up -d --build --wait
npm run load-test -- --url http://localhost:8080
```

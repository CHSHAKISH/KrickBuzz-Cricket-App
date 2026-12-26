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

Then open <http://localhost:3000/api/health>, which returns `{"status":"ok"}`.

| Command                | What it does                     |
| ---------------------- | -------------------------------- |
| `npm test`             | Runs the tests                   |
| `npm run lint`         | Checks code quality and layering |
| `npm run typecheck`    | Checks types                     |
| `npm run format:check` | Checks formatting                |
| `npm run build`        | Builds for production            |

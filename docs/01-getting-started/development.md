# Development

`npm run dev` (and its alias `npm run backend:dev`) runs `node scripts/dev.mjs`. The launcher refuses to start if the port is already in use, runs setup only if the backend virtualenv has no Uvicorn, then runs `python -m app.development` (backs up local SQLite, applies migrations and imports content) and starts Uvicorn on 127.0.0.1 with `--reload` and proxy headers disabled. The default port is 3001; Node reads PORT from the process environment rather than a .env file:

```sh
npm run dev               # http://localhost:3001/
PORT=3002 npm run dev     # another port
```

Open `http://localhost:3001/`; the frontend uses relative `/api/v1`. Production uses `backend/run.py` without reload.

```sh
npm run backend:lint
npm run backend:typecheck
npm run backend:test -- -q
npm run frontend:test
```

Use [isolated preview](../06-learning/curriculum-preview.md) for drafts. Follow [frontend architecture](../04-frontend/frontend-architecture.md) when adding a page. Never reset databases as a setup fix.

[Section index](README.md) · [Documentation home](../README.md)

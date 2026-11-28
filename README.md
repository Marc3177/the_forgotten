# The Forgotten — prototype hub

Planning dashboards (P00–P11) plus a playable 3D co-op corridor for *The Forgotten*,
served by one Node.js process (Express + WebSocket match server, Vite/React/Three.js client).

## Run locally

Requires Node.js 24+.

```powershell
npm install
npm run dev          # http://localhost:3000 with hot reload
```

Production build, run locally:

```powershell
npm run build
$env:NODE_ENV="production"; $env:PORT="8080"; node server.js
```

Checks (also run in CI on every push):

```powershell
npm run lint
npm test
```

## How the server behaves in production

- **Match server**: `/ws/match`, authoritative 30 Hz rooms of up to 4 players, in memory.
  Limits: 500 rooms, 16 sockets per IP, 4 KB messages, 60 messages/s per socket,
  same-origin WebSockets only (extra origins via `ALLOWED_ORIGINS`).
  A room slot belongs to the browser session that created it.
- **P07–P11 dashboards**: each visitor gets a private, in-memory simulator sandbox
  (keyed by an `fsid` cookie). Nothing a visitor does affects anyone else.
  Sandboxes expire after 1 hour idle.
- **HTTP**: helmet security headers with a strict CSP, 300 API requests/min per IP
  (10/min for the CPU-heavy drills), 16 KB JSON bodies, `/healthz` health check,
  graceful drain on SIGTERM.

All state is in memory, so it resets when the instance restarts and does **not**
work across multiple instances. Keep Cloud Run at one instance until rooms move
to a shared store (e.g. Redis).

## Deploy to Render (free, no card)

1. Push this repo to GitHub.
2. On [render.com](https://render.com), sign in with GitHub → **New → Blueprint** → pick the repo.
   [render.yaml](render.yaml) sets up a free Docker web service in Singapore with a `/healthz` check.
3. Every push to `main` redeploys.

Free instances sleep after ~15 minutes without traffic; the next visit takes ~1 minute
to wake, and in-memory rooms reset.

## Deploy to Google Cloud Run

One-time setup (needs a Google Cloud project with billing enabled):

```powershell
winget install Google.CloudSDK
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

Deploy (builds the Dockerfile with Cloud Build; run from this folder):

```powershell
gcloud run deploy the-forgotten --source . --region asia-south1 --allow-unauthenticated --max-instances 1 --timeout 3600 --session-affinity --cpu-boost --memory 512Mi
```

- `--max-instances 1`: rooms live in memory on one instance.
- `--timeout 3600`: WebSocket connections are capped at 60 minutes; the client reconnects.
- Pick the region closest to your players (`asia-south1` is Mumbai).
- Add `--min-instances 1` to avoid cold starts (costs money while idle).

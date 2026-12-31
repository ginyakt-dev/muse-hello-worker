# muse-hello-worker

A minimal Cloudflare Worker, deployed as a first trial.

Live: https://muse-hello-worker.ginyakt.workers.dev/

## Endpoints

- `/` — returns `Hello from Cloudflare Workers!`
- `/health` — returns JSON like `{"ok":true,"service":"muse-hello-worker","time":"..."}`

## Develop / deploy

```bash
npm install
npm run dev
npm run deploy
```

Configuration is in `wrangler.jsonc`; the Worker entry point is `src/index.js`.

## Automatic deployment

Pushes to `main` are automatically built and deployed to Cloudflare Workers via Workers Builds.

# muse-hello-worker

A minimal Cloudflare Worker. It now also serves a simple GUI for trying
Adaption Labs hosted models.

Live: https://muse-hello-worker.ginyakt.workers.dev/

## Endpoints

- `/` — simple Adaption GUI (model select, prompt, reply)
- `/health` — JSON status, including whether a server key / access token is set
- `/api/models` — hosted model list from Adaption, or a built-in fallback list
- `/api/chat` — POST `{ "model": "...", "input": "..." }`, proxies to
  Adaption `POST /api/v1/responses` and returns `output_text`

## API key handling

Two ways, checked in this order:

1. Bring your own key: paste an Adaption API key (`pt_live_...`) into the
   GUI settings. It is kept in that browser's localStorage, sent as
   `X-Adaption-Key`, forwarded to Adaption per request, and never stored
   by the Worker.
2. Server key: set the Worker secret `ADAPTION_API_KEY`. The GUI key field
   can then stay empty.

Warning: with a server key and no gate, anyone who finds the URL can spend
that key's credits. Set the Worker secret `ACCESS_TOKEN` too, and enter the
same value in the GUI settings. Every API call must then send it as
`X-Access-Token`.

Secrets are set in the Cloudflare dashboard under the Worker's
Settings, or with Wrangler:

```bash
npx wrangler secret put ADAPTION_API_KEY
npx wrangler secret put ACCESS_TOKEN
```

Never commit a key to this repository.

## Develop / deploy

```bash
npm install
npm run dev
npm run deploy
```

Configuration is in `wrangler.jsonc`; the Worker entry point is `src/index.js`.

## Automatic deployment

Pushes to `main` are automatically built and deployed to Cloudflare Workers via Workers Builds.

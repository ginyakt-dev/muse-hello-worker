// Simple Adaption Labs GUI on Cloudflare Workers.
//
// Key handling, in order:
//   1. X-Adaption-Key header from the GUI (bring your own key, kept in the
//      browser's localStorage, forwarded per request, never stored here)
//   2. ADAPTION_API_KEY Worker secret, if set
// If ACCESS_TOKEN is set as a Worker secret, every API call must also send
// it as X-Access-Token. Set it before using a server-side key, otherwise
// anyone who finds this URL can spend that key's credits.

const ADAPTION_BASE = "https://api.prod.adaptionlabs.ai/api/v1";

// Hosted models verified via GET /models?type=hosted on 2026-12-31.
// Used as the GUI fallback list and as an allowlist for /api/chat.
const FALLBACK_MODELS = [
  "glm-5.2",
  "glm-5.3-flash",
  "deepseek-v4.1-flash-1017",
  "qwen4-35b-a3b",
  "qwen3.5-397b",
  "gemma-4-26b-a4b-it",
  "gemma-4-31b-it",
  "nemotron-SEA-LION-v4.8-120b-a12b",
  "qwen-SEA-LION-v5-397b-a17b-plus",
];

function json(data, status = 200) {
  return Response.json(data, { status });
}

function resolveKey(request, env) {
  const own = request.headers.get("x-adaption-key");
  if (own) return own.trim();
  return env.ADAPTION_API_KEY || null;
}

function checkAccess(request, env) {
  if (!env.ACCESS_TOKEN) return null;
  if (request.headers.get("x-access-token") === env.ACCESS_TOKEN) return null;
  return json({ error: "access_token_required" }, 401);
}

async function adaptionFetch(env, key, path, init = {}) {
  return fetch(ADAPTION_BASE + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
}

async function handleModels(request, env) {
  const denied = checkAccess(request, env);
  if (denied) return denied;
  const key = resolveKey(request, env);
  if (!key) {
    return json({ source: "fallback", models: FALLBACK_MODELS.map((id) => ({ id })) });
  }
  const res = await adaptionFetch(env, key, "/models?type=hosted");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return json({ error: "adaption_error", status: res.status, data }, 502);
  const models = (data.data || []).map((m) => ({
    id: m.id,
    display_name: m.display_name || m.id,
    max_input_tokens: m.max_input_tokens,
  }));
  return json({ source: "adaption", models });
}

async function handleChat(request, env) {
  const denied = checkAccess(request, env);
  if (denied) return denied;
  const key = resolveKey(request, env);
  if (!key) {
    return json(
      { error: "no_api_key", message: "GUIの設定にAdaption APIキーを入れるか、Worker secret ADAPTION_API_KEY を設定してください。" },
      401,
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const model = String(body.model || "");
  const input = String(body.input || "").trim();
  if (!FALLBACK_MODELS.includes(model)) {
    return json({ error: "model_not_allowed", model }, 400);
  }
  if (!input) return json({ error: "empty_input" }, 400);
  if (input.length > 8000) return json({ error: "input_too_long", limit: 8000 }, 400);
  const maxOutput = Math.min(Math.max(Number(body.max_output_tokens) || 1000, 1), 2000);

  const res = await adaptionFetch(env, key, "/responses", {
    method: "POST",
    body: JSON.stringify({ model, input, max_output_tokens: maxOutput }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return json({ error: "adaption_error", status: res.status, data }, 502);
  return json({
    model: data.model || model,
    output_text: data.output_text || "",
    usage: data.usage || null,
    id: data.id || null,
  });
}

const GUI = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Adaption GUI</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; background: #111; color: #eee; }
  main { max-width: 720px; margin: 0 auto; padding: 16px; display: grid; gap: 12px; }
  h1 { font-size: 20px; margin: 8px 0 0; }
  label { font-size: 13px; color: #aaa; display: grid; gap: 4px; }
  select, textarea, input, button { font: inherit; border-radius: 8px; border: 1px solid #444; background: #1c1c1c; color: #eee; padding: 10px; }
  textarea { min-height: 120px; resize: vertical; }
  button { background: #2563eb; border: 0; cursor: pointer; padding: 12px; }
  button:disabled { opacity: .5; cursor: wait; }
  button.sub { background: #333; padding: 8px 12px; }
  #out { white-space: pre-wrap; word-break: break-word; background: #1c1c1c; border: 1px solid #333; border-radius: 8px; padding: 12px; min-height: 80px; }
  #meta { font-size: 12px; color: #888; white-space: pre-wrap; }
  details { border: 1px solid #333; border-radius: 8px; padding: 10px 12px; display: grid; gap: 10px; }
  summary { cursor: pointer; color: #ccc; }
  .row { display: flex; gap: 8px; align-items: end; }
  .row label { flex: 1; }
</style>
</head>
<body>
<main>
  <h1>Adaption GUI</h1>
  <div class="row">
    <label>モデル
      <select id="model"></select>
    </label>
    <button class="sub" id="reload" type="button">一覧更新</button>
  </div>
  <label>入力
    <textarea id="input" placeholder="聞きたいことを書く"></textarea>
  </label>
  <button id="send" type="button">送信</button>
  <div id="out">ここに返答が出る。</div>
  <div id="meta"></div>
  <details>
    <summary>設定（キー）</summary>
    <label>Adaption APIキー（このブラウザにだけ保存）
      <input id="key" type="password" placeholder="pt_live_..." autocomplete="off">
    </label>
    <label>アクセストークン（サーバー側で設定した場合のみ）
      <input id="token" type="password" autocomplete="off">
    </label>
    <div id="meta2" style="font-size:12px;color:#888">キーを空にすると、Worker secret があればそちらを使う。</div>
  </details>
</main>
<script>
const $ = (id) => document.getElementById(id);
const store = {
  get(k) { return localStorage.getItem("adaption-gui:" + k) || ""; },
  set(k, v) { localStorage.setItem("adaption-gui:" + k, v); },
};
$("key").value = store.get("key");
$("token").value = store.get("token");
$("key").addEventListener("change", () => store.set("key", $("key").value.trim()));
$("token").addEventListener("change", () => store.set("token", $("token").value.trim()));

function headers() {
  const h = { "Content-Type": "application/json" };
  const key = $("key").value.trim();
  const token = $("token").value.trim();
  if (key) h["X-Adaption-Key"] = key;
  if (token) h["X-Access-Token"] = token;
  return h;
}

async function loadModels() {
  const res = await fetch("/api/models", { headers: headers() });
  const data = await res.json().catch(() => ({}));
  const models = data.models || [];
  const saved = store.get("model");
  $("model").innerHTML = "";
  for (const m of models) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.display_name && m.display_name !== m.id ? m.id + " (" + m.display_name + ")" : m.id;
    $("model").appendChild(opt);
  }
  if (saved && models.some((m) => m.id === saved)) $("model").value = saved;
  $("meta").textContent = "models: " + models.length + " (" + (data.source || res.status) + ")";
}
$("model").addEventListener("change", () => store.set("model", $("model").value));
$("reload").addEventListener("click", () => loadModels().catch((e) => { $("meta").textContent = String(e); }));

$("send").addEventListener("click", async () => {
  const input = $("input").value.trim();
  if (!input) return;
  $("send").disabled = true;
  $("out").textContent = "考え中...";
  $("meta").textContent = "";
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ model: $("model").value, input }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      $("out").textContent = "エラー: " + JSON.stringify(data, null, 2);
    } else {
      $("out").textContent = data.output_text || "(空の返答)";
      $("meta").textContent = data.model + (data.usage ? " / usage: " + JSON.stringify(data.usage) : "");
    }
  } catch (e) {
    $("out").textContent = "通信エラー: " + String(e);
  } finally {
    $("send").disabled = false;
  }
});

loadModels().catch((e) => { $("meta").textContent = String(e); });
</script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return json({
        ok: true,
        service: "muse-hello-worker",
        adaption_gui: true,
        server_key: Boolean(env.ADAPTION_API_KEY),
        access_token: Boolean(env.ACCESS_TOKEN),
        time: new Date().toISOString(),
      });
    }
    if (url.pathname === "/api/models" && request.method === "GET") {
      return handleModels(request, env);
    }
    if (url.pathname === "/api/chat" && request.method === "POST") {
      return handleChat(request, env);
    }
    if (url.pathname === "/" && request.method === "GET") {
      return new Response(GUI, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    return json({ error: "not_found" }, 404);
  },
};

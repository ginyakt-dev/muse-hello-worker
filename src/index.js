export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "muse-hello-worker", time: new Date().toISOString() });
    }
    return new Response("Hello from Cloudflare Workers!\n", {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};

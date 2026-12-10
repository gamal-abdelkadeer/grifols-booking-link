// Node version of the proxy, for a host that runs Node (Render free web service, etc).
import http from "node:http";

const WORKER_ORIGIN = "https://grifols-booking-v2.grifols-egypt.workers.dev";
const DROP = new Set([
  "host", "connection", "keep-alive", "transfer-encoding", "upgrade",
  "cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor",
  "x-forwarded-proto", "x-real-ip",
]);
const PORT = Number(process.env.PORT || 8080);

const server = http.createServer(async (req, res) => {
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
  const incoming = new URL(req.url, `${proto}://${host}`);
  const target = WORKER_ORIGIN + incoming.pathname + incoming.search;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined || DROP.has(k.toLowerCase())) continue;
    headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  }
  const init = { method: req.method, headers, redirect: "manual" };
  if (req.method !== "GET" && req.method !== "HEAD") {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    init.body = Buffer.concat(chunks);
  }
  let upstream;
  try {
    upstream = await fetch(target, init);
  } catch (e) {
    res.writeHead(502, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: "upstream_unreachable", detail: String(e) }));
    return;
  }
  const out = {};
  upstream.headers.forEach((v, k) => {
    if (["content-encoding", "content-length", "transfer-encoding"].includes(k)) return;
    out[k] = v;
  });
  const loc = out.location;
  if (loc && loc.startsWith(WORKER_ORIGIN)) out.location = incoming.origin + loc.slice(WORKER_ORIGIN.length);
  res.writeHead(upstream.status, out);
  res.end(Buffer.from(await upstream.arrayBuffer()));
});

server.listen(PORT, () => console.log("listening on " + PORT));

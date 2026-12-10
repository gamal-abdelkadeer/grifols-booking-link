// Grifols booking link - Deno Deploy front door.
// Forwards every request (static pages and /api/*) to the live Cloudflare worker,
// so this host always serves exactly what the live site serves.
const WORKER_ORIGIN = "https://grifols-booking-v2.grifols-egypt.workers.dev";

const DROP = [
  "host",
  "cf-connecting-ip",
  "cf-ipcountry",
  "cf-ray",
  "cf-visitor",
  "x-forwarded-proto",
  "x-real-ip",
];

export async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const target = WORKER_ORIGIN + url.pathname + url.search;

  const headers = new Headers(req.headers);
  for (const h of DROP) headers.delete(h);
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", url.protocol.replace(":", ""));

  const init: RequestInit = { method: req.method, headers, redirect: "manual" };
  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  let res: Response;
  try {
    res = await fetch(target, init);
  } catch (e) {
    return new Response(
      JSON.stringify({ ok: false, error: "upstream_unreachable", detail: String(e) }),
      { status: 502, headers: { "content-type": "application/json; charset=utf-8" } },
    );
  }

  const out = new Headers(res.headers);
  out.delete("content-encoding");
  out.delete("content-length");
  out.delete("transfer-encoding");
  const loc = out.get("location");
  if (loc && loc.startsWith(WORKER_ORIGIN)) {
    out.set("location", url.origin + loc.slice(WORKER_ORIGIN.length));
  }
  return new Response(res.body, { status: res.status, headers: out });
}

declare const Deno: any;
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(handler);

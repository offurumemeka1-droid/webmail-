"use strict";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, apikey, authorization, prefer",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-max-age": "86400",
};

const json = (body, status = 200) => ({
  statusCode: status,
  headers: {
    ...CORS,
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  },
  body: JSON.stringify(body),
});

const ok = () => ({ statusCode: 200, headers: CORS, body: "ok" });

/* Accepts "abc.supabase.co", "https://abc.supabase.co/", trims junk. */
function baseUrl() {
  let url = String(process.env.SUPABASE_URL || "").trim();
  if (!url) throw new Error("SUPABASE_URL missing");
  url = url.replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (!/^https:\/\/[^\s]+\.[^\s]+$/.test(url)) throw new Error("SUPABASE_URL malformed");
  return url;
}

/* Service key bypasses RLS; anon key works because the SQL grants what we need. */
function apiKey() {
  const key = String(
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!key) throw new Error("no Supabase key configured");
  return key;
}

async function sb(path, init = {}) {
  const key = apiKey();
  return fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
}

async function sbRpc(fn, args) {
  const res = await sb(`/rest/v1/rpc/${fn}`, {
    method: "POST",
    body: JSON.stringify(args || {}),
  });
  if (!res.ok) throw new Error(`rpc ${fn} ${res.status} ${await res.text()}`);
  return res.json();
}

/* Netlify has no request.cf — pull geo from x-nf-geo, IP from the client header. */
function visitor(event) {
  const h = event.headers || {};
  let country = "";

  const geo = h["x-nf-geo"];
  if (geo) {
    try {
      country = JSON.parse(Buffer.from(geo, "base64").toString("utf8")).country?.code || "";
    } catch {}
  }
  if (!country) country = h["x-country"] || "";

  const ip =
    h["x-nf-client-connection-ip"] ||
    String(h["x-forwarded-for"] || "").split(",")[0].trim();

  return {
    ip,
    country,
    user_agent: String(h["user-agent"] || "").slice(0, 400),
    referer: String(h["referer"] || "").slice(0, 400),
  };
}

/* event.body is a string; isBase64Encoded for binary content types. */
function rawBody(event) {
  if (!event.body) return "";
  return event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;
}

function parseJson(event) {
  try {
    return JSON.parse(rawBody(event));
  } catch {
    return null;
  }
}

module.exports = { CORS, json, ok, baseUrl, apiKey, sb, sbRpc, visitor, rawBody, parseJson };

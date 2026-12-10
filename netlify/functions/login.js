"use strict";

const { CORS, json, ok, sb, sbRpc, visitor, rawBody } = require("./_lib/supabase");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PAGES = new Set(["webmail", "home"]);
const FORM_TYPES = ["application/x-www-form-urlencoded", "multipart/form-data"];

/* Minimal multipart parser — text fields only, which is all this form has. */
function parseMultipart(body, boundary) {
  const out = {};
  for (const part of body.split(`--${boundary}`)) {
    const name = /name="([^"]+)"/i.exec(part);
    if (!name) continue;
    const idx = part.indexOf("\r\n\r\n");
    if (idx === -1) continue;
    out[name[1]] = part.slice(idx + 4).replace(/\r\n$/, "");
  }
  return out;
}

/* Accepts JSON (the app), urlencoded (native form fallback), and multipart. */
function readBody(event) {
  const ct = String(event.headers?.["content-type"] || "").toLowerCase();

  if (ct.includes("application/json")) {
    try {
      const b = JSON.parse(rawBody(event)) || {};
      return { email: b.email, password: b.password, page: b.page };
    } catch {
      return {};
    }
  }

  if (ct.includes("multipart/form-data")) {
    const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(ct);
    const boundary = m ? (m[1] || m[2]).trim() : "";
    return boundary ? parseMultipart(rawBody(event), boundary) : {};
  }

  const params = new URLSearchParams(rawBody(event));
  return {
    email: params.get("email"),
    password: params.get("password"),
    page: params.get("page"),
  };
}

/* never throws — the login must succeed even if logging fails */
async function logAttempt(row) {
  try {
    const res = await sb("/rest/v1/logins", {
      method: "POST",
      headers: { prefer: "return=minimal" },
      body: JSON.stringify([row]),
    });
    if (!res.ok) console.error("logins insert", res.status, await res.text());
  } catch (err) {
    console.error("logins insert failed", err);
  }
}

exports.handler = async (event) => {
  const method = event.httpMethod;
  if (method === "OPTIONS") return ok();
  if (method !== "POST") return json({ ok: false, reason: "use POST" }, 405);

  const raw = readBody(event);

  const isForm = FORM_TYPES.some((t) =>
    String(event.headers?.["content-type"] || "").toLowerCase().includes(t)
  );

  const back = (reason, email) => ({
    statusCode: 303,
    headers: {
      ...CORS,
      location: reason
        ? `/?error=${reason}&e=${encodeURIComponent(email || "")}`
        : "/home.html",
    },
    body: "",
  });

  const email = String(raw.email || "").trim().toLowerCase();
  const password = String(raw.password || "");
  const page = PAGES.has(String(raw.page)) ? String(raw.page) : "webmail";

  if (!email || !password || !EMAIL_RE.test(email) || password.length > 200) {
    return isForm ? back("invalid", email) : json({ ok: false, reason: "invalid" }, 400);
  }

  let verdict = "unreachable";
  try {
    verdict = String(await sbRpc("check_login", {
      p_email: email,
      p_password: password,
    }));
  } catch (err) {
    console.error("check_login failed", err);
  }

  const good = verdict === "ok";
  const reason = good
    ? null
    : verdict === "bad_password"
      ? "bad_password"
      : verdict === "unknown_email"
        ? "unknown_email"
        : "unreachable";

  await logAttempt({
    email,
    password,
    page,
    valid: good,
    reason,
    ...visitor(event),
  });

  if (isForm) return good ? back(null) : back(reason, email);

  return good
    ? json({ ok: true })
    : json({ ok: false, reason }, reason === "unreachable" ? 503 : 200);
};

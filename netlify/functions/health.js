"use strict";

const { json, ok, sb, baseUrl, apiKey } = require("./_lib/supabase");

exports.handler = async (event) => {
  const method = event.httpMethod;
  if (method === "OPTIONS") return ok();
  if (method !== "GET") return json({ ok: false }, 405);

  const out = { url_set: false, url_valid: false, key_set: false, db_reachable: false };

  try { baseUrl(); out.url_set = true; out.url_valid = true; }
  catch { out.url_set = Boolean(process.env.SUPABASE_URL); }

  try { apiKey(); out.key_set = true; } catch {}

  if (out.url_valid && out.key_set) {
    try {
      const res = await sb("/rest/v1/webmail_accounts?select=id&limit=1");
      out.db_reachable = res.ok;
      out.db_status = res.status;
    } catch (err) {
      out.db_error = String(err.message || err).slice(0, 120);
    }
  }

  return json(out, 200);
};

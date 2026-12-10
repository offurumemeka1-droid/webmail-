"use strict";

const { json, ok, sbRpc, parseJson } = require("./_lib/supabase");

const ALLOWED = new Set(["check_login", "verify_token"]);

exports.handler = async (event) => {
  const method = event.httpMethod;
  if (method === "OPTIONS") return ok();
  if (method !== "POST") return json({ error: "use POST" }, 405);

  const body = parseJson(event);
  if (body === null) return json({ error: "bad json" }, 400);

  const { fn, args } = body;
  if (!ALLOWED.has(fn)) return json({ error: "unknown function" }, 400);

  try {
    return json(await sbRpc(fn, args));
  } catch (err) {
    console.error("rpc proxy failed", err);
    return json({ error: "unreachable" }, 502);
  }
};

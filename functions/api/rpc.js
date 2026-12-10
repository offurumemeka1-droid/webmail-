import { CORS, json, sbRpc } from "../_lib/supabase.js";

const ALLOWED = new Set(["check_login", "verify_token"]);

export const onRequestOptions = () => new Response("ok", { headers: CORS });

export const onRequestPost = async ({ request, env }) => {
  let fn, args;
  try {
    ({ fn, args } = await request.json());
  } catch {
    return json({ error: "bad json" }, 400);
  }
  if (!ALLOWED.has(fn)) return json({ error: "unknown function" }, 400);

  try {
    return json(await sbRpc(env, fn, args));
  } catch (err) {
    console.error("rpc proxy failed", err);
    return json({ error: "unreachable" }, 502);
  }
};

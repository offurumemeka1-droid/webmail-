const ALLOWED = new Set(["check_login", "verify_token"]);

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export const onRequestPost = async ({ request, env }) => {
  let fn, args;
  try {
    ({ fn, args } = await request.json());
  } catch {
    return json({ error: "bad json" }, 400);
  }

  if (!ALLOWED.has(fn)) return json({ error: "unknown function" }, 400);

  let upstream;
  try {
    upstream = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(args ?? {}),
    });
  } catch (err) {
    console.error("rpc proxy failed", err);
    return json({ error: "unreachable" }, 502);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};

export const onRequestPost = async ({ request, env }) => {
  const body = await request.text();

  let upstream;
  try {
    upstream = await fetch(`${env.SUPABASE_URL}/rest/v1/logins`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        prefer: "return=minimal",
      },
      body,
    });
  } catch (err) {
    console.error("log proxy failed", err);
    return new Response("unreachable", { status: 502 });
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "cache-control": "no-store" },
  });
};

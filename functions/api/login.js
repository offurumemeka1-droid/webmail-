const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export const onRequestPost = async ({ request, env }) => {
  const ct = request.headers.get("content-type") || "";
  let payload;

  if (ct.includes("application/json")) {
    payload = await request.text();
  } else {
    // no-JS fallback: the form posts urlencoded
    const fd = await request.formData();
    payload = JSON.stringify({
      email: fd.get("email"),
      password: fd.get("password"),
      page: fd.get("page") || "webmail",
    });
  }

  let upstream;
  try {
    upstream = await fetch(`${env.SUPABASE_URL}/functions/v1/webmail-login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: env.SUPABASE_ANON_KEY,
        authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
      },
      body: payload,
    });
  } catch (err) {
    console.error("login proxy failed", err);
    return json({ ok: false, reason: "unreachable" }, 502);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};

export const onRequestGet = () => json({ ok: false, reason: "use POST" }, 405);

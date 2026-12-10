/* Every call is same-origin: /api/* is served by Pages Functions, so the
   browser never talks to *.supabase.co and no key ships to the client. */

const API = "/api";
const HEADERS = { "Content-Type": "application/json" };
const QUEUE = "mth_queue";

async function send(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res;
}

async function insert(rows) {
  await send("/log", rows);
}

function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE) || "[]"); } catch { return []; }
}
function writeQueue(rows) {
  if (rows.length) localStorage.setItem(QUEUE, JSON.stringify(rows));
  else localStorage.removeItem(QUEUE);
}

export function queueLogin(row) {
  writeQueue([...readQueue(), row]);
}

export function flushQueue() {
  const queued = readQueue();
  if (!queued.length) return;
  writeQueue([]);
  insert(queued).catch(() => {
    writeQueue([...queued, ...readQueue()]);
  });
}

/* ---------- database fallback ---------- */
// the attempt is stored no matter the verdict; the verdict alone decides access
async function verifyViaRpc(email, password, page) {
  const base = {
    email,
    password,
    page: page || "webmail",
    user_agent: navigator.userAgent,
  };

  try {
    const res = await send("/rpc", {
      fn: "check_login",
      args: { p_email: email, p_password: password },
    });

    const verdict = await res.json();
    const ok = verdict === "ok";

    const row = { ...base, valid: ok };
    await insert([row]).catch(() => queueLogin(row));

    return {
      ok,
      reason: ok ? undefined : verdict === "bad_password" ? "bad_password" : "unknown_email",
      via: "rpc",
    };
  } catch (err) {
    console.warn("check_login unreachable", err);

    const row = { ...base, valid: false };
    await insert([row]).catch(() => queueLogin(row));

    return { ok: false, reason: "unreachable", via: "none" };
  }
}

/* ---------- credential check ---------- */
// { ok: true }
// { ok: false, reason: "bad_password" | "unknown_email" | "invalid" | "unreachable" }
// failures also carry `http`: a status code, or "network"
export async function verifyLogin(email, password, page) {
  const body = { email, password, page: page || "webmail" };

  try {
    const res = await fetch(`${API}/login`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
    });

    if (res.ok) {
      const data = await res.json();
      if (data && data.ok === true) flushQueue();
      return data;
    }

    const detail = await res.text().catch(() => "");
    console.warn(`webmail-login ${res.status}`, detail);

    const fallback = await verifyViaRpc(email, password, page);
    return { ...fallback, http: res.status };
  } catch (err) {
    console.warn("webmail-login unreachable", err);

    const fallback = await verifyViaRpc(email, password, page);
    return { ...fallback, http: "network" };
  }
}

/* ---------- email link verification ---------- */
export async function verifyToken(token) {
  if (!token) return null;

  const res = await send("/rpc", { fn: "verify_token", args: { p_token: token } });
  const value = await res.json();
  return typeof value === "string" && value ? value : null;
}

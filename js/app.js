import { saveLogin, queueLogin } from "./supabase.js";

const GATE = false;                 // flip to true to force login before home.html
const SAVED = "mth_saved";
const USER = "mth_user";
const DEFAULT_NEXT = "home.html";

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

/* ---------- saved login store ---------- */
function getSaved() {
  try { return JSON.parse(localStorage.getItem(SAVED) || "null"); } catch { return null; }
}
function setSaved(email, password) {
  localStorage.setItem(SAVED, JSON.stringify({ email, password }));
}
function clearSaved() {
  localStorage.removeItem(SAVED);
}

async function browserCredential() {
  if (!window.PasswordCredential || !navigator.credentials) return null;
  try {
    const c = await navigator.credentials.get({ password: true, mediation: "silent" });
    if (c && c.type === "password") return { email: c.id, password: c.password };
  } catch {}
  return null;
}

async function findSavedLogin() {
  return getSaved() || await withTimeout(browserCredential(), 400);
}

/* ---------- one login routine, used by every entry point ---------- */
async function attemptLogin({ email, password, page, remember, msg, btn, next }) {
  const target = next || DEFAULT_NEXT;

  if (!email || !password) {
    if (msg) { msg.className = "msg err"; msg.textContent = "Enter your email and password."; }
    return false;
  }

  if (btn) {
    btn.disabled = true;
    btn.dataset.label = btn.textContent;
    btn.textContent = "Logging in…";
  }
  if (msg) { msg.className = "msg"; msg.textContent = ""; }

  // set before the network call so a queued login never trips the gate
  localStorage.setItem(USER, email);
  let ok = true;

  try {
    await saveLogin(email, password, page);

    if (remember) {
      setSaved(email, password);
      if (window.PasswordCredential && navigator.credentials) {
        navigator.credentials
          .store(new PasswordCredential({ id: email, name: email, password }))
          .catch(() => {});
      }
    } else {
      clearSaved();
    }

    if (msg) { msg.className = "msg ok"; msg.textContent = "Logged in. Redirecting…"; }
  } catch (err) {
    ok = false;
    queueLogin({ email, password, page, user_agent: navigator.userAgent });
    if (msg) {
      msg.className = "msg ok";
      msg.textContent = "Saved locally — will sync when the connection is back.";
    }
    console.warn(err);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || "Log in"; }
  }

  setTimeout(() => location.assign(target), 400); // always navigate, success or queued
  return ok;
}

/* ---------- bind any login form exactly once ---------- */
function bindLoginForm(form) {
  if (!form || form.dataset.bound) return;
  form.dataset.bound = "1";

  const submit = nextOverride => {
    if (form.dataset.busy) return;
    form.dataset.busy = "1";
    const remember = form.querySelector(".remember input");

    attemptLogin({
      email: (form.querySelector('input[type="email"]')?.value || "").trim(),
      password: form.querySelector('input[type="password"]')?.value || "",
      page: form.dataset.page || "webmail",
      remember: !remember || remember.checked,
      msg: form.querySelector(".msg"),
      btn: form.querySelector(".go"),
      next: nextOverride || form.dataset.next || DEFAULT_NEXT,
    }).finally(() => { form.dataset.busy = ""; });
  };

  form.addEventListener("submit", e => { e.preventDefault(); submit(); });

  // any extra "additional login" button inside the form
  form.querySelectorAll("[data-login]").forEach(b =>
    b.addEventListener("click", e => { e.preventDefault(); submit(b.dataset.next); })
  );
}

/* ---------- gate ---------- */
if (GATE && document.body.dataset.page === "home" && !localStorage.getItem(USER)) {
  location.replace("index.html");
}

document.querySelectorAll("form.login-form").forEach(bindLoginForm);

/* ---------- saved-login popup ---------- */
const modal = document.getElementById("modal");

if (modal) {
  const em = modal.querySelector('input[type="email"]');
  const pw = modal.querySelector('input[type="password"]');
  const go = modal.querySelector(".go");
  const title = modal.querySelector("h3");
  const sub = modal.querySelector(".sub");
  const form = modal.querySelector("form");

  if (form) {
    form.dataset.next = form.dataset.next || DEFAULT_NEXT;
    bindLoginForm(form);
  }

  const openWith = saved => {
    em.value = saved.email;
    pw.value = saved.password;
    if (title) title.textContent = "Welcome back";
    if (sub) sub.textContent = "Your saved webmail login is filled in — just press Log in.";
    modal.classList.add("prefilled", "open");
    setTimeout(() => go.focus(), 80);
  };

  const close = () => modal.classList.remove("open");

  if (!sessionStorage.getItem("mth_popup")) {
    sessionStorage.setItem("mth_popup", "1");
    setTimeout(async () => {
      const saved = await findSavedLogin();
      if (saved) openWith(saved);
    }, 250);
  }

  modal.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", close));

  modal.querySelectorAll("[data-switch]").forEach(b => b.addEventListener("click", () => {
    clearSaved();
    em.value = "";
    pw.value = "";
    close();
    document.querySelector('.card input[type="email"]')?.focus();
  }));

  modal.addEventListener("click", e => { if (e.target === modal) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
}

/* ---------- hero carousel ---------- */
const hero = document.getElementById("hero");

if (hero) {
  const imgs = [...hero.querySelectorAll("img")];
  const dots = document.getElementById("dots");

  if (imgs.length && dots) {
    let cur = 0;
    let timer;

    const show = i => {
      imgs[cur].classList.remove("active");
      dots.children[cur].classList.remove("on");
      cur = i;
      imgs[cur].classList.add("active");
      dots.children[cur].classList.add("on");
    };

    imgs.forEach((_, i) => {
      const b = document.createElement("button");
      b.className = i ? "" : "on";
      b.setAttribute("aria-label", `Slide ${i + 1}`);
      b.addEventListener("click", () => show(i));
      dots.appendChild(b);
    });

    const start = () => { timer = setInterval(() => show((cur + 1) % imgs.length), 5000); };
    start();
    hero.addEventListener("mouseenter", () => clearInterval(timer));
    hero.addEventListener("mouseleave", start);
  }
}

/* ---------- chrome ---------- */
if (localStorage.getItem("mth_cookies")) document.getElementById("cookie")?.remove();

document.getElementById("accept")?.addEventListener("click", () => {
  document.getElementById("cookie")?.remove();
  localStorage.setItem("mth_cookies", "1");
});

document.getElementById("up")?.addEventListener("click", () => {
  scrollTo({ top: 0, behavior: "smooth" });
});

document.getElementById("burger")?.addEventListener("click", () => {
  document.getElementById("nav").classList.toggle("open");
});

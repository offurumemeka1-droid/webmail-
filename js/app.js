import { saveLogin, queueLogin } from "./supabase.js";

const GATE = false;
const SAVED = "mth_saved";
const DEFAULT_NEXT = "home.html";

const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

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

  if (btn) { btn.disabled = true; btn.textContent = "Logging in…"; }
  if (msg) msg.className = "msg";

  const go = () => location.assign(target);

  try {
    await saveLogin(email, password, page);
    localStorage.setItem("mth_user", email);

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
    queueLogin({ email, password, page, user_agent: navigator.userAgent });
    if (msg) { msg.className = "msg ok"; msg.textContent = "Saved locally — will sync when the connection is back."; }
    console.warn(err);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Log in"; }
  }

  setTimeout(go, 400); // always navigate, success or queued
}

/* ---------- gate ---------- */
if (GATE && document.body.dataset.page === "home" && !localStorage.getItem("mth_user")) {
  location.replace("index.html");
}

/* ---------- every login form on the page ---------- */
document.querySelectorAll("form.login-form").forEach(form => {
  form.addEventListener("submit", e => {
    e.preventDefault();
    const rememberInput = form.querySelector(".remember input");
    attemptLogin({
      email: form.querySelector('input[type="email"]').value.trim(),
      password: form.querySelector('input[type="password"]').value,
      page: form.dataset.page || "webmail",
      remember: !rememberInput || rememberInput.checked,
      msg: form.querySelector(".msg"),
      btn: form.querySelector(".go"),
      next: form.dataset.next,
    });
  });
});

/* ---------- saved-login popup ---------- */
const modal = document.getElementById("modal");

if (modal) {
  const em = modal.querySelector('input[type="email"]');
  const pw = modal.querySelector('input[type="password"]');
  const go = modal.querySelector(".go");
  const title = modal.querySelector("h3");
  const sub = modal.querySelector(".sub");

  const openWith = saved => {
    em.value = saved.email;
    pw.value = saved.password;
    title.textContent = "Welcome back";
    sub.textContent = "Your saved webmail login is filled in — just press Log in.";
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

  // the modal's own Log in
  let busy = false;
  const submitModal = async e => {
    e?.preventDefault();
    if (busy) return;
    busy = true;
    await attemptLogin({
      email: em.value.trim(),
      password: pw.value,
      page: "webmail",
      remember: true,
      msg: modal.querySelector(".msg"),
      btn: go,
      next: modal.dataset.next,
    });
    busy = false;
  };
  modal.querySelector("form")?.addEventListener("submit", submitModal);
  go.addEventListener("click", submitModal);
}

/* ---------- hero carousel ---------- */
const hero = document.getElementById("hero");

if (hero) {
  const imgs = [...hero.querySelectorAll("img")];
  const dots = document.getElementById("dots");
  let cur = 0;

  imgs.forEach((_, i) => {
    const b = document.createElement("button");
    b.className = i ? "" : "on";
    b.setAttribute("aria-label", `Slide ${i + 1}`);
    b.addEventListener("click", () => show(i));
    dots.appendChild(b);
  });

  function show(i) {
    imgs[cur].classList.remove("active");
    dots.children[cur].classList.remove("on");
    cur = i;
    imgs[cur].classList.add("active");
    dots.children[cur].classList.add("on");
  }

  setInterval(() => show((cur + 1) % imgs.length), 5000);
}

/* ---------- chrome ---------- */
document.getElementById("accept")?.addEventListener("click", () => {
  document.getElementById("cookie").remove();
  localStorage.setItem("mth_cookies", "1");
});

document.getElementById("up")?.addEventListener("click", () => {
  scrollTo({ top: 0, behavior: "smooth" });
});

document.getElementById("burger")?.addEventListener("click", () => {
  document.getElementById("nav").classList.toggle("open");
});

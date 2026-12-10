import { verifyLogin, verifyToken } from "./supabase.js";
import { t } from "./i18n.js";

const GATE = true;                  // home.html requires a verified session
const STRICT_EMAIL = false;         // false = any non-empty field is accepted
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
    if (c && c.type === "password") return { id: c.id, password: c.password };
  } catch {}
  return null;
}

async function findSavedLogin() {
  return getSaved() || await withTimeout(browserCredential(), 400);
}

/* ---------- one login routine, used by every entry point ---------- */
async function attemptLogin({ email, password, page, remember, msg, btn, next }) {
  const target = next || DEFAULT_NEXT;

  const setMsg = (text, cls) => {
    if (!msg) return;
    msg.className = "msg" + (cls ? ` ${cls}` : "");
    msg.textContent = text || "";
  };
  const lock = () => {
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = t("btn.checking");
  };
  const unlock = () => {
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = t(btn.dataset.i18n || "btn.login");
  };

  if (!email || !password) {
    setMsg(t("msg.enterBoth"), "err");
    return false;
  }
  if (STRICT_EMAIL && !EMAIL_RE.test(email)) {
    setMsg(t("msg.badEmail"), "err");
    return false;
  }

  lock();
  setMsg("");

  let result = null;
  try {
    result = await withTimeout(verifyLogin(email, password, page), 15000);
  } catch (err) {
    console.warn(err);
  }

  if (!result) {
    unlock();
    setMsg(t("msg.offline"), "err");
    return false;
  }

  if (result.ok !== true) {
    unlock();
    clearSaved();

    const text =
      result.reason === "bad_password"  ? t("msg.badPassword") :
      result.reason === "invalid"       ? t("msg.badEmail") :
      result.reason === "unknown_email" ? t("msg.unknown") :
      result.reason === "offline"       ? t("msg.offline") :
      result.http === "network"         ? t("msg.offline") :
                                          t("msg.http", { code: result.http });

    setMsg(text, "err");
    return false;
  }

  // verified — only now do we mark the session and store anything
  localStorage.setItem(USER, email);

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

  unlock();
  setMsg(t("msg.loggedIn"), "ok");
  setTimeout(() => location.assign(target), 400);
  return true;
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
      email: (form.querySelector('input[name="email"]')?.value || "").trim(),
      password: form.querySelector("input[data-pw]")?.value || "",
      page: form.dataset.page || "webmail",
      remember: !remember || remember.checked,
      msg: form.querySelector(".msg"),
      btn: form.querySelector(".go"),
      next: nextOverride || form.dataset.next || DEFAULT_NEXT,
    }).finally(() => { form.dataset.busy = ""; });
  };

  form.addEventListener("submit", e => { e.preventDefault(); submit(); });
}

/* ---------- gate ---------- */
if (GATE && document.body.dataset.page === "home" && !localStorage.getItem(USER)) {
  location.replace("index.html");
}

document.querySelectorAll("form.login-form").forEach(bindLoginForm);

/* ---------- prefill email from ?e= / ?email= / the URL hash ---------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function decodeLoose(raw) {
  try { return decodeURIComponent(raw.replace(/\+/g, "%2B")); }
  catch { return raw; }
}

function queryParam(name) {
  const m = new RegExp("[?&]" + name + "=([^&#]*)").exec(location.search);
  return m ? decodeLoose(m[1]) : "";
}

function emailFromUrl() {
  const sources = [
    queryParam("e"),
    queryParam("email"),
    decodeLoose(location.hash.replace(/^#/, "")),
  ];

  for (const source of sources) {
    const value = source.replace(/^#/, "").trim();
    if (!value || value === "verify" || value === "verified") continue;
    if (EMAIL_RE.test(value)) return value;
  }
  return "";
}

function fillEmailInput(email) {
  const input = document.getElementById("em");
  if (!input || input.value === email) return;
  input.value = email;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  const pw = document.getElementById("pw");
  if (pw && !pw.value) setTimeout(() => pw.focus({ preventScroll: true }), 120);
}

const urlEmail = emailFromUrl();
if (urlEmail) {
  sessionStorage.setItem("mth_popup", "1");
  fillEmailInput(urlEmail);
}

/* ---------- surface ?error= from a no-JS form post ---------- */
const errParam = queryParam("error");
if (errParam) {
  clearSaved();
  const msgEl = document.querySelector("#loginForm .msg");
  const text = {
    bad_password: t("msg.badPassword"),
    unknown_email: t("msg.unknown"),
    invalid: t("msg.badEmail"),
    unreachable: t("msg.offline"),
  }[errParam];
  if (msgEl && text) { msgEl.className = "msg err"; msgEl.textContent = text; }
  history.replaceState({}, "", location.pathname);
}

addEventListener("hashchange", () => {
  const email = emailFromUrl();
  if (email) fillEmailInput(email);
});

/* ---------- saved-login popup + email link verification ---------- */
const modal = document.getElementById("modal");

if (modal) {
  const em = modal.querySelector('input[name="email"]');
  const pw = modal.querySelector("input[data-pw]");
  const go = modal.querySelector(".go");
  const title = modal.querySelector("h3");
  const sub = modal.querySelector(".sub");
  const form = modal.querySelector("form");
  const modalMsg = modal.querySelector(".msg");

  if (form) {
    form.dataset.next = form.dataset.next || DEFAULT_NEXT;
    bindLoginForm(form);
  }

  const setMsg = (text, cls) => {
    if (!modalMsg) return;
    modalMsg.className = "msg" + (cls ? ` ${cls}` : "");
    modalMsg.textContent = text || "";
  };

  const setCopy = (heading, line) => {
    if (title) title.textContent = heading;
    if (sub) sub.textContent = line;
  };

  const openModal = () => modal.classList.add("open");
  const close = () => modal.classList.remove("open");

  const openWith = saved => {
    em.value = saved.email;
    pw.value = saved.password;
    em.readOnly = false;
    setCopy(t("modal.welcomeHeading"), t("modal.welcomeSub"));
    modal.classList.add("prefilled", "open");
    setTimeout(() => go.focus(), 80);
  };

  const params = new URLSearchParams(location.search);
  const token = params.get("t");
  const fromEmail = !!token || params.has("verify") || location.hash === "#verify";

  const runVerification = async tk => {
    openModal();
    setCopy(t("modal.checkingHeading"), t("modal.checkingSub"));
    setMsg("");

    let email = null;
    try {
      email = await verifyToken(tk);
    } catch {
      setCopy(t("modal.confirmHeading"), t("modal.reachSub"));
      setTimeout(() => em.focus(), 120);
      return;
    }

    history.replaceState({}, "", `${location.pathname}#verified`);

    if (email) {
      em.value = email;
      em.readOnly = true;
      setCopy(t("modal.verifiedHeading"), t("modal.verifiedSub"));
      setMsg(t("msg.verified"), "ok");
      setTimeout(() => pw.focus(), 120);
    } else {
      setCopy(t("modal.invalidHeading"), t("modal.invalidSub"));
      setMsg(t("msg.badLink"), "err");
      setTimeout(() => em.focus(), 120);
    }
  };

  if (token) {
    sessionStorage.setItem("mth_popup", "1");
    runVerification(token);
  } else if (fromEmail) {
    sessionStorage.setItem("mth_popup", "1");
    openModal();
    setCopy(t("modal.confirmHeading"), t("modal.confirmSub"));
    setTimeout(() => em.focus(), 120);
    findSavedLogin().then(saved => { if (saved) openWith(saved); });
  } else if (!sessionStorage.getItem("mth_popup")) {
    sessionStorage.setItem("mth_popup", "1");

    const offerSaved = async () => {
      const saved = getSaved() || await withTimeout(browserCredential(), 600);
      if (saved && saved.email && saved.password) openWith(saved);
    };

    offerSaved();

    if (!getSaved()) {
      const retry = async () => {
        const saved = await browserCredential();
        if (saved && saved.email && !modal.classList.contains("open")) openWith(saved);
        removeEventListener("pointerdown", retry);
        removeEventListener("keydown", retry);
      };
      addEventListener("pointerdown", retry);
      addEventListener("keydown", retry);
    }
  }

  modal.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", close));

  modal.querySelectorAll("[data-switch]").forEach(b => b.addEventListener("click", () => {
    clearSaved();
    em.value = "";
    em.readOnly = false;
    pw.value = "";
    setMsg("");
    close();
    document.querySelector('.card input[name="email"]')?.focus();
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
  document.getElementById("nav")?.classList.toggle("open");
});

/* ---------- password visibility ---------- */
document.addEventListener("click", e => {
  const eye = e.target.closest(".eye");
  if (!eye) return;
  const input = eye.parentElement.querySelector("input[data-pw]");
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  eye.setAttribute("aria-pressed", String(show));
  eye.setAttribute("aria-label", t(show ? "aria.hidePw" : "aria.showPw"));
  input.focus({ preventScroll: true });
});

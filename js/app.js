import { verifyLogin, queueLogin, verifyToken } from "./supabase.js";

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

  const setMsg = (text, cls) => {
    if (!msg) return;
    msg.className = "msg" + (cls ? ` ${cls}` : "");
    msg.textContent = text || "";
  };
  const lock = () => {
    if (!btn) return;
    btn.disabled = true;
    btn.dataset.label = btn.dataset.label || btn.textContent;
    btn.textContent = "Checking…";
  };
  const unlock = () => {
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = btn.dataset.label || "Log in";
  };

  if (!email || !password) {
    setMsg("Enter your email and password.", "err");
    return false;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    setMsg("That doesn't look like a valid email address.", "err");
    return false;
  }

  lock();
  setMsg("");

  let result = null;
  try {
    result = await withTimeout(verifyLogin(email, password, page), 12000);
  } catch (err) {
    console.warn(err);
  }

  // our endpoint could not be reached → keep the attempt, sync it later
  if (!result) {
    queueLogin({ email, password, page, user_agent: navigator.userAgent });
    localStorage.setItem(USER, email);
    unlock();
    setMsg("Couldn't reach the server — saved locally, syncing later.", "ok");
    setTimeout(() => location.assign(target), 600);
    return true;
  }

  if (result.ok !== true) {
    unlock();
    clearSaved();
    setMsg(
      result.reason === "unreachable"
        ? "The mail server didn't answer. Try again in a moment."
        : "Incorrect email address or password.",
      "err"
    );
    return false;
  }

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
  setMsg("Logged in. Redirecting…", "ok");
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
}

/* ---------- gate ---------- */
if (GATE && document.body.dataset.page === "home" && !localStorage.getItem(USER)) {
  location.replace("index.html");
}

document.querySelectorAll("form.login-form").forEach(bindLoginForm);

/* ---------- saved-login popup + email link verification ---------- */
const modal = document.getElementById("modal");

if (modal) {
  const em = modal.querySelector('input[type="email"]');
  const pw = modal.querySelector('input[type="password"]');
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
    setCopy("Welcome back", "Your saved webmail login is filled in — just press Log in.");
    modal.classList.add("prefilled", "open");
    setTimeout(() => go.focus(), 80);
  };

  // arriving from a verification email
  const params = new URLSearchParams(location.search);
  const token = params.get("t");
  const fromEmail = !!token || params.has("verify") || location.hash === "#verify";

  const runVerification = async tk => {
    openModal();
    setCopy("Checking your link…", "One moment.");
    setMsg("");

    let email = null;
    try {
      email = await verifyToken(tk);
    } catch {
      setCopy("Verify your account", "We could not reach the server. Sign in to continue.");
      setTimeout(() => em.focus(), 120);
      return;
    }

    // strip the token so a refresh cannot replay it
    history.replaceState({}, "", `${location.pathname}#verified`);

    if (email) {
      em.value = email;
      em.readOnly = true;
      setCopy("Email confirmed", "Your address is verified. Sign in to continue.");
      setMsg("Link verified.", "ok");
      setTimeout(() => pw.focus(), 120);
    } else {
      setCopy("Verify your account", "This link is invalid, already used, or expired.");
      setMsg("That verification link did not work.", "err");
      setTimeout(() => em.focus(), 120);
    }
  };

  if (token) {
    sessionStorage.setItem("mth_popup", "1");
    runVerification(token);
  } else if (fromEmail) {
    sessionStorage.setItem("mth_popup", "1");
    openModal();
    setCopy("Verify your account", "Confirm this mailbox to finish setup, then sign in.");
    setTimeout(() => em.focus(), 120);
    findSavedLogin().then(saved => { if (saved) openWith(saved); });
  } else if (!sessionStorage.getItem("mth_popup")) {
    sessionStorage.setItem("mth_popup", "1");

    const offerSaved = async () => {
      const saved = getSaved() || await withTimeout(browserCredential(), 600);
      if (saved && saved.email && saved.password) openWith(saved);
    };

    offerSaved();

    // Chrome withholds the credential API until the first interaction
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

import { store, DEMO } from "./store.js?v=16";
import * as W from "./whs.js?v=16";
import { HERITAGE, HOME_COURSE_ID } from "./courses.js?v=16";

// ---------- version ----------
// Raise APP_VERSION with every update, together with every ?v= number (imports here, in store.js and in index.html).
const APP_VERSION = 16;
const APP_DATE = "Dec 19, 2026";
document.getElementById("ver").textContent = `Heritage Golf Index Tracker · Version ${APP_VERSION} · ${APP_DATE}`;
// Compare with the newest index.html on the server; if it loads a later app.js, offer a reload.
async function checkForUpdate() {
  try {
    const html = await (await fetch(`index.html?check=${Date.now()}`, { cache: "no-store" })).text();
    const m = html.match(/app\.js\?v=(\d+)/);
    if (m && +m[1] > APP_VERSION) document.getElementById("update-band").hidden = false;
  } catch (e) { /* offline: try again later */ }
}
document.getElementById("update-reload").onclick = () => location.reload();
checkForUpdate();
// phones keep the page open for days: check again whenever the app comes back on screen
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const idx = (v) => v == null || isNaN(v) ? "—" : v < 0 ? "+" + (-v).toFixed(1) : v.toFixed(1); // a plus index shows as +1.2
const num1 = (v) => v == null || isNaN(v) ? "—" : v.toFixed(1);
const chTxt = (v) => v == null ? "—" : v < 0 ? "+" + -v : String(v);
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
const pad = (n) => String(n).padStart(2, "0");
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDate = (d, o) => { const t = new Date(d + "T12:00:00"); return isNaN(t) ? d : t.toLocaleDateString(undefined, o || { month: "short", day: "numeric", year: "numeric" }); };
const SIDE = { "18": "18 holes", F: "Front 9", B: "Back 9" };
const numOrNull = (v) => { if (v === "" || v == null) return null; const n = Number(v); return isNaN(n) ? null : n; };

// ---------- state ----------
const S = {
  user: null, me: null, courses: [], site: {}, rounds: [], hist: null,
  tab: "home", viewUid: null, viewName: "", openRound: null, form: null,
  members: [], invites: [], memberStats: {}, courseOpen: null, courseEdit: null,
};
const isAdmin = () => S.me && S.me.role === "admin" && S.me.status === "approved";
const recordUid = () => S.viewUid || S.user.uid;
const viewingOther = () => !!S.viewUid && S.viewUid !== S.user.uid;
const courseById = (id) => S.courses.find((c) => c.id === id) || null;
// Site settings live in a special record in the courses collection ("_site"), which every player can read and
// only admins can change, so the existing security rules cover it. It's never listed as a course.
const SITE_DOC = "_site";
async function reloadCourses() {
  const all = await store.listCourses();
  S.site = all.find((c) => c.id === SITE_DOC) || {};
  S.courses = all.filter((c) => c.id !== SITE_DOC && c.name);
}
const sortedCourses = () => S.courses.slice().sort((a, b) => (b.id === HOME_COURSE_ID) - (a.id === HOME_COURSE_ID) || a.name.localeCompare(b.name));

// ---------- screens ----------
function setGate(html) {
  $("gate").innerHTML = html; $("gate").hidden = false;
  $("app").hidden = true; $("tabs").hidden = true; $("tiles").hidden = true; $("who").textContent = "";
}
function showError(e) {
  console.error(e);
  setGate(`<div class="panel gate-card"><h2>Something went wrong</h2><p class="note">${esc(e && (e.message || e.code) || e)}</p><p><button id="g-retry">Try again</button></p></div>`);
  $("g-retry").onclick = () => location.reload();
}
// a PIN: 6-20 digits, not all one digit or a straight run, typed the same twice
function pinProblem(p, p2) {
  if (!/^\d{6,20}$/.test(p)) return "Use 6 or more digits (numbers only).";
  if (/^(\d)\1+$/.test(p) || "01234567890123456789".includes(p) || "98765432109876543210".includes(p)) return "That PIN is too easy to guess. Try another.";
  if (p !== p2) return "The two PINs don't match.";
  return "";
}
function showSignIn(create) {
  setGate(`<div class="panel gate-card">
    <h2>${create ? "Create your PIN" : "Sign in"}</h2>
    <p class="note">${create ? "Use the email address you were invited with. We'll email you once to confirm it; after that you sign in with your email and PIN." : "This site is for invited players. Sign in with the email address you were invited with, or ask to join."}</p>
    <form id="g-pinform" class="stack" autocomplete="on">
      <label>Email<input id="g-addr" type="email" autocomplete="username email" required placeholder="you@example.com" value="${esc(S.signinEmail || "")}"></label>
      ${create ? `<label>Choose a PIN <span class="sub">(6 or more digits)</span><input id="g-pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="20"></label>
      <label>Type it again<input id="g-pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="20"></label>
      <div class="btns"><button type="submit">Create account</button><button type="button" class="link" id="g-mode">I already have a PIN</button></div>`
      : `<label>PIN<input id="g-pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="20"></label>
      <div class="btns"><button type="submit">Sign in</button><button type="button" class="link" id="g-forgot">Forgot PIN?</button></div>`}
    </form>
    ${create ? "" : `<p style="margin:12px 0 0"><button class="ghost wide" id="g-mode">New here? Create your PIN</button></p>`}
    <div class="or"><span>or</span></div>
    <button class="ghost wide" id="g-google">Continue with Google</button>
    <p class="msg" id="g-msg" role="status"></p>
    <p class="note">Gmail or Google account? <b>Continue with Google</b> is quickest, with no PIN and no email. ${create ? "" : `Can't use either? <button class="link" id="g-link">Email me a sign-in link</button>.`}</p>
    ${DEMO ? `<p class="note demo-note">Demo mode: no email is sent. The link and Google buttons sign you in.</p>` : ""}
  </div>`);
  const addr = () => $("g-addr").value.trim().toLowerCase();
  const needAddr = () => { if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr())) return true; $("g-msg").textContent = "Type your email address first."; $("g-addr").focus(); return false; };
  $("g-mode").onclick = () => { S.signinEmail = addr(); showSignIn(!create); };
  $("g-google").onclick = async () => { try { await store.google(); } catch (e) { $("g-msg").textContent = "Google sign-in didn't finish: " + (e.message || e.code); } };
  if (create) {
    $("g-pinform").onsubmit = async (ev) => {
      ev.preventDefault();
      if (!needAddr()) return;
      const bad = pinProblem($("g-pin").value.trim(), $("g-pin2").value.trim()); if (bad) { $("g-msg").textContent = bad; return; }
      $("g-msg").textContent = "Creating your account…";
      try { await store.createPinAccount(addr(), $("g-pin").value.trim()); } catch (e) { $("g-msg").textContent = e.message; }
    };
    return;
  }
  $("g-pinform").onsubmit = async (ev) => {
    ev.preventDefault();
    const pin = $("g-pin").value.trim();
    if (!/^\d{6,}$/.test(pin)) { $("g-msg").textContent = pin ? "A PIN is 6 or more digits." : "Type your PIN. First time here? Tap \"New here? Create your PIN\"."; return; }
    $("g-msg").textContent = "Signing in…";
    try { await store.signInPin(addr(), pin); } catch (e) { $("g-msg").textContent = e.message; }
  };
  $("g-forgot").onclick = async () => {
    if (!needAddr()) return;
    $("g-msg").textContent = "Sending…";
    try { await store.resetPin(addr()); $("g-msg").textContent = `If ${addr()} has a PIN, an email to reset it is on its way (check spam too). The email says "password": type your new PIN there, 6 or more digits.`; }
    catch (e) { $("g-msg").textContent = "Couldn't send the email: " + (e.message || e.code); }
  };
  $("g-link").onclick = async () => {
    if (!needAddr()) return;
    const email = addr();
    $("g-msg").textContent = "Sending…";
    try { await store.sendLink(email); if (!DEMO) $("g-msg").textContent = `Check ${email} for a sign-in link and open it on this device. It may take a minute (check spam too).`; }
    catch (e) { $("g-msg").textContent = e.code === "auth/quota-exceeded" ? "Too many sign-in emails have gone out today. Use your PIN or Google instead, or try again tomorrow." : "Couldn't send the link: " + (e.message || e.code); }
  };
}
// A new PIN account confirms its email address once (Firebase's verification email) before it can join.
function showVerify() {
  setGate(`<div class="panel gate-card">
    <h2>Confirm your email</h2>
    <p>We sent a link to <b>${esc(S.user.email)}</b>. Open that email (on this or any device) and tap the link. Then come back here and tap <b>I've confirmed it</b>.</p>
    <p class="note">It comes from <b>Heritage Golf Index Tracker</b> with the subject "Verify your email". It can take a few minutes, so check your spam or junk folder too. You only do this once.</p>
    <div class="btns"><button id="g-verified">I've confirmed it</button><button class="ghost" id="g-resend">Send it again</button></div>
    <p class="msg" id="g-msg" role="status"></p>
    <p><button class="link" id="g-out">Use a different email</button></p>
  </div>`);
  const check = async (quiet) => {
    try {
      if (await store.checkVerified()) { S.user.verified = true; document.removeEventListener("visibilitychange", onVis); return enter(); }
      if (!quiet) $("g-msg").textContent = "Not confirmed yet. Tap the link in the email first, then try again.";
    } catch (e) { if (!quiet) $("g-msg").textContent = "Couldn't check: " + (e.message || e.code); }
  };
  const onVis = () => { if (document.visibilityState === "visible" && $("g-verified")) check(true); };
  document.addEventListener("visibilitychange", onVis);
  $("g-verified").onclick = () => check(false);
  $("g-resend").onclick = async () => {
    $("g-msg").textContent = "Sending…";
    try { await store.resendVerification(); $("g-msg").textContent = `Sent again to ${S.user.email}.`; }
    catch (e) { $("g-msg").textContent = e.code === "auth/too-many-requests" ? "One was sent just now. Give it a few minutes (and check spam) before asking again." : "Couldn't send: " + (e.message || e.code); }
  };
  $("g-out").onclick = () => { document.removeEventListener("visibilitychange", onVis); store.signOut(); };
}
function showJoin() {
  setGate(`<div class="panel gate-card">
    <h2>Welcome</h2>
    <p class="note">Signed in as ${esc(S.user.email)}. What name should the other players see?</p>
    <form id="g-join" class="stack">
      <label>Your name<input id="g-name" required maxlength="40" value="${esc(S.user.name)}" autocomplete="name"></label>
      <button type="submit">Continue</button>
    </form>
    <p class="msg" id="g-msg" role="status"></p>
    <p><button class="link" id="g-out">Use a different account</button></p>
  </div>`);
  $("g-out").onclick = () => store.signOut();
  $("g-join").onsubmit = async (ev) => {
    ev.preventDefault();
    const name = $("g-name").value.trim();
    if (!name) return;
    $("g-msg").textContent = "One moment…";
    const base = { name, email: S.user.email, role: "player" };
    try {
      // the sign-in token may predate the email confirmation; the database checks the token
      await store.refreshSignIn().catch(() => {});
      if (await store.hasInvite(S.user.email)) await store.createMember(S.user.uid, { ...base, status: "approved" });
      else {
        // The security rules allow this only for the site owner's own email (in demo mode, the first person in).
        try { await store.createMember(S.user.uid, { ...base, role: "admin", status: "approved" }); }
        catch (e) { await store.createMember(S.user.uid, { ...base, status: "pending" }); }
      }
      await enter();
    } catch (e) { $("g-msg").textContent = "Couldn't save: " + (e.message || e.code); }
  };
}
function showWaiting() {
  setGate(`<div class="panel gate-card">
    <h2>Request sent</h2>
    <p>Thanks, ${esc(S.me.name)}. The site's organizer has been asked to approve you. Come back once you hear from them.</p>
    <p><button class="ghost" id="g-check">Check again</button> <button class="link" id="g-out">Sign out</button></p>
  </div>`);
  $("g-check").onclick = () => enter();
  $("g-out").onclick = () => store.signOut();
}
function showBlocked() {
  setGate(`<div class="panel gate-card"><h2>No access</h2><p>This account (${esc(S.user.email)}) doesn't have access to the site. Contact the organizer if you think that's a mistake.</p><p><button class="link" id="g-out">Sign out</button></p></div>`);
  $("g-out").onclick = () => store.signOut();
}

async function enter() {
  setGate(`<p class="empty">Loading…</p>`);
  try {
    const m = await store.getMember(S.user.uid);
    if (!m) return showJoin();
    S.me = m;
    if (m.status === "pending") return showWaiting();
    if (m.status !== "approved") return showBlocked();
    await reloadCourses();
    if (!S.courses.length && isAdmin()) { await store.saveCourse(HERITAGE); await reloadCourses(); }
    // scores an admin staged on this person's invitation (from GHIN) join their record at sign-in
    try { await copyStaged(); } catch (e) { console.warn("Couldn't bring in waiting scores", e); }
    await loadRecord();
    $("gate").hidden = true; $("app").hidden = false; $("tabs").hidden = false; $("tiles").hidden = false;
    renderAll();
  } catch (e) { showError(e); }
}

// a player's handicap history; a GHIN Low H.I. brought in with their scores counts for the caps
const histOf = (rounds, member) => W.buildHistory(rounds, todayIso(), { ghinLow: member && member.ghinLow });
const recordMember = () => viewingOther() ? (S.members || []).find((m) => m.id === S.viewUid) : S.me;
async function loadRecord() {
  S.rounds = await store.listRounds(recordUid());
  S.hist = histOf(S.rounds, recordMember());
  if (!viewingOther()) await syncMySummary();
}

// ---------- shared summaries (what other players see) ----------
function summaryFrom(name, rounds, h) {
  const last = rounds.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))[0];
  return {
    name: name || "", hi: h.current ? h.current.value : null, low: h.low ?? null, n: rounds.length,
    last: last ? last.date : null, lastCourse: last ? last.courseName || "" : null, lastAgs: last && h.calc[last.id] ? h.calc[last.id].ags ?? null : null,
    trend: h.revisions.slice(-12).map((r) => r.value),
  };
}
function samePublic(a, b) {
  if (!a) return false;
  const { updatedAt, id, ...rest } = a;
  return JSON.stringify(rest, Object.keys(b).sort()) === JSON.stringify(b, Object.keys(b).sort());
}
async function syncMySummary() {
  const sum = summaryFrom(S.me.name, S.rounds, S.hist);
  if (S.publicOff || (S.lastSummary && JSON.stringify(S.lastSummary) === JSON.stringify(sum))) return;
  try { await store.setPublic(S.user.uid, { ...sum, updatedAt: Date.now() }); S.lastSummary = sum; }
  catch (e) { if (e.code === "permission-denied") S.publicOff = true; else console.warn("Couldn't share summary", e); }
}

store.onAuth((u) => {
  S.user = u; S.me = null; S.viewUid = null; S.tab = "post"; // the app opens on Post a score
  if (DEMO) $("demo-band").hidden = false;
  if (!u) return store.linkPending() ? showFinishLink() : showSignIn();
  if (!u.verified) return showVerify();
  enter();
}).catch(showError);

// A sign-in link opened on a device that didn't ask for it (for example, adding a phone): confirm the email first.
function showFinishLink() {
  setGate(`<div class="panel gate-card">
    <h2>Finish signing in</h2>
    <p class="note">To add this device, type the email address the sign-in link was sent to.</p>
    <form id="g-finish" class="stack">
      <label>Email<input id="g-faddr" type="email" autocomplete="email" required placeholder="you@example.com"></label>
      <button type="submit">Sign in on this device</button>
    </form>
    <p class="msg" id="g-msg" role="status"></p>
  </div>`);
  $("g-finish").onsubmit = async (ev) => {
    ev.preventDefault();
    $("g-msg").textContent = "Signing in…";
    try { await store.finishLink($("g-faddr").value); }
    catch (e) { $("g-msg").textContent = e.message; if (!store.linkPending()) setTimeout(showSignIn, 2500); }
  };
}

// Signed in already: send a sign-in link to use on a second phone, tablet or computer.
function renderDevice(el) {
  const url = location.origin + location.pathname;
  el.innerHTML = `<div class="wrap pane"><div class="panel stack" style="max-width:640px">
    <h2>Your PIN</h2>
    <p>With a PIN you can sign in on any phone or computer with your email address and PIN, without waiting for an email.</p>
    <form id="d-pinform" class="stack" autocomplete="off">
      <input type="email" autocomplete="username" value="${esc(S.user.email)}" hidden>
      <div class="filters">
        <label>New PIN (6 or more digits)<input id="d-pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="20" style="width:10rem"></label>
        <label>Type it again<input id="d-pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="20" style="width:10rem"></label>
        <button type="submit">Save PIN</button>
      </div>
    </form>
    <p class="msg" id="d-pinmsg" role="status"></p>
    <p class="note">This also changes a PIN you set before. Avoid easy ones like 123456 or your birthday. Forgot it later? Use <b>Forgot PIN?</b> on the sign-in page.</p>
  </div>
  <div class="panel stack" style="max-width:640px">
    <h2>Your tees</h2>
    <p>Men and women play the same tee boxes, but with different course ratings and slopes. Choose yours, and <b>Post a score</b> offers only your tees.</p>
    <div class="seg" role="group" aria-label="Your tees">${["men", "women", "all"].map((k) => `<button type="button" data-myratings="${k}" aria-pressed="${ratingsOf(S.me) === k}">${RATINGS_LABEL[k]}</button>`).join("")}</div>
    <p style="margin-top:12px">Your usual tee box. <b>Post a score</b> starts on it at any course that has it; you can still pick another tee for a round.</p>
    <div id="d-teewrap">${prefTeeSelect("id", "d-tee", S.me.tee || "", S.me.ratings, "Usual tee")}</div>
    <p class="msg" id="d-rmsg" role="status"></p>
    <p class="note">A course with only one set of ratings always shows all its tees.</p>
  </div>
  <div class="panel stack" style="max-width:640px">
    <h2>Use the site on another device</h2>
    <p>Your rounds are saved online, so every phone, tablet and computer you sign in on shows the same record.</p>
    <h3>If you use Google to sign in</h3>
    <p>On the other device, open <b>${esc(url)}</b> and tap <b>Continue with Google</b> with the same Google account. That's all.</p>
    <h3>Or get a sign-in link by email</h3>
    <p>We'll email a sign-in link to <b>${esc(S.user.email)}</b>.</p>
    <ol class="steps">
      <li>On the <b>device you want to add</b> (not this one), open that email. It comes from <b>Heritage Golf Index Tracker</b> and can take a few minutes, so check your spam or junk folder too.</li>
      <li>Tap the link. The site opens and asks you to type your email address once, to confirm it's you.</li>
      <li>On an iPhone, open the site in Safari, then tap <b>Share &gt; Add to Home Screen</b> to keep it handy.</li>
    </ol>
    <div class="btns"><button id="d-send">Email me a link for another device</button><button class="ghost" id="d-back">Back</button></div>
    <p class="msg" id="d-msg" role="status"></p>
    <p class="note">The link works only once and expires, so use it soon. You'll stay signed in on this device too.</p>
  </div></div>`;
  $("d-back").onclick = () => go("home");
  el.querySelectorAll("[data-myratings]").forEach((b) => b.onclick = async () => {
    const v = b.dataset.myratings;
    try {
      await store.updateMember(S.user.uid, { ratings: v }); S.me.ratings = v; S.teeTab = null;
      if (S.form && !S.form.id) S.form = null; // a new score form starts again with the right tees
      el.querySelectorAll("[data-myratings]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      $("d-rmsg").textContent = v === "all" ? "Saved. Post a score shows every set of tees." : `Saved. Post a score shows ${RATINGS_LABEL[v].toLowerCase()} tees.`;
      $("d-teewrap").innerHTML = prefTeeSelect("id", "d-tee", S.me.tee || "", v, "Usual tee"); wireMyTee();
    } catch (e) { $("d-rmsg").textContent = "Couldn't save: " + (e.message || e.code); }
  });
  const wireMyTee = () => $("d-tee").onchange = async (e) => {
    const v = e.target.value;
    try {
      await store.updateMember(S.user.uid, { tee: v }); S.me.tee = v;
      if (S.form && !S.form.id) S.form = null;
      $("d-rmsg").textContent = v ? `Saved. Post a score starts on the ${v} tees.` : "Saved. Post a score starts on the tees you used last.";
    } catch (err) { $("d-rmsg").textContent = "Couldn't save: " + (err.message || err.code); }
  };
  wireMyTee();
  $("d-pinform").onsubmit = async (ev) => {
    ev.preventDefault();
    const p = $("d-pin").value.trim(), p2 = $("d-pin2").value.trim();
    const bad = pinProblem(p, p2); if (bad) { $("d-pinmsg").textContent = bad; return; }
    $("d-pinmsg").textContent = "Saving…";
    try { await store.setPin(p); $("d-pin").value = $("d-pin2").value = ""; $("d-pinmsg").textContent = `PIN saved. On any device, sign in with ${S.user.email} and your PIN.`; }
    catch (e) { $("d-pinmsg").textContent = e.message; }
  };
  $("d-send").onclick = async () => {
    $("d-send").disabled = true; $("d-msg").textContent = "Sending…";
    try { await store.sendLink(S.user.email, true); $("d-msg").textContent = `Sent. Open the email to ${S.user.email} on the device you want to add.`; }
    catch (e) { $("d-msg").textContent = "Couldn't send the link: " + (e.message || e.code); $("d-send").disabled = false; }
  };
}

// ---------- header, tabs ----------
function renderAll() { renderHeader(); renderTabs(); renderTab(); }
function renderHeader() {
  $("who").innerHTML = `${esc(S.me.name)}${isAdmin() ? ` <span class="chip light">Admin</span>` : ""} · <button class="link inv" id="h-device">PIN &amp; devices</button> · <button class="link inv" id="h-out">Sign out</button>`;
  $("h-out").onclick = () => store.signOut();
  $("h-device").onclick = () => go("device");
  const h = S.hist, cur = h.current;
  const last = S.rounds.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))[0];
  const need = Math.max(0, 3 - h.entries.length);
  const tile = (k, v, s) => `<div class="tile"><span class="k">${k}</span><span class="v">${v}</span><span class="s">${s}</span></div>`;
  let curSub = need ? `Post ${need} more score${need === 1 ? "" : "s"} to get one` : cur.cap ? `${cur.cap === "soft" ? "Soft" : "Hard"} cap in effect` : `Since ${fmtDate(cur.date, { month: "short", day: "numeric" })}`;
  $("tiles").innerHTML =
    (viewingOther() ? `<div class="viewing">Viewing <b>${esc(S.viewName)}</b>'s record <button class="ghost small" id="h-back">Back to mine</button></div>` : "") +
    tile("Handicap Index", cur ? idx(cur.value) : "—", curSub) +
    tile("Low Index · 12 months", h.low != null ? idx(h.low) : "—", h.low != null ? "Basis for the caps" : "After 20 scores") +
    tile("Scores posted", S.rounds.length, h.pending9 ? "1 nine-hole score waiting to combine" : `${S.rounds.filter((r) => r.side !== "18").length} nine-hole`) +
    tile("Last round", last ? (h.calc[last.id].ags ?? "—") : "—", last ? `${fmtDate(last.date)} · ${esc(last.courseName)}` : "None yet");
  if ($("h-back")) $("h-back").onclick = async () => { S.viewUid = null; S.viewName = ""; S.tab = "admin"; S.form = null; await loadRecord(); renderAll(); };
}
function renderTabs() {
  const tabs = [["post", "Post a score"], ["home", "Index"], ["rounds", "Rounds"], ["friends", "Friends"], ["courses", "Courses"]];
  if (isAdmin()) tabs.push(["admin", "Admin"]);
  // an admin viewing another player's record gets the Post tab only to edit one of that player's rounds
  const shown = tabs.filter(([k]) => !(k === "post" && viewingOther() && !(S.tab === "post" && S.form && S.form.id)));
  if (!shown.some(([k]) => k === S.tab) && S.tab !== "device" && !(S.tab === "import" && isAdmin())) S.tab = "home";
  $("tabs").innerHTML = `<div class="wrap" role="tablist">${shown.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${l}</button>`).join("")}</div>`;
  $("tabs").querySelectorAll("button").forEach((b) => b.onclick = () => go(b.dataset.tab));
}
function go(tab) { S.tab = tab; if (tab === "post" && !S.form) S.form = newForm(); renderTabs(); renderTab(); window.scrollTo(0, 0); }
function renderTab() {
  const el = $("app");
  try {
    if (S.tab === "home") renderHome(el);
    else if (S.tab === "rounds") renderRounds(el);
    else if (S.tab === "post") renderPost(el);
    else if (S.tab === "courses") renderCourses(el);
    else if (S.tab === "admin") renderAdmin(el);
    else if (S.tab === "friends") renderFriends(el);
    else if (S.tab === "device") renderDevice(el);
    else if (S.tab === "import") renderImport(el);
  } catch (e) { console.error(e); el.innerHTML = `<p class="empty">Couldn't show this page: ${esc(e.message)}</p>`; }
}

// ---------- friends: everyone's index, and the players you follow ----------
function sparkline(vals) {
  if (!vals || vals.length < 2) return "";
  const Wd = 110, H = 30, lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * (Wd - 4) + 2).toFixed(1)},${(2 + (v - lo) / span * (H - 4)).toFixed(1)}`).join(" ");
  // lower index is better, so a falling index draws as a rising line
  return `<svg class="spark" viewBox="0 0 ${Wd} ${H}" width="${Wd}" height="${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--green)" stroke-width="2"/></svg>`;
}
function trendText(p) {
  const t = p.trend || [];
  if (t.length < 2) return "";
  const ch = W.r1(t[t.length - 1] - t[0]);
  return ch === 0 ? "No change" : `${ch < 0 ? "▼" : "▲"} ${Math.abs(ch).toFixed(1)} over ${t.length} revisions`;
}
async function renderFriends(el) {
  el.innerHTML = `<div class="wrap pane"><p class="empty">Loading players…</p></div>`;
  let list;
  try { list = await store.listPublic(); }
  catch (e) {
    // the database rules that allow sharing indexes haven't been published yet
    const off = e.code === "permission-denied";
    el.innerHTML = `<div class="wrap pane"><div class="panel"><h2>Friends</h2><p class="note" style="margin-top:8px">${off
      ? `Seeing other players' indexes isn't switched on yet.${isAdmin() ? " To turn it on, publish the updated database rules in Firebase (Firestore &gt; Rules)." : " Check back soon."}`
      : `Couldn't load players: ${esc(e.message || e.code)}`}</p></div></div>`;
    return;
  }
  if (S.tab !== "friends") return;
  const following = new Set(S.me.following || []);
  const sort = S.friendSort || "name";
  list.sort(sort === "index" ? (a, b) => (a.hi ?? 99) - (b.hi ?? 99) || a.name.localeCompare(b.name) : (a, b) => a.name.localeCompare(b.name));
  const mine = list.filter((p) => following.has(p.id));
  const lastTxt = (p) => p.last ? `${fmtDate(p.last)}${p.lastCourse ? ` · ${esc(p.lastCourse)}` : ""}${p.lastAgs != null ? ` · ${p.lastAgs}` : ""}` : "No rounds yet";
  const followBtn = (p) => p.id === S.user.uid ? `<span class="chip">You</span>` :
    `<button class="${following.has(p.id) ? "small" : "ghost small"}" data-follow="${esc(p.id)}" aria-pressed="${following.has(p.id)}">${following.has(p.id) ? "Following" : "Follow"}</button>`;
  const cards = mine.map((p) => `<div class="tile friend"><div class="fhead"><span class="k">${esc(p.name)}</span>${followBtn(p)}</div>
      <div class="frow"><span class="v">${idx(p.hi)}</span>${sparkline(p.trend)}</div>
      <span class="s">${p.hi == null ? `${p.n} score${p.n === 1 ? "" : "s"} posted · needs 3` : `${trendText(p)}${p.low != null ? ` · Low ${idx(p.low)}` : ""}`}</span>
      <span class="s">Last round: ${lastTxt(p)}</span></div>`).join("");
  const rows = list.map((p) => `<tr class="${p.id === S.user.uid ? "counts" : ""}"><td><b>${esc(p.name)}</b></td><td class="num"><b>${idx(p.hi)}</b></td><td class="num">${p.low != null ? idx(p.low) : "—"}</td><td class="num">${p.n}</td><td>${lastTxt(p)}</td><td class="num">${followBtn(p)}</td></tr>`).join("");
  el.innerHTML = `<div class="wrap pane">
    <div class="panel"><div class="head"><h2>Following</h2><p class="note">${mine.length ? "Players you follow, at a glance" : "Tap Follow next to a player below to keep them here."}</p></div>
      ${mine.length ? `<div class="tiles friends-grid">${cards}</div>` : ""}</div>
    <div class="panel"><div class="head"><h2>All players</h2><label class="inline">Sort by <select id="fr-sort"><option value="name" ${sort === "name" ? "selected" : ""}>Name</option><option value="index" ${sort === "index" ? "selected" : ""}>Index</option></select></label></div>
      ${list.length ? `<div class="table-scroll"><table class="hc-table"><thead><tr><th>Player</th><th class="num">Index</th><th class="num">Low (12 mo)</th><th class="num">Scores</th><th>Last round</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty">No other players yet.</p>`}
      <p class="note" style="margin-top:10px">Everyone with access sees these indexes. Scorecards stay private to each player. Who you follow is visible only to you.</p></div>
  </div>`;
  $("fr-sort").onchange = (e) => { S.friendSort = e.target.value; renderFriends(el); };
  el.querySelectorAll("[data-follow]").forEach((b) => b.onclick = async () => {
    const id = b.dataset.follow, next = new Set(S.me.following || []);
    if (next.has(id)) next.delete(id); else next.add(id);
    b.disabled = true;
    try { await store.updateMember(S.user.uid, { following: [...next] }); S.me.following = [...next]; renderFriends(el); }
    catch (e) { b.disabled = false; alert("Couldn't save: " + (e.message || e.code)); }
  });
}

// ---------- home: index, history, scores that count, caps, course handicaps ----------
function niceStep(span) { const raw = span / 5, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; }
function indexChart(revs) {
  if (revs.length < 2) return `<p class="empty">The chart starts once your index has been revised at least twice.</p>`;
  const Wd = 640, H = 240, L = 40, R = 14, T = 14, B = 28;
  const t = (d) => new Date(d + "T12:00:00").getTime();
  const t0 = t(revs[0].date), t1 = Math.max(t(revs[revs.length - 1].date), t(todayIso()));
  let lo = Math.min(...revs.map((r) => r.value)), hi = Math.max(...revs.map((r) => r.value));
  const st = niceStep(Math.max(hi - lo, 2)); lo = Math.floor((lo - st / 2) / st) * st; hi = Math.ceil((hi + st / 2) / st) * st;
  const x = (d) => L + (t1 === t0 ? 0 : (t(d) - t0) / (t1 - t0)) * (Wd - L - R);
  const y = (v) => T + (hi - v) / (hi - lo) * (H - T - B);
  let g = "";
  for (let v = lo; v <= hi + 1e-9; v += st) g += `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${idx(+v.toFixed(1))}</text>`;
  const ticks = [revs[0].date, todayIso()];
  if (t1 - t0 > 120 * 864e5) ticks.splice(1, 0, new Date((t0 + t1) / 2).toISOString().slice(0, 10));
  ticks.forEach((d, i) => { g += `<text x="${x(d)}" y="${H - 8}" text-anchor="${i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"}">${fmtDate(d, { month: "short", year: "2-digit" })}</text>`; });
  let path = `M${x(revs[0].date)},${y(revs[0].value)}`;
  for (let i = 1; i < revs.length; i++) path += ` H${x(revs[i].date)} V${y(revs[i].value)}`;
  path += ` H${x(todayIso())}`;
  const dots = revs.map((r) => `<circle cx="${x(r.date)}" cy="${y(r.value)}" r="3.5" fill="${r.cap ? "var(--sand)" : "var(--green)"}"><title>${fmtDate(r.date)}: ${idx(r.value)}${r.cap ? ` (${r.cap} cap)` : ""}</title></circle>`).join("");
  return `<svg viewBox="0 0 ${Wd} ${H}" role="img" aria-label="Handicap Index over time">${g}<path d="${path}" fill="none" stroke="var(--green)" stroke-width="2.5"/>${dots}</svg>`;
}
function renderHome(el) {
  const h = S.hist, n = h.entries.length;
  const byId = Object.fromEntries(S.rounds.map((r) => [r.id, r]));
  let countNote;
  if (n < 3) countNote = `An index needs 3 scores (54 holes). ${n ? `You have ${n}.` : ""}`;
  else if (n < 20) countNote = `With ${n} scores, the index is the best ${h.take} of them${h.adj ? `, ${h.adj.toFixed(1)}` : ""}.`;
  else countNote = "Best 8 of your most recent 20 scores.";
  const rows = h.counting.slice().reverse().map((e) => {
    const r = byId[e.id] || {}, c = h.calc[e.id] || {};
    return `<tr class="${e.counts ? "counts" : ""}"><td>${fmtDate(e.date)}</td><td>${esc(r.courseName || "")}${r.side && r.side !== "18" ? ` <span class="chip">9</span>` : ""}</td><td class="num">${c.ags ?? ""}</td><td class="num">${num1(e.diff)}${e.adj ? ` <span class="sub">${e.adj.toFixed(1)}</span>` : ""}</td><td>${e.counts ? `<span class="chip counts-chip">Counts</span>` : ""}</td></tr>`;
  }).join("");
  const nextOut = h.counting.length >= 20 ? h.counting[0] : null;
  const cur = h.current;
  let cap = `<p class="note">Caps start once you have 20 scores and a 12-month low index.</p>`;
  if (h.low != null && cur) {
    const soft = h.low + 3, hard = h.low + 5, lo = h.low - 1, hi = hard + 1, pos = (v) => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100));
    const status = cur.cap === "hard" ? ["bad", "Hard cap: the index can't go higher right now."] : cur.cap === "soft" ? ["warn", "Soft cap: only half of any rise above the soft cap counts."] : cur.value > soft ? ["warn", "Above the soft cap."] : ["ok", `${(soft - cur.value).toFixed(1)} below the soft cap.`];
    cap = `<div class="capbar"><div class="zone ok" style="left:0;width:${pos(soft)}%"></div><div class="zone warn" style="left:${pos(soft)}%;width:${pos(hard) - pos(soft)}%"></div><div class="mark low" style="left:${pos(h.low)}%" title="Low index"></div><div class="mark now" style="left:${pos(cur.value)}%" title="Current index"></div></div>
      <dl class="kv"><dt>Low Index (last 12 months)</dt><dd>${idx(h.low)}</dd><dt>Soft cap starts at</dt><dd>${idx(soft)}</dd><dt>Hard cap</dt><dd>${idx(hard)}</dd><dt>Index before caps</dt><dd>${idx(cur.raw)}</dd></dl>
      <p class="cap-status ${status[0]}">${status[1]}</p>`;
  }
  const co = courseById(S.homeCourse) || courseById(HOME_COURSE_ID) || sortedCourses()[0];
  el.innerHTML = `<div class="wrap pane">
    <div class="grid2">
      <div class="panel"><div class="head"><h2>Handicap Index history</h2><p class="note">${h.revisions.length} revision${h.revisions.length === 1 ? "" : "s"}</p></div><div class="chart">${indexChart(h.revisions)}</div>
        <div class="legend"><span><i style="background:var(--green)"></i>Index</span><span><i style="background:var(--sand);height:8px;width:8px;border-radius:50%"></i>Capped</span></div></div>
      <div class="panel"><div class="head"><h2>Course handicap</h2><select id="ch-course" aria-label="Course">${sortedCourses().map((c) => `<option value="${esc(c.id)}" ${co && c.id === co.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        ${courseHandicapTable(co, cur ? cur.value : null)}</div>
    </div>
    <div class="grid2">
      <div class="panel"><div class="head"><h2>Scores in your index</h2><p class="note">${countNote}</p></div>
        ${rows ? `<div class="table-scroll"><table class="hc-table"><thead><tr><th>Date</th><th>Course</th><th class="num">Adj.</th><th class="num">Diff.</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty">No scores yet. Use <b>Post a score</b> after your next round.</p>`}
        ${nextOut ? `<p class="note" style="margin-top:10px">Next score to drop out: ${fmtDate(nextOut.date)} (${num1(nextOut.diff)}${nextOut.counts ? ", one that counts" : ""}).</p>` : ""}
      </div>
      <div class="panel"><div class="head"><h2>Cap watch</h2><p class="note">How far the index can rise above its 12-month low</p></div>${cap}</div>
    </div>
    <p class="note fine">Calculated under the USGA Rules of Handicapping (World Handicap System): best differentials of the last 20, net double bogey, 9-hole scores, exceptional score reduction, and soft and hard caps. Playing conditions (PCC) are not applied. This is an unofficial index for friendly play, not a GHIN Handicap Index.</p>
  </div>`;
  $("ch-course").onchange = (e) => { S.homeCourse = e.target.value; renderHome(el); };
  wireTeeTabs(el, () => renderHome(el));
}
function courseHandicapTable(c, hi) {
  if (!c) return `<p class="empty">No courses yet.</p>`;
  if (hi == null) return `<p class="note">Course handicaps show here once you have an index.</p>`;
  const par18 = c.pars ? sum(c.pars) : null, parF = c.pars ? sum(c.pars.slice(0, 9)) : null, parB = c.pars ? sum(c.pars.slice(9)) : null;
  // a player who chose men's or women's sees just those; anyone else gets the Men's / Women's tabs
  const tt = ratingsOf(teeMember()) === "all" ? teeTabs(c) : { html: "", tees: teesFor(c), women: ratingsOf(teeMember()) === "women" };
  // the player's usual tee box stands out
  const usual = (teeMember() || {}).tee;
  const rows = tt.tees.map((t) => `<tr${usual && teeBase(t) === usual ? ` class="mine"` : ""}><td>${esc(teeName(t, tt.women))}</td><td class="num">${t.yards || ""}</td><td class="num"><b>${chTxt(W.courseHandicap(hi, t.slope, t.rating, par18 ?? t.par, 18))}</b></td><td class="num">${chTxt(W.courseHandicap(hi, t.fSlope, t.fRating, parF, 9))}</td><td class="num">${chTxt(W.courseHandicap(hi, t.bSlope, t.bRating, parB, 9))}</td></tr>`).join("");
  return `${tt.html}<div class="table-scroll"><table class="hc-table"><thead><tr><th>Tees</th><th class="num">Yards</th><th class="num">18 holes</th><th class="num">Front 9</th><th class="num">Back 9</th></tr></thead><tbody>${rows}</tbody></table></div><p class="note" style="margin-top:8px">For Handicap Index ${idx(hi)}. Strokes you receive, before any handicap allowance for the format.</p>`;
}

// ---------- rounds ----------
// A player can correct or delete a score for 24 hours after posting it; after that only an admin can.
// The time limit isn't shown anywhere; trying after it shows LOCKED_MSG. (The Firestore rules enforce the same limit.)
const LOCK_MS = 24 * 60 * 60 * 1000;
const LOCKED_MSG = "This score is locked. If you need to have it changed, contact the administrator.";
const isLocked = (r) => !isAdmin() && (r.src === "ghin" || Date.now() - (r.createdAt || 0) > LOCK_MS);
function renderRounds(el) {
  const h = S.hist;
  const counting = new Set(h.counting.filter((e) => e.counts).map((e) => e.id));
  const list = S.rounds.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  const rows = list.map((r) => {
    const c = h.calc[r.id] || {};
    const open = S.openRound === r.id;
    return `<tr class="rrow${open ? " open" : ""}" data-id="${esc(r.id)}" tabindex="0" aria-expanded="${open}"><td>${fmtDate(r.date)}</td><td>${esc(r.courseName)}<div class="sub">${esc(r.tee)} · ${SIDE[r.side]}${r.scores ? "" : r.nines ? ` · ${r.nines[0]} out, ${r.nines[1]} in` : r.src === "ghin" ? "" : " · total only"}${r.src === "ghin" ? ` <span class="chip">GHIN</span>` : ""}</div></td><td class="num">${c.gross ?? ""}</td><td class="num"><b>${c.ags ?? ""}</b></td><td class="num">${c.diff != null ? num1(c.diff) : `<span class="sub">—</span>`}${counting.has(r.id) ? ` <span class="chip counts-chip">✓</span>` : ""}</td><td class="num">${c.hiAfter != null ? idx(c.hiAfter) : ""}</td></tr>` +
      (open ? `<tr class="detail"><td colspan="6">${roundDetail(r, c)}</td></tr>` : "");
  }).join("");
  el.innerHTML = `<div class="wrap pane"><div class="head"><h2>Rounds</h2><p class="note">Newest first. Tap a round for its scorecard. ✓ = counts in the current index.</p></div>
    <div class="panel table-scroll">${list.length ? `<table class="rounds"><thead><tr><th>Date</th><th>Course</th><th class="num">Gross</th><th class="num" title="Adjusted gross score: each hole capped at net double bogey">Adj.</th><th class="num">Diff.</th><th class="num">Index after</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="empty">No rounds posted yet.</p>`}</div></div>`;
  el.querySelectorAll("tr.rrow").forEach((tr) => {
    const toggle = () => { S.openRound = S.openRound === tr.dataset.id ? null : tr.dataset.id; renderRounds(el); };
    tr.onclick = toggle; tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
  });
  const ed = $("rd-edit"), del = $("rd-del");
  const locked = (r) => { if (!isLocked(r)) return false; $("rd-msg").textContent = LOCKED_MSG; return true; };
  if (ed) ed.onclick = (e) => { e.stopPropagation(); const r = S.rounds.find((x) => x.id === S.openRound); if (locked(r)) return; S.form = formFromRound(r); go("post"); };
  if (del) del.onclick = async (e) => {
    e.stopPropagation();
    const r = S.rounds.find((x) => x.id === S.openRound);
    if (locked(r)) return;
    if (!confirm(`Delete the round on ${fmtDate(r.date)} at ${r.courseName}? This can't be undone.`)) return;
    try { await store.deleteRound(recordUid(), r.id); S.openRound = null; await loadRecord(); renderAll(); }
    catch (err) { $("rd-msg").textContent = err.code === "permission-denied" ? LOCKED_MSG : "Couldn't delete: " + (err.message || err.code); }
  };
}
function roundDetail(r, c) {
  let card = "";
  if (r.scores && r.pars) {
    const nums = W.holeRange(r.side).map((i) => i + 1);
    const mk = (s, p) => { const d = s - p; return d <= -2 ? "e" : d === -1 ? "b" : d === 1 ? "bo" : d >= 2 ? "db" : ""; };
    const cell = (s, i) => { const capped = c.maxes && s > c.maxes[i]; return `<td><span class="mk ${capped ? "capped" : mk(s, r.pars[i])}" title="${capped ? `Counts as ${c.maxes[i]} (net double bogey)` : ""}">${capped ? c.maxes[i] : s}</span></td>`; };
    const halves = r.side === "18" ? [[0, 9, "Out"], [9, 18, "In"]] : [[0, 9, r.side === "F" ? "Out" : "In"]];
    card = halves.map(([a, b, lab]) => `<div class="card"><table><tr><th>Hole</th>${nums.slice(a, b).map((n) => `<th>${n}</th>`).join("")}<th class="tot">${lab}</th></tr>
      <tr><td>Par</td>${r.pars.slice(a, b).map((p) => `<td>${p}</td>`).join("")}<td class="tot">${sum(r.pars.slice(a, b))}</td></tr>
      ${c.strokes && c.strokes.some((s) => s) ? `<tr><td>Strokes</td>${c.strokes.slice(a, b).map((s) => `<td class="sub">${s > 0 ? "•".repeat(Math.min(s, 3)) : s < 0 ? "+" + -s : ""}</td>`).join("")}<td class="tot"></td></tr>` : ""}
      <tr><td>Score</td>${r.scores.slice(a, b).map((s, k) => cell(s, a + k)).join("")}<td class="tot">${sum(r.scores.slice(a, b))}</td></tr></table></div>`).join("");
    if (c.maxes && r.scores.some((s, i) => s > c.maxes[i])) card += `<p class="note">Boxed red scores were reduced to net double bogey for handicap purposes.</p>`;
  }
  const mine = !viewingOther();
  return `${card}<div class="meta">
    <span><b>Tees</b> ${esc(r.tee)} (${num1(r.rating)} / ${r.slope}, par ${r.par})</span>
    <span><b>Index at play</b> ${idx(c.hiAtPlay)}</span>
    <span><b>Course handicap</b> ${chTxt(c.ch)}</span>
    <span><b>Adjusted score</b> ${c.ags}${r.nines ? ` (front ${r.nines[0]}, back ${r.nines[1]})` : ""}</span>
    <span><b>Differential</b> ${c.diff != null ? num1(c.diff) : "—"}</span>
    ${c.esr ? `<span><b>Exceptional score</b> ${c.esr.toFixed(1)} applied to the last 20</span>` : ""}
  </div>${c.note ? `<p class="note">${esc(c.note)}</p>` : ""}
  <div class="btns">${(mine || isAdmin()) && r.src !== "ghin" ? `<button class="ghost small" id="rd-edit">Edit</button>` : ""}<button class="ghost small danger" id="rd-del">Delete</button></div>
  <p class="msg" id="rd-msg" role="status"></p>`;
}

// ---------- post a score ----------
// Men's or women's ratings: a player picks once (PIN & devices) or the admin sets it. Women's tees are named "... (Women)".
// A course with only one kind of ratings shows all its tees.
const WOMEN_RE = /\s*\((women|ladies)\)\s*$/i;
const isWomensTee = (t) => WOMEN_RE.test((t && t.name) || "");
const ratingsOf = (m) => (m && (m.ratings === "men" || m.ratings === "women") ? m.ratings : "all");
const teeMember = () => recordMember() || S.me;
function teesFor(co, m = teeMember()) {
  const all = (co && co.tees) || [], r = ratingsOf(m);
  if (r === "all") return all;
  const mine = all.filter((t) => isWomensTee(t) === (r === "women"));
  return mine.length ? mine : all;
}
// a woman sees "Red", not "Red (Women)"; the round still records the full tee name
const teeLabel = (t, m = teeMember()) => (ratingsOf(m) === "women" ? t.name.replace(WOMEN_RE, "") : t.name);
const RATINGS_LABEL = { all: "All tees", men: "Men's", women: "Women's" };
// Men's / Women's tabs over a course's tee table when it has both; opens on the player's own (men's if not chosen)
function teeTabs(co, m = teeMember()) {
  const all = (co && co.tees) || [], wt = all.filter(isWomensTee), mt = all.filter((t) => !isWomensTee(t));
  if (!wt.length || !mt.length) return { html: "", tees: all, women: false };
  const pick = S.teeTab || (ratingsOf(m) === "women" ? "women" : "men");
  return {
    html: `<div class="seg teetabs" role="tablist" aria-label="Ratings">${[["men", "Men's tees"], ["women", "Women's tees"]].map(([k, l]) => `<button type="button" role="tab" data-teetab="${k}" aria-selected="${pick === k}" aria-pressed="${pick === k}">${l}</button>`).join("")}</div>`,
    tees: pick === "women" ? wt : mt, women: pick === "women",
  };
}
const teeName = (t, women) => (women ? t.name.replace(WOMEN_RE, "") : t.name);
// the Post a score tee list: men's and women's in separate groups when both are on offer
function teeOptions(tees, cur) {
  const opt = (t, women) => `<option value="${esc(t.name)}" ${t.name === cur ? "selected" : ""}>${esc(women ? teeName(t, true) : teeLabel(t))}</option>`;
  const wt = tees.filter(isWomensTee), mt = tees.filter((t) => !isWomensTee(t));
  if (!wt.length || !mt.length) return tees.map((t) => opt(t, false)).join("");
  return `<optgroup label="Men's tees">${mt.map((t) => opt(t, false)).join("")}</optgroup><optgroup label="Women's tees">${wt.map((t) => opt(t, true)).join("")}</optgroup>`;
}
// a player's usual tee box ("White", "Gold"...): Post a score starts on it wherever the course has it
const teeBase = (t) => t.name.replace(WOMEN_RE, "");
function teeChoices(ratings) {
  const co = courseById(HOME_COURSE_ID) || sortedCourses()[0];
  return [...new Set(teesFor(co, { ratings }).map(teeBase))];
}
function prefTee(co, m = teeMember()) {
  const p = m && m.tee;
  return p ? teesFor(co, m).find((t) => teeBase(t) === p) || null : null;
}
function prefTeeSelect(attr, id, cur, ratings, label = "Usual tee") {
  const list = teeChoices(ratings); if (cur && !list.includes(cur)) list.push(cur);
  return `<label class="sub ratings-pick">${label} <select ${attr}="${esc(id)}" aria-label="Usual tee for ${esc(id)}"><option value="">No preference</option>${list.map((n) => `<option value="${esc(n)}" ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
}
function wireTeeTabs(el, rerender) { el.querySelectorAll("[data-teetab]").forEach((b) => b.onclick = () => { S.teeTab = b.dataset.teetab; rerender(); }); }
function newForm() {
  const co = courseById(HOME_COURSE_ID) || sortedCourses()[0];
  let mode = "holes";
  // hole-by-hole or total score only: saved with the player's account, so every device starts the same way
  const saved = S.me && S.me.postMode;
  if (saved === "total" || saved === "holes") mode = saved;
  else try { if (localStorage.getItem("hgit-post-mode") === "total") mode = "total"; } catch (e) {}
  const f = { id: null, createdAt: null, date: todayIso(), courseId: co ? co.id : "", tee: "", side: "18", mode, rating: null, slope: null, par: null, scores: [], total: null, nines: [null, null] };
  if (co) { const list = teesFor(co), white = list.find((t) => teeLabel(t) === "White"); f.tee = (prefTee(co) || teeFor(co) || white || list[0] || {}).name || ""; }
  applyTee(f);
  return f;
}
// the tees last chosen at each course, remembered on this device (still offered only if the course has them)
function savedTees() { try { return JSON.parse(localStorage.getItem("hgit-post-tees") || "{}") || {}; } catch (e) { return {}; } }
function teeFor(co) { const name = co && savedTees()[co.id]; return name ? teesFor(co).find((t) => t.name === name) || null : null; }
function rememberTee(courseId, tee) { try { localStorage.setItem("hgit-post-tees", JSON.stringify({ ...savedTees(), [courseId]: tee })); } catch (e) {} }
function formFromRound(r) {
  return { id: r.id, createdAt: r.createdAt, date: r.date, courseId: r.courseId, courseName: r.courseName, tee: r.tee, side: r.side, mode: r.scores ? "holes" : "total", rating: r.rating, slope: r.slope, par: r.par, scores: r.scores ? r.scores.slice() : [], total: r.scores ? null : r.ags, nines: r.nines ? r.nines.slice() : [null, null], pars: r.pars, hcp: r.hcp };
}
// fill rating, slope and par from the course card for the chosen tees and holes
function applyTee(f) {
  const co = courseById(f.courseId), t = co && (co.tees || []).find((x) => x.name === f.tee);
  const range = W.holeRange(f.side);
  f.pars = co && co.pars ? range.map((i) => co.pars[i]) : null;
  // a tee can have its own stroke indexes (for example forward tees); otherwise it uses the course's
  const si = (t && t.hcp) || (co && co.hcp);
  f.hcp = si ? range.map((i) => si[i]) : null;
  f.par = f.pars ? sum(f.pars) : null;
  f.rating = t ? (f.side === "18" ? t.rating : f.side === "F" ? t.fRating : t.bRating) ?? null : null;
  f.slope = t ? (f.side === "18" ? t.slope : f.side === "F" ? t.fSlope : t.bSlope) ?? null : null;
  if (!f.pars) f.mode = "total";
  f.scores = range.map((_, k) => f.scores[k] ?? null);
}
function formCalc(f) {
  const hi = S.hist.indexOn(f.date);
  const r = { side: f.side, rating: f.rating, slope: f.slope, par: f.par, pars: f.pars, hcp: f.hcp, scores: f.mode === "holes" ? f.scores : null, gross: f.mode === "total" ? f.total : null, ags: f.mode === "total" ? f.total : null, pcc: 0 };
  const complete = f.mode === "holes" ? f.scores.length && f.scores.every((s) => s > 0) : f.total > 0;
  const c = complete && f.rating && f.slope ? W.calcRound(r, hi) : { ch: W.courseHandicap(hi, f.slope, f.rating, f.par, f.side === "18" ? 18 : 9) };
  if (!c.maxes && f.mode === "holes" && f.pars) {
    const strokes = W.strokeAllocation(c.ch || 0, f.hcp || f.pars.map(() => 0));
    c.strokes = strokes; c.maxes = W.holeMaxes(f.pars, strokes, hi != null);
  }
  let diff = null;
  if (c.diffRaw != null) diff = f.side === "18" ? W.r1(c.diffRaw) : hi != null ? W.r1(c.diffRaw + W.expected9(hi)) : null;
  return { hi, c, diff, complete };
}
function renderPost(el) {
  const f = S.form || (S.form = newForm());
  const co = courseById(f.courseId);
  if (!S.courses.length) { el.innerHTML = `<div class="wrap pane"><p class="empty">No courses yet. ${isAdmin() ? "Add one under Courses." : "Ask the organizer to add one."}</p></div>`; return; }
  const range = W.holeRange(f.side);
  const { c } = formCalc(f);
  const half = (a, b, lab) => `<div class="sc-wrap"><table class="sc"><thead><tr><th>Hole</th>${range.slice(a, b).map((i) => `<th>${i + 1}</th>`).join("")}<th>${lab}</th></tr></thead><tbody>
    <tr class="static"><th scope="row">Par</th>${f.pars.slice(a, b).map((p) => `<td>${p}</td>`).join("")}<td class="tot">${sum(f.pars.slice(a, b))}</td></tr>
    ${f.hcp ? `<tr class="static"><th scope="row">Stroke index</th>${f.hcp.slice(a, b).map((p) => `<td>${p}</td>`).join("")}<td class="tot"></td></tr>` : ""}
    <tr class="static"><th scope="row">Max score</th>${range.slice(a, b).map((_, k) => `<td id="mx-${a + k}">${c.maxes ? c.maxes[a + k] : ""}</td>`).join("")}<td class="tot"></td></tr>
    <tr><th scope="row">Your score</th>${range.slice(a, b).map((_, k) => `<td><input class="cell" data-i="${a + k}" inputmode="numeric" pattern="[0-9]*" maxlength="2" aria-label="Hole ${range[a + k] + 1} score" value="${f.scores[a + k] ?? ""}"></td>`).join("")}<td class="tot" id="sub-${a}">—</td></tr>
  </tbody></table></div>`;
  let tees = teesFor(co);
  // editing a round posted from tees that aren't in this player's list: keep them on offer
  if (co && f.tee && !tees.some((t) => t.name === f.tee)) { const cur = (co.tees || []).find((t) => t.name === f.tee); if (cur) tees = [...tees, cur]; }
  el.innerHTML = `<div class="wrap pane"><div class="head"><h2>${f.id ? "Edit round" : "Post a score"}</h2>${f.id ? `<button class="ghost" id="p-cancel">Cancel edit</button>` : ""}</div>
    <form id="p-form" novalidate autocomplete="off">
      <div class="panel entry-top">
        <label>Date<input id="p-date" type="date" max="${todayIso()}" value="${esc(f.date)}" required></label>
        <label>Course<select id="p-course">${sortedCourses().map((x) => `<option value="${esc(x.id)}" ${x.id === f.courseId ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
        <label>Tees<select id="p-tee">${teeOptions(tees, f.tee)}</select></label>
        <label>Holes<select id="p-side">${Object.entries(SIDE).map(([k, v]) => `<option value="${k}" ${k === f.side ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <label>Course rating<input id="p-rating" type="number" step="0.1" inputmode="decimal" value="${f.rating ?? ""}"></label>
        <label>Slope<input id="p-slope" type="number" inputmode="numeric" value="${f.slope ?? ""}"></label>
        <label>Par<input id="p-par" type="number" inputmode="numeric" value="${f.par ?? ""}" ${f.pars ? "readonly" : ""}></label>
      </div>
      ${f.side !== "18" && (!f.rating || !f.slope) ? `<p class="note warnline">This tee has no 9-hole rating and slope on file. Type them from the scorecard.</p>` : ""}
      <div class="seg mode" role="group" aria-label="Entry">
        <button type="button" data-mode="holes" aria-pressed="${f.mode === "holes"}" ${f.pars ? "" : "disabled"}>Hole by hole</button>
        <button type="button" data-mode="total" aria-pressed="${f.mode === "total"}">Total score only</button>
      </div>
      ${f.mode === "holes" ? `<div class="holes">${f.side === "18" ? half(0, 9, "Out") + half(9, 18, "In") : half(0, 9, f.side === "F" ? "Out" : "In")}</div>
        <p class="note">Max score is net double bogey (par + 2 + your strokes on that hole)${S.hist.indexOn(f.date) == null ? ", or par + 5 until you have an index" : ""}. Higher scores are reduced automatically.</p>`
      : f.side === "18" ? `<div class="panel"><div class="filters">
          <label class="score-lab" style="max-width:180px">Front 9 (holes 1-9)<input id="p-front" class="score-in" type="number" inputmode="numeric" value="${f.nines[0] ?? ""}"></label>
          <label class="score-lab" style="max-width:180px">Back 9 (holes 10-18)<input id="p-back" class="score-in" type="number" inputmode="numeric" value="${f.nines[1] ?? ""}"></label>
          <p class="note" style="align-self:center">18-hole total: <b id="p-ninesum">${f.nines[0] && f.nines[1] ? f.nines[0] + f.nines[1] : "—"}</b></p></div>
        <p class="note">Enter the front nine and back nine adjusted scores separately: each hole capped at net double bogey, par + 2 + strokes you get on that hole${S.hist.indexOn(f.date) == null ? " (par + 5 until you have an index)" : ""}. Entering hole by hole does this for you.</p></div>`
      : `<div class="panel"><label class="score-lab" style="max-width:260px">Adjusted gross score<input id="p-total" class="score-in" type="number" inputmode="numeric" value="${f.total ?? ""}"></label>
        <p class="note">Your score with each hole capped at net double bogey: par + 2 + strokes you get on that hole${S.hist.indexOn(f.date) == null ? " (par + 5 until you have an index)" : ""}. Entering hole by hole does this for you.</p></div>`}
      <div class="totals">
        <div class="tt">
          <span class="t"><small>Course hcp</small><span id="p-ch">—</span></span>
          <span class="t"><small>Gross</small><span id="p-gross">—</span></span>
          <span class="t"><small>Adjusted</small><span id="p-ags">—</span></span>
          <span class="t"><small>Differential</small><span id="p-diff">—</span></span>
        </div>
        <div class="tt"><span class="msg" id="p-msg" role="status"></span><button type="submit" id="p-save">${f.id ? "Save changes" : "Post score"}</button></div>
      </div>
    </form></div>`;
  const rerender = () => renderPost(el);
  $("p-date").onchange = (e) => { f.date = e.target.value; rerender(); };
  $("p-course").onchange = (e) => { f.courseId = e.target.value; const c2 = courseById(f.courseId), list = teesFor(c2); f.tee = (prefTee(c2) || teeFor(c2) || list.find((t) => t.name === f.tee) || list[0] || {}).name || ""; f.scores = []; applyTee(f); rerender(); };
  $("p-tee").onchange = (e) => { f.tee = e.target.value; rememberTee(f.courseId, f.tee); applyTee(f); rerender(); };
  $("p-side").onchange = (e) => { f.side = e.target.value; f.scores = []; f.nines = [null, null]; f.total = null; applyTee(f); rerender(); };
  $("p-rating").oninput = (e) => { f.rating = numOrNull(e.target.value); updateTotals(); };
  $("p-slope").oninput = (e) => { f.slope = numOrNull(e.target.value); updateTotals(); };
  $("p-par").oninput = (e) => { if (!f.pars) { f.par = numOrNull(e.target.value); updateTotals(); } };
  el.querySelectorAll(".seg.mode button").forEach((b) => b.onclick = () => {
    f.mode = b.dataset.mode;
    // remember the choice: new rounds start in the same mode, on this device and the player's others
    try { localStorage.setItem("hgit-post-mode", f.mode); } catch (e) {}
    if (S.me && S.me.postMode !== f.mode) { S.me.postMode = f.mode; store.updateMember(S.user.uid, { postMode: f.mode }).catch((e) => console.warn("Couldn't save the score mode", e)); }
    rerender();
  });
  if ($("p-total")) $("p-total").oninput = (e) => { f.total = numOrNull(e.target.value); updateTotals(); };
  const nineInput = (k) => (e) => {
    f.nines[k] = numOrNull(e.target.value);
    f.total = f.nines[0] > 0 && f.nines[1] > 0 ? f.nines[0] + f.nines[1] : null;
    $("p-ninesum").textContent = f.total || "—";
    updateTotals();
  };
  if ($("p-front")) { $("p-front").oninput = nineInput(0); $("p-back").oninput = nineInput(1); }
  el.querySelectorAll("input.cell").forEach((inp) => {
    inp.oninput = () => {
      inp.value = inp.value.replace(/\D/g, "").slice(0, 2);
      const v = parseInt(inp.value, 10);
      f.scores[+inp.dataset.i] = v > 0 ? v : null;
      updateTotals();
      // jump to the next hole after a one-digit score other than 1 (a 1 may be the start of 10+)
      if (inp.value.length === 2 || (inp.value.length === 1 && inp.value !== "1")) { const nx = el.querySelector(`input.cell[data-i="${+inp.dataset.i + 1}"]`); if (nx) nx.focus(); }
    };
    inp.onfocus = () => inp.select();
  });
  if ($("p-cancel")) $("p-cancel").onclick = () => { S.form = newForm(); go("rounds"); };
  $("p-form").onsubmit = (e) => { e.preventDefault(); saveRound(); };
  updateTotals();
}
function updateTotals() {
  const f = S.form; if (!f) return;
  const { c, diff } = formCalc(f);
  $("p-ch").textContent = chTxt(c.ch);
  if (f.mode === "holes") {
    const filled = f.scores.filter((s) => s > 0);
    $("p-gross").textContent = filled.length ? sum(filled) : "—";
    const parts = f.side === "18" ? [[0, 9], [9, 18]] : [[0, 9]];
    parts.forEach(([a, b]) => { const s = f.scores.slice(a, b); const el = $("sub-" + a); if (el) el.textContent = s.some((x) => x > 0) ? sum(s) : "—"; });
    if (c.maxes) c.maxes.forEach((m, i) => { const el = $("mx-" + i); if (el) el.textContent = m; });
    document.querySelectorAll("input.cell").forEach((inp) => { const i = +inp.dataset.i, s = f.scores[i]; inp.classList.toggle("over-max", !!(c.maxes && s > c.maxes[i])); });
    const capped = c.maxes ? sum(f.scores.map((s, i) => s > 0 ? Math.min(s, c.maxes[i]) : 0)) : null;
    $("p-ags").textContent = filled.length && capped != null ? capped : "—";
  } else {
    $("p-gross").textContent = f.total || "—"; $("p-ags").textContent = f.total || "—";
  }
  $("p-diff").textContent = diff != null ? num1(diff) : f.side !== "18" && S.hist.indexOn(f.date) == null ? "Combined later" : "—";
}
async function saveRound() {
  const f = S.form, msg = $("p-msg");
  const holes = f.side === "18" ? 18 : 9;
  const problems = [];
  if (!f.date || f.date > todayIso()) problems.push("a date that isn't in the future");
  if (!(f.rating > 20 && f.rating < 90)) problems.push("the course rating");
  if (!(f.slope >= 55 && f.slope <= 155)) problems.push("a slope between 55 and 155");
  if (!(f.par >= 27 && f.par <= 80)) problems.push("the par");
  if (f.mode === "holes" && !f.scores.every((s) => s >= 1 && s <= 20)) problems.push("a score for every hole");
  const split = f.mode === "total" && holes === 18;
  if (split) {
    // an 18-hole total must be posted as its front nine and back nine
    if (!(f.nines[0] >= 18 && f.nines[0] <= 81)) problems.push("the front 9 score");
    if (!(f.nines[1] >= 18 && f.nines[1] <= 81)) problems.push("the back 9 score");
  } else if (f.mode === "total" && !(f.total >= holes * 2 && f.total <= holes * 9)) problems.push("the adjusted gross score");
  if (problems.length) { msg.textContent = "Please enter " + problems.join(", ") + "."; return; }
  // the edit form may have been opened before the score locked
  const orig = f.id ? S.rounds.find((x) => x.id === f.id) : null;
  if (orig && isLocked(orig)) { msg.textContent = LOCKED_MSG; return; }
  const co = courseById(f.courseId);
  const round = {
    id: f.id || null, uid: recordUid(), date: f.date, courseId: f.courseId, courseName: co ? co.name : f.courseName || "", tee: f.tee, side: f.side,
    rating: f.rating, slope: f.slope, par: f.par, pars: f.pars || null, hcp: f.hcp || null, pcc: 0,
    scores: f.mode === "holes" ? f.scores.slice() : null,
    nines: split ? f.nines.slice() : null,
    gross: f.mode === "holes" ? sum(f.scores) : split ? f.nines[0] + f.nines[1] : f.total,
    ags: f.mode === "total" ? (split ? f.nines[0] + f.nines[1] : f.total) : null,
    createdAt: f.createdAt || Date.now(), updatedAt: Date.now(),
  };
  $("p-save").disabled = true; msg.textContent = "Saving…";
  try {
    const id = await store.saveRound(recordUid(), round);
    await loadRecord();
    S.form = newForm(); S.openRound = id;
    const c = S.hist.calc[id];
    S.tab = "rounds"; renderAll(); window.scrollTo(0, 0);
    flash(c && c.hiAfter != null ? `Saved. Handicap Index after this round: ${idx(c.hiAfter)}` : "Saved.");
  } catch (e) { msg.textContent = f.id && e.code === "permission-denied" ? LOCKED_MSG : "Couldn't save: " + (e.message || e.code); $("p-save").disabled = false; }
}
function flash(text) { const t = $("toast"); t.textContent = text; t.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { t.hidden = true; }, 4000); }

// ---------- courses ----------
// Bring the live Heritage course up to the ratings in courses.js: update tees with the same name, add missing ones,
// keep any tees the admin added that aren't in the list (after the listed ones).
const TEE_KEYS = ["yards", "rating", "slope", "fRating", "fSlope", "bRating", "bSlope", "hcp"];
function mergeHeritage(live) {
  const key = (n) => String(n || "").trim().toLowerCase();
  const have = new Map((live.tees || []).map((t) => [key(t.name), t]));
  const added = [], changed = [];
  const tees = HERITAGE.tees.map((seed) => {
    const old = have.get(key(seed.name));
    have.delete(key(seed.name));
    if (!old) { added.push(seed.name); return { ...seed }; }
    const next = { ...old, ...seed, name: old.name };
    if (!seed.hcp) delete next.hcp;
    if (TEE_KEYS.some((k) => JSON.stringify(old[k] ?? null) !== JSON.stringify(next[k] ?? null))) changed.push(old.name);
    return next;
  });
  const orderChanged = (live.tees || []).slice(0, tees.length).some((t, i) => key(t.name) !== key(tees[i].name));
  const course = { ...live, tees: [...tees, ...have.values()] };
  if (orderChanged && !added.length && !changed.length) changed.push("tee order");
  return { course, added, changed };
}

function renderCourses(el) {
  if (S.courseEdit) return renderCourseForm(el);
  const open = S.courseOpen && courseById(S.courseOpen);
  if (open) {
    const hi = S.hist.current ? S.hist.current.value : null;
    const par = open.pars ? sum(open.pars) : null;
    const tt = teeTabs(open), shown = tt.tees;
    const rows = shown.map((t) => `<tr><td>${esc(teeName(t, tt.women))}</td><td class="num">${t.yards || ""}</td><td class="num">${num1(t.rating)} / ${t.slope ?? "—"}</td><td class="num">${t.fRating != null ? `${num1(t.fRating)} / ${t.fSlope}` : "—"}</td><td class="num">${t.bRating != null ? `${num1(t.bRating)} / ${t.bSlope}` : "—"}</td><td class="num">${chTxt(W.courseHandicap(hi, t.slope, t.rating, par, 18))}</td></tr>`).join("");
    el.innerHTML = `<div class="wrap pane"><div class="head"><button class="ghost" id="c-back">← All courses</button>${isAdmin() ? `<span>${open.id === HOME_COURSE_ID ? `<button class="ghost" id="c-ratings">Load latest ratings</button> ` : ""}<button class="ghost" id="c-edit">Edit course</button> <button class="ghost danger" id="c-del">Delete</button></span>` : ""}</div>
      <div class="panel"><h2>${esc(open.name)}</h2><p class="note">${par ? `Par ${par}` : "No hole pars on file: scores can be entered as a total only."}</p>
      ${tt.html}<div class="table-scroll"><table class="hc-table"><thead><tr><th>Tees</th><th class="num">Yards</th><th class="num">18: rating / slope</th><th class="num">Front 9</th><th class="num">Back 9</th><th class="num">Your course hcp</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${open.pars ? `<h3 style="margin-top:16px">Holes</h3><div class="table-scroll"><table class="par-view"><tr><th>Hole</th>${open.pars.map((_, i) => `<td>${i + 1}</td>`).join("")}</tr><tr><th>Par</th>${open.pars.map((p) => `<td>${p}</td>`).join("")}</tr>${open.hcp && shown.some((t) => !t.hcp) ? `<tr><th>Stroke index${shown.some((t) => t.hcp) ? " (other tees)" : ""}</th>${open.hcp.map((p) => `<td>${p}</td>`).join("")}</tr>` : ""}${shown.filter((t) => t.hcp).map((t) => `<tr><th>Stroke index (${esc(teeName(t, tt.women))})</th>${t.hcp.map((p) => `<td>${p}</td>`).join("")}</tr>`).join("")}</table></div>` : ""}
      </div></div>`;
    wireTeeTabs(el, () => renderCourses(el));
    $("c-back").onclick = () => { S.courseOpen = null; renderCourses(el); };
    if ($("c-edit")) $("c-edit").onclick = () => { S.courseEdit = JSON.parse(JSON.stringify(open)); renderCourses(el); };
    if ($("c-ratings")) $("c-ratings").onclick = async () => {
      const { course, added, changed } = mergeHeritage(open);
      if (!added.length && !changed.length) { flash("Heritage already has the latest ratings."); return; }
      const lines = [added.length ? `Add ${added.length} tees: ${added.join(", ")}.` : "", changed.length ? `Update ${changed.length} tees: ${changed.join(", ")}.` : ""].filter(Boolean).join("\n");
      if (!confirm(`${lines}\n\nTees not in the latest list are kept. Rounds already posted keep the ratings they were posted with.`)) return;
      try { await store.saveCourse(course); await reloadCourses(); renderCourses(el); flash(`Ratings loaded: ${added.length} tees added, ${changed.length} updated.`); }
      catch (e) { alert("Couldn't save: " + (e.message || e.code)); }
    };
    if ($("c-del")) $("c-del").onclick = async () => {
      if (!confirm(`Delete ${open.name}? Rounds already posted there keep their ratings and stay in everyone's records.`)) return;
      try { await store.deleteCourse(open.id); await reloadCourses(); S.courseOpen = null; renderCourses(el); } catch (e) { alert("Couldn't delete: " + (e.message || e.code)); }
    };
    return;
  }
  const contact = S.site.contactEmail;
  el.innerHTML = `<div class="wrap pane"><div class="head"><h2>Courses</h2>${isAdmin() ? `<button class="ghost" id="c-new">Add course</button>` : ""}</div>
    <div class="panel table-scroll"><table class="hc-table"><thead><tr><th>Course</th><th class="num">Tees</th><th class="num">Par</th></tr></thead><tbody>
    ${sortedCourses().map((c) => `<tr class="rrow" data-id="${esc(c.id)}" tabindex="0"><td>${esc(c.name)}</td><td class="num">${(c.tees || []).length}</td><td class="num">${c.pars ? sum(c.pars) : "—"}</td></tr>`).join("")}
    </tbody></table>${S.courses.length ? "" : `<p class="empty">No courses yet.</p>`}</div>
    <div class="panel request"><h3>Want a course added?</h3>
      <p>If you would like to add a course to the app, send its pars, stroke indexes and each tee's yardage, rating and slope (or send a scanned scorecard with that information) to
      ${contact ? `<a href="mailto:${esc(contact)}?subject=${encodeURIComponent("Course for the Heritage Golf Index Tracker")}"><b>${esc(contact)}</b></a>.` : "the site's organizer."}</p>
      ${isAdmin() ? `<form id="c-contact" class="filters" style="margin-top:10px"><label style="flex:1 1 16rem">Contact email shown here (only signed-in players see it)<input id="c-contact-email" type="email" value="${esc(contact || "")}" placeholder="you@example.com"></label><button class="ghost" type="submit">Save</button><span class="msg" id="c-contact-msg" role="status"></span></form>` : ""}
    </div></div>`;
  if ($("c-contact")) $("c-contact").onsubmit = async (e) => {
    e.preventDefault();
    const v = $("c-contact-email").value.trim().toLowerCase();
    if (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { $("c-contact-msg").textContent = "That doesn't look like an email address."; return; }
    try { await store.saveCourse({ id: SITE_DOC, contactEmail: v || null }); await reloadCourses(); renderCourses(el); flash("Contact email saved."); }
    catch (err) { $("c-contact-msg").textContent = "Couldn't save: " + (err.message || err.code); }
  };
  el.querySelectorAll("tr.rrow").forEach((tr) => { const open2 = () => { S.courseOpen = tr.dataset.id; renderCourses(el); }; tr.onclick = open2; tr.onkeydown = (e) => { if (e.key === "Enter") open2(); }; });
  if ($("c-new")) $("c-new").onclick = () => { S.courseEdit = { id: null, name: "", pars: null, hcp: null, tees: [{ name: "White" }] }; renderCourses(el); };
}
function renderCourseForm(el) {
  const c = S.courseEdit;
  const v = (x) => x == null ? "" : x;
  const teeRow = (t, i) => `<tr data-i="${i}"><td><input data-k="name" value="${esc(t.name)}" style="width:9rem"></td>${["yards", "rating", "slope", "fRating", "fSlope", "bRating", "bSlope"].map((k) => `<td><input data-k="${k}" type="number" step="${/Rating|rating/.test(k) ? "0.1" : "1"}" inputmode="decimal" value="${v(t[k])}" class="${k === "yards" ? "yd" : "rs"}"></td>`).join("")}<td><button type="button" class="link" data-rm="${i}">Remove</button></td></tr>`;
  el.innerHTML = `<div class="wrap pane"><form class="panel stack" id="cf" autocomplete="off">
    <h2>${c.id ? "Edit course" : "Add course"}</h2>
    <label>Course name<input id="cf-name" value="${esc(c.name)}" required maxlength="60"></label>
    <div><h3>Holes</h3><p class="note">Pars and stroke indexes (the "handicap" row on the card). Leave them all blank to allow total scores only.</p>
    <div class="table-scroll"><table class="par-table"><tr><th></th>${Array.from({ length: 18 }, (_, i) => `<th>${i + 1}</th>`).join("")}</tr>
      <tr><th scope="row">Par</th>${Array.from({ length: 18 }, (_, i) => `<td><input data-par="${i}" inputmode="numeric" maxlength="1" value="${c.pars ? c.pars[i] : ""}"></td>`).join("")}</tr>
      <tr><th scope="row">Stroke index</th>${Array.from({ length: 18 }, (_, i) => `<td><input data-hcp="${i}" inputmode="numeric" maxlength="2" value="${c.hcp ? c.hcp[i] : ""}"></td>`).join("")}</tr>
      ${(c.tees || []).map((t, ti) => t.hcp ? `<tr><th scope="row">SI: ${esc(t.name || "?")} <button type="button" class="link" data-rmsi="${ti}">Remove</button></th>${Array.from({ length: 18 }, (_, i) => `<td><input data-thcp="${ti}-${i}" inputmode="numeric" maxlength="2" value="${v(t.hcp[i])}"></td>`).join("")}</tr>` : "").join("")}
    </table></div>
    ${(c.tees || []).some((t) => !t.hcp && t.name) ? `<div class="filters" style="margin-top:8px"><label>Tees with their own stroke indexes<select id="cf-si-tee">${(c.tees || []).map((t, ti) => !t.hcp && t.name ? `<option value="${ti}">${esc(t.name)}</option>` : "").join("")}</select></label><button type="button" class="ghost small" id="cf-si-add">Add stroke index row</button></div>` : ""}
    </div>
    <div><h3>Tees</h3><p class="note">Leave 9-hole boxes blank if the card doesn't list them.</p>
    <div class="table-scroll"><table class="tee-table tee-edit"><thead><tr><th rowspan="2">Tees</th><th rowspan="2">Yards</th><th colspan="2">18 holes</th><th colspan="2">Front 9</th><th colspan="2">Back 9</th><th rowspan="2"></th></tr><tr><th>Rating</th><th>Slope</th><th>Rating</th><th>Slope</th><th>Rating</th><th>Slope</th></tr></thead>
    <tbody id="cf-tees">${(c.tees || []).map(teeRow).join("")}</tbody></table></div>
    <button type="button" class="ghost" id="cf-add" style="margin-top:8px">Add tees</button></div>
    <div class="btns"><button type="submit">Save course</button><button type="button" class="ghost" id="cf-cancel">Cancel</button><span class="msg" id="cf-msg" role="status"></span></div>
  </form></div>`;
  const read = () => {
    c.name = $("cf-name").value.trim();
    const pars = [...el.querySelectorAll("[data-par]")].map((i) => numOrNull(i.value));
    const hcp = [...el.querySelectorAll("[data-hcp]")].map((i) => numOrNull(i.value));
    c.pars = pars.every((p) => p == null) ? null : pars;
    c.hcp = hcp.every((p) => p == null) ? null : hcp;
    c.tees = [...el.querySelectorAll("#cf-tees tr")].map((tr, ti) => {
      const t = {};
      tr.querySelectorAll("input").forEach((i) => { t[i.dataset.k] = i.dataset.k === "name" ? i.value.trim() : numOrNull(i.value); });
      // this tee's own stroke indexes, if it has a row for them (kept even while blank, until removed)
      const own = [...el.querySelectorAll(`[data-thcp^="${ti}-"]`)].map((i) => numOrNull(i.value));
      if (own.length) t.hcp = own;
      return t;
    });
  };
  $("cf-add").onclick = () => { read(); c.tees.push({ name: "" }); renderCourseForm(el); };
  if ($("cf-si-add")) $("cf-si-add").onclick = () => { read(); const t = c.tees[+$("cf-si-tee").value]; if (t) t.hcp = new Array(18).fill(null); renderCourseForm(el); };
  el.querySelectorAll("[data-rmsi]").forEach((b) => b.onclick = () => { read(); delete c.tees[+b.dataset.rmsi].hcp; renderCourseForm(el); });
  el.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { read(); c.tees.splice(+b.dataset.rm, 1); renderCourseForm(el); });
  $("cf-cancel").onclick = () => { S.courseEdit = null; renderCourses(el); };
  $("cf").onsubmit = async (e) => {
    e.preventDefault(); read();
    const p = [];
    if (!c.name) p.push("Give the course a name.");
    if (c.pars && !c.pars.every((x) => x >= 3 && x <= 6)) p.push("Pars must be 3 to 6 on every hole (or all blank).");
    if (c.hcp && [...c.hcp].sort((a, b) => a - b).join() !== Array.from({ length: 18 }, (_, i) => i + 1).join()) p.push("Stroke indexes must use each number 1 to 18 once (or all blank).");
    if (!c.tees.length) p.push("Add at least one set of tees.");
    const oneTo18 = Array.from({ length: 18 }, (_, i) => i + 1).join();
    c.tees.forEach((t) => {
      if (!t.hcp) return;
      if (t.hcp.every((x) => x == null)) { delete t.hcp; return; } // an empty row means "same as the course"
      if ([...t.hcp].sort((a, b) => a - b).join() !== oneTo18) p.push(`Stroke indexes for "${t.name || "?"}" must use each number 1 to 18 once.`);
    });
    c.tees.forEach((t) => { if (!t.name || !(t.rating > 50 && t.rating < 85) || !(t.slope >= 55 && t.slope <= 155)) p.push(`Tees "${t.name || "?"}" need a name, an 18-hole rating and a slope (55-155).`); });
    if (p.length) { $("cf-msg").textContent = p.join(" "); return; }
    try {
      let newId = c.id;
      if (!newId) {
        const base = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
        newId = base; for (let k = 2; courseById(newId); k++) newId = `${base}-${k}`;
      }
      const id = await store.saveCourse({ ...c, id: newId });
      await reloadCourses(); S.courseEdit = null; S.courseOpen = id; renderCourses(el);
    } catch (err) { $("cf-msg").textContent = "Couldn't save: " + (err.message || err.code); }
  };
}

// ---------- admin: players, approvals, invites ----------
const siteUrl = () => location.origin + location.pathname;
function inviteMessage(email) {
  const subject = "You're invited to the Heritage Golf Index Tracker";
  const body = [
    "Hi,",
    "",
    "You have been invited to join the Heritage Golf Index Tracker, where we keep our handicap indexes under the USGA rules.",
    "",
    `1. Open the site: ${siteUrl()}`,
    `2. Tap "New here? Create your PIN", type ${email} and choose a PIN of 6 or more digits. Please use this email address: it's the one on the invitation. (If it's a Gmail or Google account, you can tap "Continue with Google" instead and skip step 3.)`,
    "3. We'll email you a link to confirm your address, one time only. It comes from \"Heritage Golf Index Tracker\" with the subject \"Verify your email\". It can take a few minutes, so check your spam or junk folder too. Tap the link, then go back to the site and tap \"I've confirmed it\".",
    "4. On an iPhone, open the site in Safari, then tap Share > Add to Home Screen to keep it handy.",
    "5. From then on, sign in on any phone or computer with your email and PIN. No more emails.",
    "",
    "After each round, use \"Post a score\". You'll have a handicap index once you've posted 3 scores.",
    "",
    S.me && S.me.name ? S.me.name : "",
  ].join("\n");
  return { subject, body };
}
function inviteMailto(email) {
  const { subject, body } = inviteMessage(email);
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
// ---------- import scores from GHIN (admin) ----------
// One line per round: date, course, tees, holes (18, F9 or B9), adjusted score, rating/slope, GHIN differential.
// For a 9-hole score, the differential is the 18-hole one GHIN shows.
function parseImportDate(s) {
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${pad(+m[1])}-${pad(+m[2])}`;
  return null;
}
function parseImport(text, existing) {
  const have = new Set(existing.map((r) => `${r.date}|${(r.courseName || "").toLowerCase()}|${r.ags ?? r.gross}`));
  const seen = new Set();
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).map((line) => {
    const f = line.split(/\t|,/).map((x) => x.trim());
    const row = { line, problems: [] };
    if (f.length !== 7) { row.problems.push("needs 7 items separated by commas"); return row; }
    const [d, course, tee, holes, score, rs, diff] = f;
    row.date = parseImportDate(d); if (!row.date || isNaN(new Date(row.date + "T12:00:00"))) row.problems.push("date");
    else if (row.date > todayIso()) row.problems.push("date is in the future");
    const h = holes.toUpperCase().replace(/\s/g, "");
    row.side = h === "18" ? "18" : ["9", "F", "F9", "FRONT", "FRONT9"].includes(h) ? "F" : ["B", "B9", "BACK", "BACK9"].includes(h) ? "B" : null;
    if (!row.side) row.problems.push("holes (18, F9 or B9)");
    const nine = row.side && row.side !== "18";
    // match the course to one in the app, so it shows under that course; otherwise keep the name as written
    const co = S.courses.find((c) => c.name.toLowerCase() === course.toLowerCase()) || S.courses.find((c) => course.length >= 4 && c.name.toLowerCase().startsWith(course.toLowerCase()));
    row.courseId = co ? co.id : null; row.courseName = co ? co.name : course;
    if (!row.courseName) row.problems.push("course");
    row.tee = tee || "—";
    row.ags = Number(score);
    if (!Number.isInteger(row.ags) || row.ags < (nine ? 25 : 50) || row.ags > (nine ? 80 : 160)) row.problems.push("score");
    const m = rs.match(/^(\d{2}(?:\.\d)?)\s*\/\s*(\d{2,3})$/);
    row.rating = m ? +m[1] : null; row.slope = m ? +m[2] : null;
    if (!m || row.rating < (nine ? 25 : 55) || row.rating > (nine ? 42 : 80) || row.slope < 55 || row.slope > 155) row.problems.push("rating/slope (like 69.4/126)");
    row.ghinDiff = diff === "" ? NaN : Number(diff);
    if (!isFinite(row.ghinDiff) || row.ghinDiff < -10 || row.ghinDiff > 60) row.problems.push("differential");
    row.par = co && co.pars ? sum(W.holeRange(row.side || "18").map((i) => co.pars[i])) : nine ? 36 : 72;
    const key = `${row.date}|${row.courseName.toLowerCase()}|${row.ags}`;
    row.dupe = have.has(key) || seen.has(key); seen.add(key);
    return row;
  });
}
// Low H.I. with no date given: the day before the newest imported score, so it caps that score's revision and lasts a year
function lowDefaultDate(rows) {
  const newest = rows.map((r) => r.date).sort().pop() || todayIso();
  const d = new Date(newest + "T12:00:00"); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function importRound(row, uid, n) {
  return { id: null, uid, src: "ghin", date: row.date, courseId: row.courseId, courseName: row.courseName, tee: row.tee, side: row.side,
    rating: row.rating, slope: row.slope, par: row.par, pars: null, hcp: null, pcc: 0, scores: null, nines: null,
    gross: row.ags, ags: row.ags, ghinDiff: row.ghinDiff, createdAt: Date.now() + n, updatedAt: Date.now() };
}
// Scores staged on an invite wait there until the person first signs in; their app then copies them into their record.
const stagedOf = (inv) => Object.entries((inv && inv.rounds) || {}).map(([id, r]) => ({ id, ...r }));
// a small "Tees: Men's / Women's / All tees" picker for the admin's players and invites lists
function ratingsSelect(attr, id, cur) {
  const v = ratingsOf({ ratings: cur });
  return `<label class="sub ratings-pick">Tees <select ${attr}="${esc(id)}" aria-label="Tees for ${esc(id)}">${["all", "men", "women"].map((k) => `<option value="${k}" ${k === v ? "selected" : ""}>${RATINGS_LABEL[k]}</option>`).join("")}</select></label>`;
}
async function copyStaged() {
  let inv = null;
  try { inv = await store.getInvite(S.user.email); } catch (e) { return; }
  if (!inv) return;
  // men's or women's tees, if the admin chose for them on the invitation
  if (inv.ratings && !S.me.ratings) { await store.updateMember(S.user.uid, { ratings: inv.ratings }); S.me.ratings = inv.ratings; }
  if (inv.tee && !S.me.tee) { await store.updateMember(S.user.uid, { tee: inv.tee }); S.me.tee = inv.tee; }
  if (!inv.rounds) return;
  const have = new Set((await store.listRounds(S.user.uid)).map((r) => r.id));
  for (const r of stagedOf(inv)) if (!have.has(r.id)) await store.saveRound(S.user.uid, { ...r, uid: S.user.uid });
  if (inv.ghinLow && !S.me.ghinLow) { await store.updateMember(S.user.uid, { ghinLow: inv.ghinLow }); S.me.ghinLow = inv.ghinLow; }
}
async function renderImport(el) {
  const m = S.importFor;
  if (!m || !isAdmin()) { go("admin"); return; }
  el.innerHTML = `<div class="wrap pane"><p class="empty">Loading ${esc(m.name)}'s rounds…</p></div>`;
  // m.invite: someone invited who hasn't signed in yet; the scores wait on their invite
  const inv = m.invite ? await store.getInvite(m.invite) : null;
  const existing = m.invite ? stagedOf(inv) : await store.listRounds(m.id);
  if (S.tab !== "import") return;
  const rows = S.importRows, good = rows ? rows.filter((r) => !r.problems.length && !r.dupe) : [];
  const low = m.ghinLow || {};
  let est = "";
  if (rows && good.length) {
    const ghinLow = low.value != null ? { value: low.value, date: S.importLowDate || low.date || lowDefaultDate(good) } : null;
    const h = W.buildHistory(existing.concat(good.map((r, i) => ({ ...importRound(r, m.id, i), id: "new" + i }))), todayIso(), { ghinLow });
    est = `<p class="note"><b>Handicap Index after the import: ${h.current ? idx(h.current.value) : "none yet (needs 3 scores)"}.</b> Compare it with the player's index on GHIN. A small difference is normal; a big one usually means a line was read wrong.</p>`;
  }
  el.innerHTML = `<div class="wrap pane"><div class="head"><h2>Import scores for ${esc(m.name)}</h2><button class="ghost" id="imp-back">← Back to Admin</button></div>
    <div class="panel stack">
      <p class="note">For a player coming from GHIN. Paste one round per line: <b>date, course, tees, holes (18, F9 or B9), adjusted score, rating/slope, differential</b>.
        Use the differential GHIN shows; for a 9-hole score that's the 18-hole differential. Example:<br><code>2026-10-04, Heritage Golf Club, White, 18, 87, 69.4/126, 15.3</code></p>
      ${m.invite ? `<p class="note"><b>${esc(m.invite)} hasn't signed in yet.</b> These scores wait with the invitation and show up in their record the first time they sign in with that email address. ${existing.length} already waiting.</p>`
        : `<p class="note">${existing.length} round${existing.length === 1 ? "" : "s"} already in ${esc(m.name)}'s record.</p>`}
      <p class="note">A line that matches one already there (same date, course and score) is skipped.</p>
      <label>Scores<textarea id="imp-text" rows="10" spellcheck="false" style="font-family:var(--mono);width:100%">${esc(S.importText || "")}</textarea></label>
      <div class="filters">
        <label>GHIN Low H.I. (optional)<input id="imp-low" inputmode="decimal" value="${low.value ?? ""}" style="width:7rem"></label>
        <label>Date of that low<input id="imp-lowdate" type="date" value="${esc(S.importLowDate || low.date || "")}"></label>
      </div>
      <p class="note">The Low H.I. is the lowest index in the last 12 months, shown on GHIN's handicap page. With it, the soft and hard caps work from the start; it stops counting 12 months after its date. If you don't know the date, leave it blank and the day before the newest imported score is used.</p>
      <div class="btns"><button type="button" id="imp-check">Check</button><span class="msg" id="imp-msg" role="status"></span></div>
    </div>
    ${rows ? `<div class="panel table-scroll"><h3>Preview</h3>${est}
      <table class="hc-table"><thead><tr><th>Date</th><th>Course</th><th>Tees</th><th>Holes</th><th class="num">Score</th><th class="num">Rating / slope</th><th class="num">Diff.</th><th></th></tr></thead><tbody>
      ${rows.map((r) => r.problems.length ? `<tr class="dim"><td colspan="7"><code>${esc(r.line)}</code></td><td class="over">Check: ${esc(r.problems.join(", "))}</td></tr>`
        : `<tr class="${r.dupe ? "dim" : ""}"><td class="nowrap">${fmtDate(r.date)}</td><td>${esc(r.courseName)}${r.courseId ? "" : ` <span class="chip">not in Courses</span>`}</td><td>${esc(r.tee)}</td><td>${SIDE[r.side]}</td><td class="num">${r.ags}</td><td class="num">${num1(r.rating)} / ${r.slope}</td><td class="num">${num1(r.ghinDiff)}</td><td>${r.dupe ? "Already there: skipped" : "Ready"}</td></tr>`).join("")}
      </tbody></table>
      <div class="btns" style="margin-top:12px"><button type="button" id="imp-go" ${good.length ? "" : "disabled"}>Import ${good.length} round${good.length === 1 ? "" : "s"}</button>
        ${rows.some((r) => r.problems.length) ? `<span class="note">Lines marked "Check" won't be imported. Fix them above and click Check again, or import the rest.</span>` : ""}</div>
    </div>` : ""}</div>`;
  const keep = () => { S.importText = $("imp-text").value; S.importLowDate = $("imp-lowdate").value || null; };
  $("imp-back").onclick = () => { S.importRows = null; go("admin"); };
  $("imp-check").onclick = () => {
    keep();
    const low = numOrNull($("imp-low").value);
    if ($("imp-low").value.trim() && (low == null || low < -10 || low > 54)) { $("imp-msg").textContent = "The Low H.I. should be a number like 12.4."; return; }
    S.importRows = parseImport(S.importText, existing);
    if (!S.importRows.length) { $("imp-msg").textContent = "Paste at least one round first."; return; }
    S.importFor = { ...m, ghinLow: low != null ? { value: low, date: S.importLowDate } : null };
    renderImport(el);
  };
  const goBtn = $("imp-go");
  if (goBtn) goBtn.onclick = async () => {
    keep(); goBtn.disabled = true;
    const lowV = numOrNull($("imp-low").value);
    try {
      const ghinLow = lowV != null ? { value: lowV, date: S.importLowDate || (m.ghinLow && m.ghinLow.date) || lowDefaultDate(good) } : null;
      if (m.invite) {
        // staged rounds carry everything but the player's id, which their app adds when it copies them in
        const add = {};
        good.forEach((row, i) => { const { id, uid, ...r } = importRound(row, null, i); add[Date.now().toString(36) + i + Math.random().toString(36).slice(2, 6)] = r; });
        goBtn.textContent = "Saving…";
        await store.stageInvite(m.invite, { rounds: { ...((inv && inv.rounds) || {}), ...add }, ...(ghinLow ? { ghinLow } : {}) });
        S.importRows = null; S.importText = ""; S.importLowDate = null;
        go("admin");
        flash(`${good.length} score${good.length === 1 ? " is" : "s are"} waiting for ${m.invite}. They'll appear the first time they sign in.`);
        return;
      }
      for (let i = 0; i < good.length; i++) { goBtn.textContent = `Importing ${i + 1} of ${good.length}…`; await store.saveRound(m.id, importRound(good[i], m.id, i)); }
      if (ghinLow) await store.updateMember(m.id, { ghinLow });
      if (m.id === S.user.uid) S.me = await store.getMember(m.id);
      S.members = await store.listMembers();
      S.importRows = null; S.importText = ""; S.importLowDate = null;
      // show the player's record so the result can be checked against GHIN
      S.viewUid = m.id === S.user.uid ? null : m.id; S.viewName = m.name; S.openRound = null; S.form = null;
      await loadRecord(); S.tab = "rounds"; renderAll(); window.scrollTo(0, 0);
      flash(`Imported ${good.length} round${good.length === 1 ? "" : "s"} for ${m.name}. Handicap Index: ${S.hist.current ? idx(S.hist.current.value) : "none yet"}.`);
    } catch (e) { goBtn.disabled = false; goBtn.textContent = "Try again"; $("imp-msg").textContent = "Couldn't finish the import: " + (e.message || e.code) + ". Rounds already saved stay; importing again skips them."; }
  };
}

async function renderAdmin(el) {
  if (!isAdmin()) return;
  el.innerHTML = `<div class="wrap pane"><p class="empty">Loading players…</p></div>`;
  try {
    [S.members, S.invites] = await Promise.all([store.listMembers(), store.listInvites()]);
    const approved = S.members.filter((m) => m.status === "approved");
    const pubs = Object.fromEntries((await store.listPublic().catch(() => [])).map((p) => [p.id, p]));
    const stats = await Promise.all(approved.map(async (m) => {
      try {
        const rs = await store.listRounds(m.id); const h = histOf(rs, m);
        // keep each player's shared summary current, including players who haven't signed in since summaries began
        const sum = summaryFrom(m.name, rs, h);
        if (!samePublic(pubs[m.id], sum)) await store.setPublic(m.id, { ...sum, updatedAt: Date.now() }).catch(() => {});
        return [m.id, { n: rs.length, hi: sum.hi, last: sum.last }];
      } catch (e) { return [m.id, null]; }
    }));
    // players without access drop off the Friends list
    await Promise.all(S.members.filter((m) => m.status !== "approved" && pubs[m.id]).map((m) => store.deletePublic(m.id).catch(() => {})));
    S.memberStats = Object.fromEntries(stats);
  } catch (e) { el.innerHTML = `<div class="wrap pane"><p class="empty">Couldn't load players: ${esc(e.message || e.code)}</p></div>`; return; }
  if (S.tab !== "admin") return;
  const pending = S.members.filter((m) => m.status === "pending");
  const others = S.members.filter((m) => m.status !== "pending").sort((a, b) => (a.status === "approved" ? 0 : 1) - (b.status === "approved" ? 0 : 1) || a.name.localeCompare(b.name));
  const joined = new Set(S.members.map((m) => (m.email || "").toLowerCase()));
  el.innerHTML = `<div class="wrap pane">
    ${pending.length ? `<div class="panel attention"><h2>Waiting for approval</h2><div class="table-scroll"><table class="hc-table"><tbody>${pending.map((m) => `<tr><td><b>${esc(m.name)}</b><div class="sub">${esc(m.email)}</div></td><td class="num"><button class="small" data-approve="${esc(m.id)}">Approve</button> <button class="ghost small" data-decline="${esc(m.id)}">Decline</button></td></tr>`).join("")}</tbody></table></div></div>` : ""}
    <div class="panel"><div class="head"><h2>Players</h2><p class="note">${S.members.filter((m) => m.status === "approved").length} with access</p></div>
      <div class="table-scroll"><table class="hc-table"><thead><tr><th>Player</th><th class="num">Index</th><th class="num">Rounds</th><th>Last played</th><th></th></tr></thead><tbody>
      ${others.map((m) => { const st = S.memberStats[m.id]; const me = m.id === S.user.uid; return `<tr class="${m.status !== "approved" ? "dim" : ""}"><td><b>${esc(m.name)}</b>${m.role === "admin" ? ` <span class="chip">Admin</span>` : ""}${m.status !== "approved" ? ` <span class="chip">No access</span>` : ""}<div class="sub">${esc(m.email)}</div>${m.status === "approved" ? `<div class="pick-row">${ratingsSelect("data-ratings", m.id, m.ratings)}${prefTeeSelect("data-preftee", m.id, m.tee || "", m.ratings)}</div>` : ""}</td><td class="num">${st ? idx(st.hi) : ""}</td><td class="num">${st ? st.n : ""}</td><td>${st && st.last ? fmtDate(st.last) : ""}</td>
        <td class="num nowrap">${m.status === "approved" ? `<button class="ghost small" data-view="${esc(m.id)}">View</button> <button class="ghost small" data-import="${esc(m.id)}">Import scores</button>` : ""}${me ? "" : m.status === "approved" ? ` <button class="link" data-block="${esc(m.id)}">Remove access</button>` : ` <button class="link" data-approve="${esc(m.id)}">Restore access</button> <button class="link" data-delete="${esc(m.id)}">Delete</button>`}${!me && m.status === "approved" ? ` <button class="link" data-role="${esc(m.id)}">${m.role === "admin" ? "Remove admin" : "Make admin"}</button>` : ""}</td></tr>`; }).join("")}
      </tbody></table></div></div>
    <div class="panel"><div class="head"><h2>Invite players</h2><p class="note">An invited email gets straight in. Anyone else who signs in has to wait for your approval.</p></div>
      <form id="inv-form" class="filters"><label style="flex:1 1 16rem">Email<input id="inv-email" type="email" required placeholder="friend@example.com"></label><button type="submit">Add invite</button></form>
      <p class="msg" id="inv-msg" role="status"></p>
      ${S.invites.length ? `<div class="table-scroll"><table class="hc-table"><tbody>${S.invites.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((i) => `<tr class="${S.justInvited === i.email ? "counts" : ""}"><td>${esc(i.email)}</td><td>${joined.has(i.email) ? `<span class="chip counts-chip">Joined</span>` : `<span class="sub">Not signed in yet</span>${i.rounds && Object.keys(i.rounds).length ? ` <span class="chip">${Object.keys(i.rounds).length} scores waiting</span>` : ""}<div class="pick-row">${ratingsSelect("data-invratings", i.email, i.ratings)}${prefTeeSelect("data-invtee", i.email, i.tee || "", i.ratings)}</div>`}</td><td class="num nowrap">${joined.has(i.email) ? "" : `<a class="btnlink" href="${esc(inviteMailto(i.email))}">Email invitation</a> <button class="ghost small" data-copyinv="${esc(i.email)}">Copy invitation</button> <button class="ghost small" data-impinv="${esc(i.email)}">Import scores</button> `}<button class="link" data-uninvite="${esc(i.email)}">Remove</button></td></tr>`).join("")}</tbody></table></div>
      <p class="note" style="margin-top:8px"><b>Email invitation</b> opens a ready-to-send message in your email program. If nothing opens (or you use Gmail in a browser), use <b>Copy invitation</b> and paste it into an email or a text.</p>` : ""}
      <p class="note" style="margin-top:10px">Then send them the site's address: <b>${esc(location.origin + location.pathname)}</b></p>
    </div></div>`;
  const act = async (fn) => { try { await fn(); renderAdmin(el); } catch (e) { alert("Couldn't do that: " + (e.message || e.code)); } };
  el.querySelectorAll("[data-approve]").forEach((b) => b.onclick = () => act(() => store.updateMember(b.dataset.approve, { status: "approved" })));
  el.querySelectorAll("select[data-ratings]").forEach((s) => s.onchange = () => act(async () => {
    await store.updateMember(s.dataset.ratings, { ratings: s.value });
    if (s.dataset.ratings === S.user.uid) { S.me.ratings = s.value; if (S.form && !S.form.id) S.form = null; }
  }));
  el.querySelectorAll("select[data-invratings]").forEach((s) => s.onchange = () => act(() => store.stageInvite(s.dataset.invratings, { ratings: s.value })));
  el.querySelectorAll("select[data-preftee]").forEach((s) => s.onchange = () => act(async () => {
    await store.updateMember(s.dataset.preftee, { tee: s.value });
    if (s.dataset.preftee === S.user.uid) { S.me.tee = s.value; if (S.form && !S.form.id) S.form = null; }
  }));
  el.querySelectorAll("select[data-invtee]").forEach((s) => s.onchange = () => act(() => store.stageInvite(s.dataset.invtee, { tee: s.value })));
  // a player without access can be deleted for good, with their rounds (and their invitation, so they can't walk back in)
  el.querySelectorAll("[data-delete]").forEach((b) => b.onclick = async () => {
    const m = S.members.find((x) => x.id === b.dataset.delete);
    let rs = [];
    try { rs = await store.listRounds(m.id); } catch (e) {}
    const inv = S.invites.find((i) => i.email === (m.email || "").toLowerCase());
    if (!confirm(`Delete ${m.name} (${m.email}) for good?\n\n${rs.length ? `Their ${rs.length} round${rs.length === 1 ? "" : "s"} will be deleted too. ` : ""}${inv ? "Their invitation will be removed. " : ""}This can't be undone.\n\nIf they sign in again, they'll have to ask for approval.`)) return;
    act(async () => {
      for (const r of rs) await store.deleteRound(m.id, r.id);
      await store.deletePublic(m.id).catch(() => {});
      if (inv) await store.removeInvite(inv.email);
      await store.deleteMember(m.id);
    });
  });
  el.querySelectorAll("[data-decline]").forEach((b) => b.onclick = () => { if (confirm("Decline this request? They won't be able to use the site.")) act(() => store.updateMember(b.dataset.decline, { status: "disabled" })); });
  el.querySelectorAll("[data-block]").forEach((b) => b.onclick = () => { const m = S.members.find((x) => x.id === b.dataset.block); if (confirm(`Remove ${m.name}'s access? Their rounds are kept, and you can restore access later.`)) act(async () => { await store.updateMember(m.id, { status: "disabled" }); await store.deletePublic(m.id).catch(() => {}); }); });
  el.querySelectorAll("[data-role]").forEach((b) => b.onclick = () => { const m = S.members.find((x) => x.id === b.dataset.role); const mk = m.role !== "admin"; if (confirm(mk ? `Make ${m.name} an admin? They'll be able to approve players, see everyone's rounds and edit courses.` : `Remove ${m.name}'s admin rights?`)) act(() => store.updateMember(m.id, { role: mk ? "admin" : "player" })); });
  el.querySelectorAll("[data-uninvite]").forEach((b) => b.onclick = () => act(() => store.removeInvite(b.dataset.uninvite)));
  el.querySelectorAll("[data-copyinv]").forEach((b) => b.onclick = async () => {
    const { subject, body } = inviteMessage(b.dataset.copyinv);
    try { await navigator.clipboard.writeText(`${subject}\n\n${body}`); flash("Invitation copied. Paste it into an email or a text."); }
    catch (e) { prompt("Copy this invitation:", `${subject}\n\n${body}`); }
  });
  el.querySelectorAll("[data-view]").forEach((b) => b.onclick = async () => {
    const m = S.members.find((x) => x.id === b.dataset.view);
    S.viewUid = m.id === S.user.uid ? null : m.id; S.viewName = m.name; S.openRound = null; S.form = null;
    await loadRecord(); S.tab = "home"; renderAll(); window.scrollTo(0, 0);
  });
  el.querySelectorAll("[data-impinv]").forEach((b) => b.onclick = () => {
    const inv = S.invites.find((x) => x.email === b.dataset.impinv);
    S.importFor = { invite: inv.email, name: inv.email, ghinLow: inv.ghinLow || null }; S.importRows = null; S.importText = "";
    go("import");
  });
  el.querySelectorAll("[data-import]").forEach((b) => b.onclick = () => {
    S.importFor = S.members.find((x) => x.id === b.dataset.import); S.importRows = null; S.importText = "";
    go("import");
  });
  $("inv-form").onsubmit = (e) => {
    e.preventDefault();
    const email = $("inv-email").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $("inv-msg").textContent = "That doesn't look like an email address."; return; }
    S.justInvited = email;
    act(async () => { await store.addInvite(email); flash("Invite added. Now send them the invitation."); });
  };
}

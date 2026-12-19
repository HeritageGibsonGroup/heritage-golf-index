import { store, DEMO } from "./store.js";
import * as W from "./whs.js";
import { HERITAGE, HOME_COURSE_ID } from "./courses.js";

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
  user: null, me: null, courses: [], rounds: [], hist: null,
  tab: "home", viewUid: null, viewName: "", openRound: null, form: null,
  members: [], invites: [], memberStats: {}, courseOpen: null, courseEdit: null,
};
const isAdmin = () => S.me && S.me.role === "admin" && S.me.status === "approved";
const recordUid = () => S.viewUid || S.user.uid;
const viewingOther = () => !!S.viewUid && S.viewUid !== S.user.uid;
const courseById = (id) => S.courses.find((c) => c.id === id) || null;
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
function showSignIn() {
  setGate(`<div class="panel gate-card">
    <h2>Sign in</h2>
    <p class="note">This site is for invited players. Sign in with the email address you were invited with, or ask to join.</p>
    <form id="g-email" class="stack">
      <label>Email<input id="g-addr" type="email" autocomplete="email" required placeholder="you@example.com"></label>
      <button type="submit">Email me a sign-in link</button>
    </form>
    <div class="or"><span>or</span></div>
    <button class="ghost wide" id="g-google">Continue with Google</button>
    <p class="msg" id="g-msg" role="status"></p>
    ${DEMO ? `<p class="note demo-note">Demo mode: no email is sent. Either button signs you in.</p>` : ""}
  </div>`);
  $("g-email").onsubmit = async (ev) => {
    ev.preventDefault();
    const email = $("g-addr").value.trim().toLowerCase();
    if (!email) return;
    $("g-msg").textContent = "Sending…";
    try { await store.sendLink(email); if (!DEMO) $("g-msg").textContent = `Check ${email} for a sign-in link and open it on this device. It may take a minute (check spam too).`; }
    catch (e) { $("g-msg").textContent = "Couldn't send the link: " + (e.message || e.code); }
  };
  $("g-google").onclick = async () => { try { await store.google(); } catch (e) { $("g-msg").textContent = "Google sign-in didn't finish: " + (e.message || e.code); } };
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
    S.courses = await store.listCourses();
    if (!S.courses.length && isAdmin()) { await store.saveCourse(HERITAGE); S.courses = await store.listCourses(); }
    await loadRecord();
    $("gate").hidden = true; $("app").hidden = false; $("tabs").hidden = false; $("tiles").hidden = false;
    renderAll();
  } catch (e) { showError(e); }
}

async function loadRecord() {
  S.rounds = await store.listRounds(recordUid());
  S.hist = W.buildHistory(S.rounds, todayIso());
}

store.onAuth((u) => {
  S.user = u; S.me = null; S.viewUid = null; S.tab = "home";
  if (DEMO) $("demo-band").hidden = false;
  if (!u) return showSignIn();
  enter();
}).catch(showError);

// ---------- header, tabs ----------
function renderAll() { renderHeader(); renderTabs(); renderTab(); }
function renderHeader() {
  $("who").innerHTML = `${esc(S.me.name)}${isAdmin() ? ` <span class="chip light">Admin</span>` : ""} · <button class="link inv" id="h-out">Sign out</button>`;
  $("h-out").onclick = () => store.signOut();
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
  if ($("h-back")) $("h-back").onclick = async () => { S.viewUid = null; S.viewName = ""; S.tab = "admin"; await loadRecord(); renderAll(); };
}
function renderTabs() {
  const tabs = [["home", "Index"], ["rounds", "Rounds"], ["post", "Post a score"], ["courses", "Courses"]];
  if (isAdmin()) tabs.push(["admin", "Players"]);
  const shown = tabs.filter(([k]) => !(k === "post" && viewingOther()));
  if (!shown.some(([k]) => k === S.tab)) S.tab = "home";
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
  } catch (e) { console.error(e); el.innerHTML = `<p class="empty">Couldn't show this page: ${esc(e.message)}</p>`; }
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
}
function courseHandicapTable(c, hi) {
  if (!c) return `<p class="empty">No courses yet.</p>`;
  if (hi == null) return `<p class="note">Course handicaps show here once you have an index.</p>`;
  const par18 = c.pars ? sum(c.pars) : null, parF = c.pars ? sum(c.pars.slice(0, 9)) : null, parB = c.pars ? sum(c.pars.slice(9)) : null;
  const rows = (c.tees || []).map((t) => `<tr><td>${esc(t.name)}</td><td class="num">${t.yards || ""}</td><td class="num"><b>${chTxt(W.courseHandicap(hi, t.slope, t.rating, par18 ?? t.par, 18))}</b></td><td class="num">${chTxt(W.courseHandicap(hi, t.fSlope, t.fRating, parF, 9))}</td><td class="num">${chTxt(W.courseHandicap(hi, t.bSlope, t.bRating, parB, 9))}</td></tr>`).join("");
  return `<div class="table-scroll"><table class="hc-table"><thead><tr><th>Tees</th><th class="num">Yards</th><th class="num">18 holes</th><th class="num">Front 9</th><th class="num">Back 9</th></tr></thead><tbody>${rows}</tbody></table></div><p class="note" style="margin-top:8px">For Handicap Index ${idx(hi)}. Strokes you receive, before any handicap allowance for the format.</p>`;
}

// ---------- rounds ----------
function renderRounds(el) {
  const h = S.hist;
  const counting = new Set(h.counting.filter((e) => e.counts).map((e) => e.id));
  const list = S.rounds.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  const rows = list.map((r) => {
    const c = h.calc[r.id] || {};
    const open = S.openRound === r.id;
    return `<tr class="rrow${open ? " open" : ""}" data-id="${esc(r.id)}" tabindex="0" aria-expanded="${open}"><td>${fmtDate(r.date)}</td><td>${esc(r.courseName)}<div class="sub">${esc(r.tee)} · ${SIDE[r.side]}${r.scores ? "" : " · total only"}</div></td><td class="num">${c.gross ?? ""}</td><td class="num"><b>${c.ags ?? ""}</b></td><td class="num">${c.diff != null ? num1(c.diff) : `<span class="sub">—</span>`}${counting.has(r.id) ? ` <span class="chip counts-chip">✓</span>` : ""}</td><td class="num">${c.hiAfter != null ? idx(c.hiAfter) : ""}</td></tr>` +
      (open ? `<tr class="detail"><td colspan="6">${roundDetail(r, c)}</td></tr>` : "");
  }).join("");
  el.innerHTML = `<div class="wrap pane"><div class="head"><h2>Rounds</h2><p class="note">Newest first. Tap a round for its scorecard. ✓ = counts in the current index.</p></div>
    <div class="panel table-scroll">${list.length ? `<table class="rounds"><thead><tr><th>Date</th><th>Course</th><th class="num">Gross</th><th class="num" title="Adjusted gross score: each hole capped at net double bogey">Adj.</th><th class="num">Diff.</th><th class="num">Index after</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="empty">No rounds posted yet.</p>`}</div></div>`;
  el.querySelectorAll("tr.rrow").forEach((tr) => {
    const toggle = () => { S.openRound = S.openRound === tr.dataset.id ? null : tr.dataset.id; renderRounds(el); };
    tr.onclick = toggle; tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } };
  });
  const ed = $("rd-edit"), del = $("rd-del");
  if (ed) ed.onclick = (e) => { e.stopPropagation(); const r = S.rounds.find((x) => x.id === S.openRound); S.form = formFromRound(r); go("post"); };
  if (del) del.onclick = async (e) => {
    e.stopPropagation();
    const r = S.rounds.find((x) => x.id === S.openRound);
    if (!confirm(`Delete the round on ${fmtDate(r.date)} at ${r.courseName}? This can't be undone.`)) return;
    try { await store.deleteRound(recordUid(), r.id); S.openRound = null; await loadRecord(); renderAll(); }
    catch (err) { alert("Couldn't delete: " + (err.message || err.code)); }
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
    <span><b>Adjusted score</b> ${c.ags}</span>
    <span><b>Differential</b> ${c.diff != null ? num1(c.diff) : "—"}</span>
    ${c.esr ? `<span><b>Exceptional score</b> ${c.esr.toFixed(1)} applied to the last 20</span>` : ""}
  </div>${c.note ? `<p class="note">${esc(c.note)}</p>` : ""}
  <div class="btns">${mine ? `<button class="ghost small" id="rd-edit">Edit</button>` : ""}<button class="ghost small danger" id="rd-del">Delete</button></div>`;
}

// ---------- post a score ----------
function newForm() {
  const co = courseById(HOME_COURSE_ID) || sortedCourses()[0];
  const f = { id: null, createdAt: null, date: todayIso(), courseId: co ? co.id : "", tee: "", side: "18", mode: "holes", rating: null, slope: null, par: null, scores: [], total: null };
  if (co) { const white = (co.tees || []).find((t) => t.name === "White"); f.tee = (white || (co.tees || [])[0] || {}).name || ""; }
  applyTee(f);
  return f;
}
function formFromRound(r) {
  return { id: r.id, createdAt: r.createdAt, date: r.date, courseId: r.courseId, courseName: r.courseName, tee: r.tee, side: r.side, mode: r.scores ? "holes" : "total", rating: r.rating, slope: r.slope, par: r.par, scores: r.scores ? r.scores.slice() : [], total: r.scores ? null : r.ags, pars: r.pars, hcp: r.hcp };
}
// fill rating, slope and par from the course card for the chosen tees and holes
function applyTee(f) {
  const co = courseById(f.courseId), t = co && (co.tees || []).find((x) => x.name === f.tee);
  const range = W.holeRange(f.side);
  f.pars = co && co.pars ? range.map((i) => co.pars[i]) : null;
  f.hcp = co && co.hcp ? range.map((i) => co.hcp[i]) : null;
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
  const tees = co ? co.tees || [] : [];
  el.innerHTML = `<div class="wrap pane"><div class="head"><h2>${f.id ? "Edit round" : "Post a score"}</h2>${f.id ? `<button class="ghost" id="p-cancel">Cancel edit</button>` : ""}</div>
    <form id="p-form" novalidate autocomplete="off">
      <div class="panel entry-top">
        <label>Date<input id="p-date" type="date" max="${todayIso()}" value="${esc(f.date)}" required></label>
        <label>Course<select id="p-course">${sortedCourses().map((x) => `<option value="${esc(x.id)}" ${x.id === f.courseId ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
        <label>Tees<select id="p-tee">${tees.map((t) => `<option ${t.name === f.tee ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></label>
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
      : `<div class="panel"><label style="max-width:260px">Adjusted gross score<input id="p-total" type="number" inputmode="numeric" value="${f.total ?? ""}"></label>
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
  $("p-course").onchange = (e) => { f.courseId = e.target.value; const c2 = courseById(f.courseId); f.tee = ((c2.tees || []).find((t) => t.name === f.tee) || (c2.tees || [])[0] || {}).name || ""; f.scores = []; applyTee(f); rerender(); };
  $("p-tee").onchange = (e) => { f.tee = e.target.value; applyTee(f); rerender(); };
  $("p-side").onchange = (e) => { f.side = e.target.value; f.scores = []; applyTee(f); rerender(); };
  $("p-rating").oninput = (e) => { f.rating = numOrNull(e.target.value); updateTotals(); };
  $("p-slope").oninput = (e) => { f.slope = numOrNull(e.target.value); updateTotals(); };
  $("p-par").oninput = (e) => { if (!f.pars) { f.par = numOrNull(e.target.value); updateTotals(); } };
  el.querySelectorAll(".seg.mode button").forEach((b) => b.onclick = () => { f.mode = b.dataset.mode; rerender(); });
  if ($("p-total")) $("p-total").oninput = (e) => { f.total = numOrNull(e.target.value); updateTotals(); };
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
  if (f.mode === "total" && !(f.total >= holes * 2 && f.total <= holes * 9)) problems.push("the adjusted gross score");
  if (problems.length) { msg.textContent = "Please enter " + problems.join(", ") + "."; return; }
  const co = courseById(f.courseId);
  const round = {
    id: f.id || null, uid: S.user.uid, date: f.date, courseId: f.courseId, courseName: co ? co.name : f.courseName || "", tee: f.tee, side: f.side,
    rating: f.rating, slope: f.slope, par: f.par, pars: f.pars || null, hcp: f.hcp || null, pcc: 0,
    scores: f.mode === "holes" ? f.scores.slice() : null,
    gross: f.mode === "holes" ? sum(f.scores) : f.total, ags: f.mode === "total" ? f.total : null,
    createdAt: f.createdAt || Date.now(), updatedAt: Date.now(),
  };
  $("p-save").disabled = true; msg.textContent = "Saving…";
  try {
    const id = await store.saveRound(S.user.uid, round);
    await loadRecord();
    S.form = newForm(); S.openRound = id;
    const c = S.hist.calc[id];
    S.tab = "rounds"; renderAll(); window.scrollTo(0, 0);
    flash(c && c.hiAfter != null ? `Saved. Handicap Index after this round: ${idx(c.hiAfter)}` : "Saved.");
  } catch (e) { msg.textContent = "Couldn't save: " + (e.message || e.code); $("p-save").disabled = false; }
}
function flash(text) { const t = $("toast"); t.textContent = text; t.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { t.hidden = true; }, 4000); }

// ---------- courses ----------
function renderCourses(el) {
  if (S.courseEdit) return renderCourseForm(el);
  const open = S.courseOpen && courseById(S.courseOpen);
  if (open) {
    const hi = S.hist.current ? S.hist.current.value : null;
    const par = open.pars ? sum(open.pars) : null;
    const rows = (open.tees || []).map((t) => `<tr><td>${esc(t.name)}</td><td class="num">${t.yards || ""}</td><td class="num">${num1(t.rating)} / ${t.slope ?? "—"}</td><td class="num">${t.fRating != null ? `${num1(t.fRating)} / ${t.fSlope}` : "—"}</td><td class="num">${t.bRating != null ? `${num1(t.bRating)} / ${t.bSlope}` : "—"}</td><td class="num">${chTxt(W.courseHandicap(hi, t.slope, t.rating, par, 18))}</td></tr>`).join("");
    el.innerHTML = `<div class="wrap pane"><div class="head"><button class="ghost" id="c-back">← All courses</button>${isAdmin() ? `<span><button class="ghost" id="c-edit">Edit course</button> <button class="ghost danger" id="c-del">Delete</button></span>` : ""}</div>
      <div class="panel"><h2>${esc(open.name)}</h2><p class="note">${par ? `Par ${par}` : "No hole pars on file: scores can be entered as a total only."}</p>
      <div class="table-scroll"><table class="hc-table"><thead><tr><th>Tees</th><th class="num">Yards</th><th class="num">18: rating / slope</th><th class="num">Front 9</th><th class="num">Back 9</th><th class="num">Your course hcp</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${open.pars ? `<h3 style="margin-top:16px">Holes</h3><div class="table-scroll"><table class="par-view"><tr><th>Hole</th>${open.pars.map((_, i) => `<td>${i + 1}</td>`).join("")}</tr><tr><th>Par</th>${open.pars.map((p) => `<td>${p}</td>`).join("")}</tr>${open.hcp ? `<tr><th>Stroke index</th>${open.hcp.map((p) => `<td>${p}</td>`).join("")}</tr>` : ""}</table></div>` : ""}
      </div></div>`;
    $("c-back").onclick = () => { S.courseOpen = null; renderCourses(el); };
    if ($("c-edit")) $("c-edit").onclick = () => { S.courseEdit = JSON.parse(JSON.stringify(open)); renderCourses(el); };
    if ($("c-del")) $("c-del").onclick = async () => {
      if (!confirm(`Delete ${open.name}? Rounds already posted there keep their ratings and stay in everyone's records.`)) return;
      try { await store.deleteCourse(open.id); S.courses = await store.listCourses(); S.courseOpen = null; renderCourses(el); } catch (e) { alert("Couldn't delete: " + (e.message || e.code)); }
    };
    return;
  }
  el.innerHTML = `<div class="wrap pane"><div class="head"><h2>Courses</h2>${isAdmin() ? `<button class="ghost" id="c-new">Add course</button>` : ""}</div>
    <div class="panel table-scroll"><table class="hc-table"><thead><tr><th>Course</th><th class="num">Tees</th><th class="num">Par</th></tr></thead><tbody>
    ${sortedCourses().map((c) => `<tr class="rrow" data-id="${esc(c.id)}" tabindex="0"><td>${esc(c.name)}</td><td class="num">${(c.tees || []).length}</td><td class="num">${c.pars ? sum(c.pars) : "—"}</td></tr>`).join("")}
    </tbody></table>${S.courses.length ? "" : `<p class="empty">No courses yet.</p>`}</div></div>`;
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
      <tr><th scope="row">Stroke index</th>${Array.from({ length: 18 }, (_, i) => `<td><input data-hcp="${i}" inputmode="numeric" maxlength="2" value="${c.hcp ? c.hcp[i] : ""}"></td>`).join("")}</tr></table></div></div>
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
    c.tees = [...el.querySelectorAll("#cf-tees tr")].map((tr) => { const t = {}; tr.querySelectorAll("input").forEach((i) => { t[i.dataset.k] = i.dataset.k === "name" ? i.value.trim() : numOrNull(i.value); }); return t; });
  };
  $("cf-add").onclick = () => { read(); c.tees.push({ name: "" }); renderCourseForm(el); };
  el.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { read(); c.tees.splice(+b.dataset.rm, 1); renderCourseForm(el); });
  $("cf-cancel").onclick = () => { S.courseEdit = null; renderCourses(el); };
  $("cf").onsubmit = async (e) => {
    e.preventDefault(); read();
    const p = [];
    if (!c.name) p.push("Give the course a name.");
    if (c.pars && !c.pars.every((x) => x >= 3 && x <= 6)) p.push("Pars must be 3 to 6 on every hole (or all blank).");
    if (c.hcp && [...c.hcp].sort((a, b) => a - b).join() !== Array.from({ length: 18 }, (_, i) => i + 1).join()) p.push("Stroke indexes must use each number 1 to 18 once (or all blank).");
    if (!c.tees.length) p.push("Add at least one set of tees.");
    c.tees.forEach((t) => { if (!t.name || !(t.rating > 50 && t.rating < 85) || !(t.slope >= 55 && t.slope <= 155)) p.push(`Tees "${t.name || "?"}" need a name, an 18-hole rating and a slope (55-155).`); });
    if (p.length) { $("cf-msg").textContent = p.join(" "); return; }
    try {
      let newId = c.id;
      if (!newId) {
        const base = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
        newId = base; for (let k = 2; courseById(newId); k++) newId = `${base}-${k}`;
      }
      const id = await store.saveCourse({ ...c, id: newId });
      S.courses = await store.listCourses(); S.courseEdit = null; S.courseOpen = id; renderCourses(el);
    } catch (err) { $("cf-msg").textContent = "Couldn't save: " + (err.message || err.code); }
  };
}

// ---------- admin: players, approvals, invites ----------
async function renderAdmin(el) {
  if (!isAdmin()) return;
  el.innerHTML = `<div class="wrap pane"><p class="empty">Loading players…</p></div>`;
  try {
    [S.members, S.invites] = await Promise.all([store.listMembers(), store.listInvites()]);
    const approved = S.members.filter((m) => m.status === "approved");
    const stats = await Promise.all(approved.map(async (m) => { try { const rs = await store.listRounds(m.id); const h = W.buildHistory(rs, todayIso()); return [m.id, { n: rs.length, hi: h.current ? h.current.value : null, last: rs.reduce((a, r) => r.date > a ? r.date : a, "") }]; } catch (e) { return [m.id, null]; } }));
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
      ${others.map((m) => { const st = S.memberStats[m.id]; const me = m.id === S.user.uid; return `<tr class="${m.status !== "approved" ? "dim" : ""}"><td><b>${esc(m.name)}</b>${m.role === "admin" ? ` <span class="chip">Admin</span>` : ""}${m.status !== "approved" ? ` <span class="chip">No access</span>` : ""}<div class="sub">${esc(m.email)}</div></td><td class="num">${st ? idx(st.hi) : ""}</td><td class="num">${st ? st.n : ""}</td><td>${st && st.last ? fmtDate(st.last) : ""}</td>
        <td class="num nowrap">${m.status === "approved" ? `<button class="ghost small" data-view="${esc(m.id)}">View</button>` : ""}${me ? "" : m.status === "approved" ? ` <button class="link" data-block="${esc(m.id)}">Remove access</button>` : ` <button class="link" data-approve="${esc(m.id)}">Restore access</button>`}${!me && m.status === "approved" ? ` <button class="link" data-role="${esc(m.id)}">${m.role === "admin" ? "Remove admin" : "Make admin"}</button>` : ""}</td></tr>`; }).join("")}
      </tbody></table></div></div>
    <div class="panel"><div class="head"><h2>Invite players</h2><p class="note">An invited email gets straight in. Anyone else who signs in has to wait for your approval.</p></div>
      <form id="inv-form" class="filters"><label style="flex:1 1 16rem">Email<input id="inv-email" type="email" required placeholder="friend@example.com"></label><button type="submit">Add invite</button></form>
      <p class="msg" id="inv-msg" role="status"></p>
      ${S.invites.length ? `<div class="table-scroll"><table class="hc-table"><tbody>${S.invites.map((i) => `<tr><td>${esc(i.email)}</td><td>${joined.has(i.email) ? `<span class="chip counts-chip">Joined</span>` : `<span class="sub">Not signed in yet</span>`}</td><td class="num"><button class="link" data-uninvite="${esc(i.email)}">Remove</button></td></tr>`).join("")}</tbody></table></div>` : ""}
      <p class="note" style="margin-top:10px">Then send them the site's address: <b>${esc(location.origin + location.pathname)}</b></p>
    </div></div>`;
  const act = async (fn) => { try { await fn(); renderAdmin(el); } catch (e) { alert("Couldn't do that: " + (e.message || e.code)); } };
  el.querySelectorAll("[data-approve]").forEach((b) => b.onclick = () => act(() => store.updateMember(b.dataset.approve, { status: "approved" })));
  el.querySelectorAll("[data-decline]").forEach((b) => b.onclick = () => { if (confirm("Decline this request? They won't be able to use the site.")) act(() => store.updateMember(b.dataset.decline, { status: "disabled" })); });
  el.querySelectorAll("[data-block]").forEach((b) => b.onclick = () => { const m = S.members.find((x) => x.id === b.dataset.block); if (confirm(`Remove ${m.name}'s access? Their rounds are kept, and you can restore access later.`)) act(() => store.updateMember(m.id, { status: "disabled" })); });
  el.querySelectorAll("[data-role]").forEach((b) => b.onclick = () => { const m = S.members.find((x) => x.id === b.dataset.role); const mk = m.role !== "admin"; if (confirm(mk ? `Make ${m.name} an admin? They'll be able to approve players, see everyone's rounds and edit courses.` : `Remove ${m.name}'s admin rights?`)) act(() => store.updateMember(m.id, { role: mk ? "admin" : "player" })); });
  el.querySelectorAll("[data-uninvite]").forEach((b) => b.onclick = () => act(() => store.removeInvite(b.dataset.uninvite)));
  el.querySelectorAll("[data-view]").forEach((b) => b.onclick = async () => {
    const m = S.members.find((x) => x.id === b.dataset.view);
    S.viewUid = m.id === S.user.uid ? null : m.id; S.viewName = m.name; S.openRound = null;
    await loadRecord(); S.tab = "home"; renderAll(); window.scrollTo(0, 0);
  });
  $("inv-form").onsubmit = (e) => {
    e.preventDefault();
    const email = $("inv-email").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $("inv-msg").textContent = "That doesn't look like an email address."; return; }
    act(() => store.addInvite(email));
  };
}

// World Handicap System (USGA Rules of Handicapping, 2024 edition) calculations.
// Everything here is pure: rounds in, handicap history out. Nothing is stored except the raw rounds,
// so a player's whole history is always recalculated the same way from their scores.

export const r1 = (v) => Math.round(v * 10) / 10;
const roundHalfUp = (v) => Math.floor(v + 0.5);
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);

// How many of the most recent differentials count, and the adjustment, by number of differentials (Rule 5.2a).
export function lookup(n) {
  if (n < 3) return null;
  if (n === 3) return [1, -2.0];
  if (n === 4) return [1, -1.0];
  if (n === 5) return [1, 0];
  if (n === 6) return [2, -1.0];
  if (n <= 8) return [2, 0];
  if (n <= 11) return [3, 0];
  if (n <= 14) return [4, 0];
  if (n <= 16) return [5, 0];
  if (n <= 18) return [6, 0];
  if (n === 19) return [7, 0];
  return [8, 0];
}

// Holes played: "18", "F" (front nine) or "B" (back nine) -> the hole numbers' positions 0..17
export function holeRange(side) {
  if (side === "F") return [0, 1, 2, 3, 4, 5, 6, 7, 8];
  if (side === "B") return [9, 10, 11, 12, 13, 14, 15, 16, 17];
  return Array.from({ length: 18 }, (_, i) => i);
}

// Course Handicap (Rule 6.1): 18 holes = HI x Slope/113 + (CR - Par); 9 holes uses half the index.
export function courseHandicap(hi, slope, rating, par, holes) {
  if (hi == null || !slope || rating == null || par == null) return null;
  const h = holes === 9 ? hi / 2 : hi;
  return roundHalfUp(h * (slope / 113) + (rating - par));
}

// Strokes received on each hole played, from the course handicap and the holes' stroke indexes.
// A plus handicap gives strokes back, starting on the easiest hole.
export function strokeAllocation(ch, ranks) {
  const n = ranks.length, out = new Array(n).fill(0);
  if (!ch) return out;
  const known = ranks.every((x) => x > 0);
  const c = Math.abs(ch), base = Math.floor(c / n), extra = c % n, sign = ch > 0 ? 1 : -1;
  if (!known) { for (let i = 0; i < n; i++) out[i] = sign * (base + (extra ? 1 : 0)); return out; }
  let order = ranks.map((r, i) => [r, i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  if (ch < 0) order = order.reverse();
  order.forEach((i, k) => { out[i] = sign * (base + (k < extra ? 1 : 0)); });
  return out;
}

// Maximum hole score for handicap purposes (Rule 3.1): net double bogey,
// or par + 5 for a player who does not yet have a Handicap Index.
export function holeMaxes(pars, strokes, hasIndex) {
  return pars.map((p, i) => hasIndex ? p + 2 + strokes[i] : p + 5);
}

// One round's numbers, given the Handicap Index in effect when it was played (null if none yet).
export function calcRound(r, hiAtPlay) {
  const holes = r.side === "18" ? 18 : 9;
  const out = { holes, ch: courseHandicap(hiAtPlay, r.slope, r.rating, r.par, holes), gross: r.gross, ags: r.ags, maxes: null, strokes: null };
  if (Array.isArray(r.scores) && r.scores.length && Array.isArray(r.pars)) {
    const strokes = strokeAllocation(out.ch || 0, r.hcp || r.pars.map(() => 0));
    const maxes = holeMaxes(r.pars, strokes, hiAtPlay != null);
    out.strokes = strokes; out.maxes = maxes;
    out.gross = sum(r.scores);
    out.ags = sum(r.scores.map((s, i) => Math.min(s, maxes[i])));
  }
  if (out.ags == null) out.ags = out.gross;
  out.diffRaw = (113 / r.slope) * (out.ags - r.rating - (r.pcc || 0));
  return out;
}

// Expected 9-hole score differential for the unplayed nine (Rule 5.1b, 2024).
export const expected9 = (hi) => 0.52 * hi + 1.2;

function lastRevisionBefore(revisions, date) {
  let v = null;
  for (const x of revisions) { if (x.date < date) v = x.value; else break; }
  return v;
}

// Low Handicap Index: the lowest index in the 365 days before `date` (Rule 5.7).
export function lowIndex(revisions, date, inclusive) {
  const d = new Date(date + "T12:00:00"); d.setDate(d.getDate() - 365);
  const from = d.toISOString().slice(0, 10);
  let low = null;
  for (const x of revisions) {
    if (x.date >= from && (inclusive ? x.date <= date : x.date < date) && (low == null || x.value < low)) low = x.value;
  }
  return low;
}

function indexFrom(win) {
  const lk = lookup(win.length);
  if (!lk) return null;
  const [take, adj] = lk;
  const best = win.map((e) => ({ id: e.id, v: r1(e.diff + e.adj) })).sort((a, b) => a.v - b.v).slice(0, take);
  return { value: r1(sum(best.map((x) => x.v)) / take + adj), take, adj, ids: new Set(best.map((x) => x.id)) };
}

// The whole record: every round's numbers, each index revision, and the scores in the current index.
// Rounds imported from GHIN (src "ghin") keep the differential GHIN gave them (ghinDiff; for a 9-hole score,
// the 18-hole differential GHIN shows). opts.ghinLow = { date, value }: the Low H.I. GHIN showed, used for the caps.
export function buildHistory(roundsIn, today, opts) {
  opts = opts || {};
  const rounds = roundsIn.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  const calc = {}, entries = [], revisions = [];
  // A player who brought 20 or more GHIN scores had a full record before: the partial indexes worked out
  // while the first 19 imported scores are counted in are not real ones, so they don't set the low or show as history.
  const fromGhin = (r) => r.ghinDiff != null;
  const fullImport = rounds.filter(fromGhin).length >= 20;
  const lowList = () => revisions.filter((x) => !x.seed).concat(opts.ghinLow && opts.ghinLow.value != null ? [{ date: opts.ghinLow.date, value: opts.ghinLow.value }] : []);
  let pending9 = null, lastWin = null;
  for (const r of rounds) {
    const hiAtPlay = lastRevisionBefore(revisions, r.date);
    const info = Object.assign(calcRound(r, hiAtPlay), { hiAtPlay, diff: null, note: "", esr: 0 });
    calc[r.id] = info;
    let diff;
    if (fromGhin(r)) { diff = r1(r.ghinDiff); info.note = "Imported from GHIN, with the differential GHIN calculated."; }
    else if (info.holes === 18) diff = r1(info.diffRaw);
    else if (hiAtPlay != null) { info.expected = r1(expected9(hiAtPlay)); diff = r1(info.diffRaw + expected9(hiAtPlay)); info.note = `9 holes + expected ${info.expected.toFixed(1)} for the other nine`; }
    else if (pending9) {
      diff = r1(pending9.raw + info.diffRaw);
      info.note = `Combined with 9 holes on ${pending9.date}`;
      calc[pending9.id].note = `Combined with 9 holes on ${r.date}`;
      pending9 = null;
    } else {
      pending9 = { id: r.id, raw: info.diffRaw, date: r.date };
      info.note = "Waiting for another 9-hole score to combine with (no index yet)";
      continue;
    }
    info.diff = diff;
    entries.push({ id: r.id, date: r.date, diff, adj: 0 });
    // Exceptional score reduction (Rule 5.9): 7.0+ better than the index -> -1.0, 10.0+ -> -2.0 on the last 20.
    // (not for GHIN imports: GHIN already handled those, and the index at play isn't known here)
    if (hiAtPlay != null && !fromGhin(r)) {
      const gap = hiAtPlay - diff, esr = gap >= 10 ? -2 : gap >= 7 ? -1 : 0;
      if (esr) { entries.slice(-20).forEach((e) => { e.adj += esr; }); info.esr = esr; }
    }
    const win = entries.slice(-20);
    const res = indexFrom(win);
    if (!res) continue;
    lastWin = { win, res };
    let value = res.value, cap = null, low = null;
    // Soft and hard caps (Rule 5.8), once there are 20 scores in the record.
    if (entries.length >= 20 || (opts.ghinLow && fromGhin(r))) {
      low = lowIndex(lowList(), r.date, false);
      if (low != null) {
        const soft = low + 3, hard = low + 5;
        if (value > soft) { value = r1(soft + (value - soft) / 2); cap = "soft"; }
        if (value > hard) { value = r1(hard); cap = "hard"; }
      }
    }
    value = Math.min(54, value);
    const seed = fullImport && entries.length < 20;
    if (!seed) info.hiAfter = value;
    // An index is revised once a day: a later round on the same day replaces that day's revision.
    if (revisions.length && revisions[revisions.length - 1].date === r.date) revisions.pop();
    revisions.push({ date: r.date, value, raw: res.value, cap, low, roundId: r.id, seed });
  }
  const real = revisions.filter((x) => !x.seed);
  const current = real.length ? real[real.length - 1] : null;
  const t = today || new Date().toISOString().slice(0, 10);
  const counting = lastWin ? lastWin.win.map((e) => ({ ...e, counts: lastWin.res.ids.has(e.id) })) : entries.map((e) => ({ ...e, counts: false }));
  return {
    calc, revisions: real, entries, current,
    low: entries.length >= 20 || opts.ghinLow ? lowIndex(lowList(), t, true) : null,
    counting, take: lastWin ? lastWin.res.take : 0, adj: lastWin ? lastWin.res.adj : 0,
    pending9,
    indexOn: (date) => lastRevisionBefore(revisions, date),
  };
}

// Data layer. Firebase (Authentication + Cloud Firestore) when configured; otherwise a demo store in localStorage.
// Database layout:
//   members/{uid}             { name, email, status: pending|approved|disabled, role: player|admin, createdAt }
//   members/{uid}/rounds/{id} one posted score (see app.js saveRound)
//   courses/{id}              { name, pars[18], hcp[18], tees[] }
//   invites/{email}           { email, createdAt }  (email in lower case)
//   public/{uid}              summary every approved player can see: { name, hi, low, n, last, lastCourse, lastAgs, trend[], updatedAt }
//   members/{uid}.following   uids this player follows (only they can read it)
import { FIREBASE_CONFIG } from "./firebase-config.js?v=3";

export const DEMO = !FIREBASE_CONFIG || !FIREBASE_CONFIG.apiKey || FIREBASE_CONFIG.apiKey.startsWith("PASTE");
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const EMAIL_KEY = "hgit-signin-email";

// ---------------- Firebase ----------------
function firebaseStore() {
  const V = "10.14.1", base = `https://www.gstatic.com/firebasejs/${V}/`;
  let A, F, auth, db, pendingLink = null;
  const ready = (async () => {
    const [appM, authM, fsM] = await Promise.all([import(base + "firebase-app.js"), import(base + "firebase-auth.js"), import(base + "firebase-firestore.js")]);
    A = authM; F = fsM;
    const app = appM.initializeApp(FIREBASE_CONFIG);
    auth = A.getAuth(app);
    db = F.getFirestore(app);
  })();
  const all = async (q) => (await F.getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
  return {
    async onAuth(cb) {
      await ready;
      // Finish an email-link sign-in if this page was opened from the link. On the device that asked for the link
      // the email is remembered; on another device (adding a phone, say) the app asks for it first.
      if (A.isSignInWithEmailLink(auth, location.href)) {
        const email = localStorage.getItem(EMAIL_KEY);
        if (email) await this.finishLink(email).catch(() => {});
        else pendingLink = location.href;
        history.replaceState(null, "", location.pathname);
      }
      A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: (u.email || "").toLowerCase(), name: u.displayName || "" } : null));
    },
    // a sign-in link opened on a device that didn't ask for it is waiting for its email address
    linkPending() { return !!pendingLink; },
    async finishLink(email) {
      await ready;
      const href = pendingLink || location.href;
      try { await A.signInWithEmailLink(auth, email.trim().toLowerCase(), href); localStorage.removeItem(EMAIL_KEY); pendingLink = null; }
      catch (e) {
        if (e.code === "auth/invalid-email") throw new Error("That isn't the email address the link was sent to.");
        pendingLink = null;
        throw new Error("That sign-in link has expired or was already used. Please ask for a new one.");
      }
    },
    // otherDevice: the link is for another phone or computer, so this device doesn't remember the address
    async sendLink(email, otherDevice) {
      await ready;
      await A.sendSignInLinkToEmail(auth, email, { url: location.origin + location.pathname, handleCodeInApp: true });
      if (!otherDevice) localStorage.setItem(EMAIL_KEY, email);
    },
    async google() {
      await ready;
      const p = new A.GoogleAuthProvider();
      try { await A.signInWithPopup(auth, p); }
      catch (e) { if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") await A.signInWithRedirect(auth, p); else throw e; }
    },
    async signOut() { await ready; await A.signOut(auth); },
    async getMember(uid) { const s = await F.getDoc(F.doc(db, "members", uid)); return s.exists() ? { id: uid, ...s.data() } : null; },
    async createMember(uid, data) { await F.setDoc(F.doc(db, "members", uid), { ...data, createdAt: Date.now() }); },
    async updateMember(uid, patch) { await F.updateDoc(F.doc(db, "members", uid), patch); },
    async deleteMember(uid) { await F.deleteDoc(F.doc(db, "members", uid)); },
    async listMembers() { return all(F.collection(db, "members")); },
    async hasInvite(email) { try { return (await F.getDoc(F.doc(db, "invites", email))).exists(); } catch (e) { return false; } },
    async listInvites() { return all(F.collection(db, "invites")); },
    async addInvite(email) { await F.setDoc(F.doc(db, "invites", email), { email, createdAt: Date.now() }); },
    async removeInvite(email) { await F.deleteDoc(F.doc(db, "invites", email)); },
    async listRounds(uid) { return all(F.collection(db, "members", uid, "rounds")); },
    async saveRound(uid, r) { const id = r.id || newId(); const { id: _, ...data } = r; await F.setDoc(F.doc(db, "members", uid, "rounds", id), data); return id; },
    async deleteRound(uid, id) { await F.deleteDoc(F.doc(db, "members", uid, "rounds", id)); },
    async listPublic() { return all(F.collection(db, "public")); },
    async setPublic(uid, data) { await F.setDoc(F.doc(db, "public", uid), data); },
    async deletePublic(uid) { await F.deleteDoc(F.doc(db, "public", uid)); },
    async listCourses() { return all(F.collection(db, "courses")); },
    async saveCourse(c) { const id = c.id || newId(); const { id: _, ...data } = c; await F.setDoc(F.doc(db, "courses", id), data); return id; },
    async deleteCourse(id) { await F.deleteDoc(F.doc(db, "courses", id)); },
  };
}

// ---------------- Demo (this browser only) ----------------
function demoStore() {
  const KEY = "hgit-demo-v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
  let s = load();
  if (!s) {
    s = { signedIn: false, members: { "demo-pat": { name: "Pat Example", email: "pat@example.com", status: "pending", role: "player", createdAt: Date.now() } }, rounds: {}, courses: {}, invites: {} };
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(s));
  const ME = { uid: "demo-you", email: "you@example.com", name: "" };
  let cb = null;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const tick = () => new Promise((r) => setTimeout(r, 30));
  return {
    async onAuth(f) { cb = f; await tick(); f(s.signedIn ? ME : null); },
    async sendLink(email, otherDevice) { if (otherDevice) return; s.signedIn = true; save(); cb(ME); },
    linkPending() { return false; },
    async finishLink() {},
    async google() { s.signedIn = true; save(); cb(ME); },
    async signOut() { s.signedIn = false; save(); cb(null); },
    async getMember(uid) { await tick(); return s.members[uid] ? { id: uid, ...clone(s.members[uid]) } : null; },
    async createMember(uid, data) { s.members[uid] = { ...data, createdAt: Date.now() }; save(); },
    async updateMember(uid, patch) { Object.assign(s.members[uid], patch); save(); },
    async deleteMember(uid) { delete s.members[uid]; delete s.rounds[uid]; save(); },
    async listMembers() { return Object.entries(s.members).map(([id, m]) => ({ id, ...clone(m) })); },
    async hasInvite(email) { return !!s.invites[email]; },
    async listInvites() { return Object.values(clone(s.invites)).map((x) => ({ id: x.email, ...x })); },
    async addInvite(email) { s.invites[email] = { email, createdAt: Date.now() }; save(); },
    async removeInvite(email) { delete s.invites[email]; save(); },
    async listRounds(uid) { await tick(); return Object.entries(s.rounds[uid] || {}).map(([id, r]) => ({ id, ...clone(r) })); },
    async saveRound(uid, r) { const id = r.id || newId(); const { id: _, ...data } = r; (s.rounds[uid] = s.rounds[uid] || {})[id] = data; save(); return id; },
    async deleteRound(uid, id) { delete (s.rounds[uid] || {})[id]; save(); },
    async listPublic() { return Object.entries(s.public || {}).map(([id, p]) => ({ id, ...clone(p) })); },
    async setPublic(uid, data) { (s.public = s.public || {})[uid] = data; save(); },
    async deletePublic(uid) { delete (s.public || {})[uid]; save(); },
    async listCourses() { return Object.entries(s.courses).map(([id, c]) => ({ id, ...clone(c) })); },
    async saveCourse(c) { const id = c.id || newId(); const { id: _, ...data } = c; s.courses[id] = data; save(); return id; },
    async deleteCourse(id) { delete s.courses[id]; save(); },
    // demo only: the first person in is the admin
    demoFirstAdmin: true,
  };
}

export const store = DEMO ? demoStore() : firebaseStore();

// Data layer. Firebase (Authentication + Cloud Firestore) when configured; otherwise a demo store in localStorage.
// Database layout:
//   members/{uid}             { name, email, status: pending|approved|disabled, role: player|admin, createdAt }
//   members/{uid}/rounds/{id} one posted score (see app.js saveRound)
//   courses/{id}              { name, pars[18], hcp[18], tees[] }
//   invites/{email}           { email, createdAt }  (email in lower case)
//   public/{uid}              summary every approved player can see: { name, hi, low, n, last, lastCourse, lastAgs, trend[], updatedAt }
//   members/{uid}.following   uids this player follows (only they can read it)
import { FIREBASE_CONFIG } from "./firebase-config.js?v=13";

export const DEMO = !FIREBASE_CONFIG || !FIREBASE_CONFIG.apiKey || FIREBASE_CONFIG.apiKey.startsWith("PASTE");
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const EMAIL_KEY = "hgit-signin-email";
const PIN_MISMATCH = "That email and PIN don't match. First time here? Tap \"New here? Create your PIN\". Forgotten your PIN? Tap Forgot PIN?.";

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
      A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: (u.email || "").toLowerCase(), name: u.displayName || "", verified: !!u.emailVerified } : null));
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
    // PIN sign-in: Firebase's email-and-password sign-in, with a PIN of 6 or more digits as the password.
    // A new account made this way must confirm its email (one verification email) before the rules let it join.
    async createPinAccount(email, pin) {
      await ready;
      let cred;
      try { cred = await A.createUserWithEmailAndPassword(auth, email, pin); }
      catch (e) {
        if (e.code === "auth/email-already-in-use") throw new Error(`There's already an account for ${email}. Tap "I already have a PIN" and sign in. If you've never set a PIN (you used an email link or Google before), sign in with Google, or use Forgot PIN? to choose one.`);
        if (e.code === "auth/invalid-email") throw new Error("That email address doesn't look right.");
        if (e.code === "auth/network-request-failed") throw new Error("No connection. Check your internet and try again.");
        throw new Error("Couldn't create the account: " + (e.message || e.code));
      }
      // the account exists and is signed in even if this email fails; the next screen can send it again
      try { await A.sendEmailVerification(cred.user, { url: location.origin + location.pathname }); } catch (e) { console.warn("verification email", e); }
    },
    // a fresh sign-in token, so the database sees an email confirmed since this device signed in
    async refreshSignIn() { await ready; if (auth.currentUser) await auth.currentUser.getIdToken(true); },
    async resendVerification() { await ready; await A.sendEmailVerification(auth.currentUser, { url: location.origin + location.pathname }); },
    // after the person taps the link: refresh the account and its token so the database sees the confirmed email
    async checkVerified() {
      await ready;
      const u = auth.currentUser; if (!u) return false;
      await u.reload();
      if (!auth.currentUser.emailVerified) return false;
      await auth.currentUser.getIdToken(true);
      return true;
    },
    async signInPin(email, pin) {
      await ready;
      try { await A.signInWithEmailAndPassword(auth, email, pin); }
      catch (e) {
        if (e.code === "auth/too-many-requests") throw new Error("Too many tries. Wait a few minutes, or use Forgot PIN.");
        if (e.code === "auth/network-request-failed") throw new Error("No connection. Check your internet and try again.");
        throw new Error(PIN_MISMATCH);
      }
    },
    async setPin(pin) {
      await ready;
      const u = auth.currentUser;
      try {
        // email-link accounts already use the email-and-password sign-in method; Google-only accounts get it added
        if (u.providerData.some((p) => p.providerId === "password")) await A.updatePassword(u, pin);
        else await A.linkWithCredential(u, A.EmailAuthProvider.credential(u.email, pin));
      } catch (e) {
        if (e.code === "auth/requires-recent-login") throw new Error("For your security, sign out, sign back in (email link or Google), then set your PIN right away.");
        throw new Error("Couldn't save the PIN: " + (e.message || e.code));
      }
    },
    async resetPin(email) { await ready; await A.sendPasswordResetEmail(auth, email); },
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
    // an invite can carry scores waiting for that person (rounds: {id: round}, ghinLow)
    async getInvite(email) { const s = await F.getDoc(F.doc(db, "invites", email)); return s.exists() ? { id: email, ...s.data() } : null; },
    async stageInvite(email, patch) { await F.updateDoc(F.doc(db, "invites", email), patch); },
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
  const ME = { uid: "demo-you", email: "you@example.com", name: "", get verified() { return !s.unverified; }, set verified(v) { s.unverified = !v; } };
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
    async signInPin(email, pin) { await tick(); if (!s.pins || s.pins[email] !== pin) throw new Error(PIN_MISMATCH); s.signedIn = true; save(); cb(ME); },
    async setPin(pin) { await tick(); (s.pins = s.pins || {})[ME.email] = pin; save(); },
    // demo: a new PIN account waits on the confirm screen; "I've confirmed it" lets it through
    async createPinAccount(email, pin) { await tick(); (s.pins = s.pins || {})[email] = pin; s.unverified = true; s.signedIn = true; save(); cb(ME); },
    async resendVerification() { await tick(); },
    async refreshSignIn() { await tick(); },
    async checkVerified() { await tick(); s.unverified = false; save(); return true; },
    async resetPin() { await tick(); },
    async getMember(uid) { await tick(); return s.members[uid] ? { id: uid, ...clone(s.members[uid]) } : null; },
    async createMember(uid, data) { s.members[uid] = { ...data, createdAt: Date.now() }; save(); },
    async updateMember(uid, patch) { Object.assign(s.members[uid], patch); save(); },
    async deleteMember(uid) { delete s.members[uid]; delete s.rounds[uid]; save(); },
    async listMembers() { return Object.entries(s.members).map(([id, m]) => ({ id, ...clone(m) })); },
    async hasInvite(email) { return !!s.invites[email]; },
    async listInvites() { return Object.values(clone(s.invites)).map((x) => ({ id: x.email, ...x })); },
    async addInvite(email) { s.invites[email] = { email, createdAt: Date.now() }; save(); },
    async removeInvite(email) { delete s.invites[email]; save(); },
    async getInvite(email) { await tick(); return s.invites[email] ? { id: email, ...clone(s.invites[email]) } : null; },
    async stageInvite(email, patch) { Object.assign(s.invites[email], clone(patch)); save(); },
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

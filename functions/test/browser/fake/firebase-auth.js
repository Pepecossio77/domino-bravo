const u = window.__FAKEUSER ? { uid: window.__FAKEUSER, email: window.__FAKEUSER + '@prueba.com', displayName: window.__FAKEUSER } : null;
export function getAuth() { return { currentUser: u }; }
export function onAuthStateChanged(a, cb) { setTimeout(function () { cb(u); }, 20); return function () {}; }
export class GoogleAuthProvider {}
export async function signInWithPopup() {}
export async function signOut() {}
export async function createUserWithEmailAndPassword() {}
export async function signInWithEmailAndPassword() {}
export async function sendPasswordResetEmail() {}

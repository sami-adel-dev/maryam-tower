/* اختبار عقد المصادقة: كل دالة تُستدعى موجودة فعلاً في SDK الحديث وبالتوقيع الصحيح */
import fs from 'node:fs';
import path from 'node:path';

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => { if (c) { pass += 1; console.log(`  ✓ ${n}`); } else { fail += 1; console.log(`  ✗ ${n} ${d}`); } };

/* 1) الدوال التي يستخدمها التطبيق */
const firebaseSrc = fs.readFileSync('js/database/firebase.js', 'utf8');
const authApiBlock = firebaseSrc.slice(firebaseSrc.indexOf('export const authApi'), firebaseSrc.indexOf('export function getAuthApi'));
const used = [...authApiBlock.matchAll(/\b([a-zA-Z]+)\b/g)].map((m) => m[1]);
const required = ['signInWithEmailAndPassword', 'createUserWithEmailAndPassword', 'signOut', 'sendPasswordResetEmail', 'updateProfile', 'onAuthStateChanged'];
required.forEach((fn) => ok(`authApi يضم ${fn}`, used.includes(fn)));

/* 2) الملف المنسوخ محلياً يُصدّر كل دالة فعلاً */
const vendor = fs.readFileSync('vendor/firebase-auth.js', 'utf8');
const exportBlocks = [...vendor.matchAll(/export\s*\{([^}]*)\}/g)].map((m) => m[1]).join(',');
const exported = new Set(exportBlocks.split(',').map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean));
required.forEach((fn) => ok(`vendor/firebase-auth.js يصدّر ${fn}`, exported.has(fn)));
['getAuth', 'setPersistence', 'browserLocalPersistence', 'connectAuthEmulator'].forEach((fn) => {
  ok(`vendor/firebase-auth.js يصدّر ${fn}`, exported.has(fn));
});

/* 3) لا استدعاء بنمط compat (auth.method) في أي ملف */
const files = [];
(function walk(dir) {
  fs.readdirSync(dir).forEach((f) => {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  });
})('js');
const compatCalls = [];
files.forEach((f) => {
  const src = fs.readFileSync(f, 'utf8');
  const matches = [...src.matchAll(/\bauth\.(signInWithEmailAndPassword|createUserWithEmailAndPassword|signOut|sendPasswordResetEmail|updateProfile|onAuthStateChanged|currentUser)\s*\(/g)];
  if (matches.length) compatCalls.push(`${f}: ${matches.map((m) => m[1]).join(',')}`);
});
ok('لا توجد استدعاءات بنمط compat', compatCalls.length === 0, compatCalls.join(' | '));

/* 4) التوقيع الفعلي: أول وسيط هو كائن المصادقة */
import { createFakeStore } from './fake-store.mjs';
import { setStore } from '../js/database/store.js';
setStore(createFakeStore());
const { bindAuth, signIn, signUp, sendPasswordReset, signOut } = await import('../js/services/auth.service.js');
const calls = [];
const fakeAuth = { name: 'AUTH_INSTANCE' };
bindAuth(fakeAuth, {
  signInWithEmailAndPassword: async (a, e, p) => { calls.push(['signIn', a, e, p]); return { user: { uid: 'u1', email: e } }; },
  createUserWithEmailAndPassword: async (a, e, p) => { calls.push(['signUp', a, e, p]); return { user: { uid: 'u1', email: e } }; },
  updateProfile: async (u, data) => { calls.push(['updateProfile', u, data]); },
  sendPasswordResetEmail: async (a, e) => { calls.push(['reset', a, e]); },
  signOut: async (a) => { calls.push(['signOut', a]); }
});
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

try {
  await signUp('a@b.com', 'secret1', 'اسم');
  await signIn('a@b.com', 'secret1');
  await sendPasswordReset('a@b.com');
  await signOut();
  ok('استدعاء الدوال بلا TypeError', true);
} catch (e) { ok('استدعاء الدوال بلا TypeError', false, e.message); }

ok('signUp يستخدم التوقيع (auth, email, password)', calls[0] && calls[0][0] === 'signUp' && calls[0][1] === fakeAuth && calls[0][2] === 'a@b.com');
ok('signIn يستخدم التوقيع (auth, email, password)', calls.some((c) => c[0] === 'signIn' && c[1] === fakeAuth));
ok('updateProfile يستخدم (user, data)', calls.some((c) => c[0] === 'updateProfile' && c[1].uid === 'u1'));
ok('sendPasswordResetEmail يستخدم (auth, email)', calls.some((c) => c[0] === 'reset' && c[1] === fakeAuth));
ok('signOut يستخدم (auth)', calls.some((c) => c[0] === 'signOut' && c[1] === fakeAuth));

console.log(`\nالنتيجة: ${pass} ناجح، ${fail} فاشل`);
process.exit(fail ? 1 : 0);

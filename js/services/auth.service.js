/* =========================================================================
 *  المستخدمون والصلاحيات — Firebase Authentication (بريد + كلمة مرور)
 *  ---------------------------------------------------------------------
 *  الدور يُحفظ في مجموعة users/{uid} ويُفرض في قواعد Firestore نفسها.
 *  لا تُخزَّن كلمات المرور في التطبيق إطلاقاً — Firebase Auth يتولاها.
 * ========================================================================= */
import { getStore } from '../database/store.js';
import { COLLECTIONS, DEFAULT_ROLES, PERMISSIONS } from '../config/config.js';
import { nowISO } from '../utils/date.js';
import { logAudit } from './audit.service.js';

let auth = null;
let api = null;
let profile = null;
let listeners = [];

/**
 * ربط المصادقة بواجهة SDK الحديثة (modular).
 * api = { signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
 *         sendPasswordResetEmail, updateProfile, onAuthStateChanged }
 * كل دالة تُستدعى بالشكل api.fn(auth, ...args) — لا تُستخدم دوال compat.
 */
export function bindAuth(firebaseAuth, modularApi) {
  auth = firebaseAuth;
  api = modularApi;
  if (!api) throw new Error('auth API غير مهيأة');
}

export function onAuthChange(fn) {
  listeners.push(fn);
  return () => { listeners = listeners.filter((f) => f !== fn); };
}

function emit() { listeners.forEach((fn) => { try { fn(profile); } catch (e) { /* ignore */ } }); }

export function getCurrentUser() { return profile; }

/** تُستخدم عند الإقلاع بعد تسجيل الدخول وفي الاختبارات */
export function setProfile(p) { profile = p; emit(); }

export async function loadProfile(uid, email) {
  if (!uid) { profile = null; emit(); return null; }
  const doc = await getStore().get(COLLECTIONS.users, uid);
  const roles = await listRoles();
  const roleId = doc ? doc.roleId : null;
  const role = roles.find((r) => r.id === roleId);
  profile = {
    id: uid,
    email: email || (doc && doc.email) || '',
    name: (doc && doc.name) || email || '',
    roleId,
    roleName: role ? role.name : 'بدون دور',
    permissions: role ? role.permissions : [],
    active: doc ? doc.active !== false : false,
    hasProfile: !!doc
  };
  emit();
  return profile;
}

export function can(permission) {
  if (!profile) return false;
  if (profile.roleId === 'admin') return true;
  return Array.isArray(profile.permissions) && profile.permissions.includes(permission);
}

export function requirePermission(permission) {
  if (!can(permission)) {
    const err = new Error('PERMISSION_DENIED');
    err.code = 'PERMISSION_DENIED';
    err.permission = permission;
    throw err;
  }
}

/* ------------------------------- الدخول -------------------------------- */

export async function signIn(email, password) {
  if (!api) throw new Error('auth API غير مهيأة');
  const cred = await api.signInWithEmailAndPassword(auth, String(email).trim(), String(password));
  await loadProfile(cred.user.uid, cred.user.email);
  await logAudit({ action: 'auth.login', description: `تسجيل دخول ${cred.user.email}`, actor: profile });
  return profile;
}

export async function signUp(email, password, name) {
  if (!api) throw new Error('auth API غير مهيأة');
  const cred = await api.createUserWithEmailAndPassword(auth, String(email).trim(), String(password));
  if (name) {
    try { await api.updateProfile(cred.user, { displayName: name }); } catch (e) { /* الاسم اختياري */ }
  }
  return cred.user;
}

export async function signOut() {
  const who = profile;
  if (auth && api) await api.signOut(auth);
  profile = null; emit();
  if (who) { try { await logAudit({ action: 'auth.logout', description: `خروج ${who.email}`, actor: who }); } catch (e) { /* offline */ } }
}

export async function sendPasswordReset(email) {
  if (!api) throw new Error('auth API غير مهيأة');
  await api.sendPasswordResetEmail(auth, String(email).trim());
}

/* ---------------------- إنشاء أول مدير (First-run) ---------------------- */

/**
 * يُنشئ مستند users/{uid} لأول مدير.
 * مسموح في القواعد فقط إذا كان بريد المستخدم = config/bootstrap.adminEmail
 */
/**
 * إصلاح ذاتي للحساب الناقص: إذا كان المستخدم مسجّلاً في Firebase Auth وليس له
 * مستند users/{uid}، وبريده مطابق لـ config/bootstrap.adminEmail، يُنشأ مستند
 * المدير تلقائياً. يمنع الحالة المعلّقة (حساب بلا صلاحيات).
 * @returns {Promise<{profile:object|null, reason:string}>}
 */
export async function tryBootstrapAdmin(user) {
  if (!user || !user.uid) return { profile: null, reason: 'NO_USER' };
  const store = getStore();
  let bootstrap = null;
  try {
    bootstrap = await store.get('config', 'bootstrap');
  } catch (e) {
    return { profile: null, reason: 'RULES_BLOCK_READ' };
  }
  const adminEmail = bootstrap && bootstrap.adminEmail ? String(bootstrap.adminEmail).toLowerCase() : '';
  if (!adminEmail) return { profile: null, reason: 'NO_BOOTSTRAP' };
  if (adminEmail !== String(user.email || '').toLowerCase()) return { profile: null, reason: 'EMAIL_MISMATCH' };
  try {
    await createFirstAdmin(user.uid, user.email, user.displayName || user.email);
    await ensureRoles();
  } catch (e) {
    return { profile: null, reason: 'RULES_BLOCK_WRITE' };
  }
  const profile = await loadProfile(user.uid, user.email);
  return { profile, reason: profile && profile.hasProfile ? 'CREATED' : 'FAILED' };
}

export async function createFirstAdmin(uid, email, name) {
  const doc = {
    id: uid, uid, email, name: name || email, roleId: 'admin',
    active: true, createdAt: nowISO(), createdBy: 'first-run'
  };
  await getStore().set(COLLECTIONS.users, uid, doc);
  await loadProfile(uid, email);
  return doc;
}

export async function hasAnyUser() {
  const users = await getStore().list(COLLECTIONS.users, { limit: 1 });
  return users.length > 0;
}

/* --------------------------- الأدوار والصلاحيات ------------------------- */

export async function ensureRoles() {
  const store = getStore();
  const roles = await store.list(COLLECTIONS.roles);
  if (roles.length === 0) {
    await store.batch((b) => {
      DEFAULT_ROLES.forEach((role) => b.set(COLLECTIONS.roles, role.id, role));
      Object.entries(PERMISSIONS).forEach(([key, label]) => {
        b.set(COLLECTIONS.permissions, key, { id: key, key, label });
      });
    });
    return DEFAULT_ROLES;
  }
  return roles;
}

export async function listRoles() {
  const roles = await getStore().list(COLLECTIONS.roles);
  return roles.length ? roles : DEFAULT_ROLES;
}

export async function listUsers() {
  return getStore().list(COLLECTIONS.users);
}

export async function updateUserRole(uid, patch, actor) {
  const store = getStore();
  const before = await store.get(COLLECTIONS.users, uid);
  if (!before) throw new Error('المستخدم غير موجود');
  await store.update(COLLECTIONS.users, uid, patch);
  await logAudit({
    action: 'user.update', description: `تعديل دور ${before.name || before.email}`,
    entity: 'users', entityId: uid, before: { roleId: before.roleId, active: before.active }, after: patch, actor
  });
  return { ...before, ...patch };
}

export { PERMISSIONS, DEFAULT_ROLES };

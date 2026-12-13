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
let profile = null;
let listeners = [];

export function bindAuth(firebaseAuth) { auth = firebaseAuth; }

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
  const cred = await auth.signInWithEmailAndPassword(String(email).trim(), String(password));
  await loadProfile(cred.user.uid, cred.user.email);
  await logAudit({ action: 'auth.login', description: `تسجيل دخول ${cred.user.email}`, actor: profile });
  return profile;
}

export async function signUp(email, password, name) {
  const cred = await auth.createUserWithEmailAndPassword(String(email).trim(), String(password));
  if (name && cred.user.updateProfile) { try { await cred.user.updateProfile({ displayName: name }); } catch (e) { /* ignore */ } }
  return cred.user;
}

export async function signOut() {
  const who = profile;
  if (auth) await auth.signOut();
  profile = null; emit();
  if (who) { try { await logAudit({ action: 'auth.logout', description: `خروج ${who.email}`, actor: who }); } catch (e) { /* offline */ } }
}

export async function sendPasswordReset(email) {
  await auth.sendPasswordResetEmail(String(email).trim());
}

/* ---------------------- إنشاء أول مدير (First-run) ---------------------- */

/**
 * يُنشئ مستند users/{uid} لأول مدير.
 * مسموح في القواعد فقط إذا كان بريد المستخدم = config/bootstrap.adminEmail
 */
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

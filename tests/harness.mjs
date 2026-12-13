/* تهيئة بيئة الاختبار: Firestore Emulator + نفس طبقة store المستخدمة في التطبيق */
import { initializeApp } from 'firebase/app';
import {
  initializeFirestore, connectFirestoreEmulator, memoryLocalCache,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, orderBy, limit, runTransaction, writeBatch, documentId
} from 'firebase/firestore';
import { createStore, setStore } from '../js/database/store.js';
import { setProfile } from '../js/services/auth.service.js';
import { BACKUP_COLLECTIONS } from '../js/database/schema.js';

export const ADMIN = { id: 'test-admin', name: 'مدير الاختبار', email: 'test@example.com', roleId: 'admin', permissions: [] };

export async function setupDb() {
  const app = initializeApp({ projectId: 'demo-bmas', apiKey: 'test-key' }, `test-${Date.now()}`);
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  connectFirestoreEmulator(db, '127.0.0.1', 8090);
  const store = createStore(db, {
    collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
    query, where, orderBy, limit, runTransaction, writeBatch, documentId
  });
  setStore(store);
  setProfile(ADMIN);
  return store;
}

export async function wipe(store) {
  for (const name of BACKUP_COLLECTIONS) {
    const rows = await store.list(name);
    for (let i = 0; i < rows.length; i += 400) {
      const chunk = rows.slice(i, i + 400);
      await store.batch((b) => chunk.forEach((r) => b.remove(name, r.id)));
    }
  }
}

let passed = 0; let failed = 0; const failures = [];
export function check(name, cond, detail = '') {
  if (cond) { passed += 1; console.log(`  ✓ ${name}`); }
  else { failed += 1; failures.push(`${name} ${detail}`); console.log(`  ✗ ${name} ${detail}`); }
}
export function eq(name, actual, expected, unit = '') {
  check(name, actual === expected, `(المتوقع ${expected}${unit} / الناتج ${actual}${unit})`);
}
export function summary() {
  console.log(`\nالنتيجة: ${passed} ناجح، ${failed} فاشل`);
  if (failed) { console.log('الفاشلة:'); failures.forEach((f) => console.log(' - ' + f)); }
  return failed === 0;
}

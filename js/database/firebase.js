/* =========================================================================
 *  تهيئة Firebase في المتصفح: App + Firestore (تخزين دائم) + Auth
 *  SDK واحد لكل الاستيرادات: Firebase JS 13.5.0 (modular)
 * ========================================================================= */
import { initializeApp } from '../../vendor/firebase-app.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  memoryLocalCache, connectFirestoreEmulator,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  query, where, orderBy, limit, runTransaction, writeBatch, documentId, enableNetwork
} from '../../vendor/firebase-firestore.js';
import {
  getAuth, setPersistence, browserLocalPersistence, inMemoryPersistence,
  connectAuthEmulator, onAuthStateChanged,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  sendPasswordResetEmail, updateProfile
} from '../../vendor/firebase-auth.js';
import { firebaseConfig, firestoreSettings } from '../config/firebase-config.js';
import { createStore, setStore } from './store.js';

let app = null;
let db = null;
let auth = null;
let store = null;
let persistenceMode = 'unknown';

export async function initFirebase() {
  if (store) return { app, db, auth, store, persistenceMode };

  app = initializeApp(firebaseConfig);

  /* التخزين المحلي الدائم: قراءة وكتابة بدون إنترنت + طابور مزامنة */
  try {
    db = initializeFirestore(app, {
      localCache: firestoreSettings.persistence
        ? persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
          cacheSizeBytes: 40 * 1024 * 1024
        })
        : memoryLocalCache()
    });
    persistenceMode = firestoreSettings.persistence ? 'persistent' : 'memory';
  } catch (e) {
    // فشل التخزين الدائم (مثلاً متصفح خاص أو حصة ممتلئة) → نكمل بالذاكرة
    console.warn('تعذّر تفعيل التخزين المحلي الدائم، سيتم استخدام الذاكرة:', e && e.message);
    db = initializeFirestore(app, { localCache: memoryLocalCache() });
    persistenceMode = 'memory-fallback';
  }

  if (firestoreSettings.emulator) {
    const { host, port } = firestoreSettings.emulator;
    connectFirestoreEmulator(db, host || 'localhost', port || 8080);
  }

  auth = getAuth(app);
  try {
    await setPersistence(auth, firebaseSettingsAuthPersistence());
  } catch (e) { /* ignore */ }
  if (firestoreSettings.emulator) {
    connectAuthEmulator(auth, `http://${firestoreSettings.emulator.host || 'localhost'}:${firestoreSettings.emulator.port === 8080 ? 9099 : firestoreSettings.emulator.port}`, { disableWarnings: true });
  }

  store = createStore(db, {
    collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
    query, where, orderBy, limit, runTransaction, writeBatch, documentId
  });
  setStore(store);

  return { app, db, auth, store, persistenceMode };
}

function firebaseSettingsAuthPersistence() {
  try {
    return globalThis.indexedDB ? browserLocalPersistence : inMemoryPersistence;
  } catch (e) {
    return inMemoryPersistence;
  }
}

/** واجهة المصادقة الحديثة — تُمرَّر إلى bindAuth ولا تُستخدم دوال compat */
export const authApi = {
  signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  sendPasswordResetEmail, updateProfile, onAuthStateChanged
};

export function getAuthApi() { return authApi; }

export { onAuthStateChanged, enableNetwork };
export function getAuthInstance() { return auth; }
export function getDb() { return db; }
export function getStoreInstance() { return store; }
export function getPersistenceMode() { return persistenceMode; }

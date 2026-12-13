/* =========================================================================
 *  إعدادات Firebase — مشروع maryam-tower  («إدارة برج مريم»)
 *  ---------------------------------------------------------------------
 *  هذه القيم هي مفتاح الويب العام للمشروع وليست سراً؛ الحماية الفعلية في
 *  firestore.rules. لا تضع أي مفتاح خدمة (service account) في هذا الملف.
 *  SDK: Firebase JS 13.5.0 (modular) — نسخة واحدة لكل الاستيرادات.
 * ========================================================================= */

export const firebaseConfig = {
  apiKey: "AIzaSyCpmEwkr582l_ImiMnIe3JM06UVemJhdPE",
  authDomain: "maryam-tower.firebaseapp.com",
  projectId: "maryam-tower",
  storageBucket: "maryam-tower.firebasestorage.app",
  messagingSenderId: "142695473831",
  appId: "1:142695473831:web:3eb40fc12446b36ab5f182",
  measurementId: "G-RGEEMP06KG"
};

/* إعدادات التشغيل */
export const firestoreSettings = {
  /* تخزين محلي دائم + مزامنة تلقائية عند عودة الاتصال */
  persistence: true,
  synchronizeTabs: true,
  /* محاكي محلي للاختبار فقط: { host: 'localhost', port: 8080 } */
  emulator: null
};

export function isConfigMissing() {
  return !firebaseConfig.projectId || !firebaseConfig.apiKey;
}

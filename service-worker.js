/* =========================================================================
 *  Service Worker — يعمل تحت أي مسار (GitHub Pages subpath) لأن كل المسارات نسبية
 * ========================================================================= */
const CACHE = 'bmas-v1.2.0';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css', './css/variables.css', './css/layout.css', './css/components.css',
  './css/dashboard.css', './css/apartments.css', './css/accounting.css', './css/receipts.css',
  './css/reports.css', './css/responsive.css', './css/print.css',
  './vendor/bootstrap.rtl.min.css', './vendor/bootstrap.bundle.min.js',
  './vendor/bootstrap-icons.css', './vendor/fonts/bootstrap-icons.woff2',
  './vendor/firebase-app.js', './vendor/firebase-firestore.js', './vendor/firebase-auth.js',
  './vendor/chart.umd.min.js', './vendor/xlsx.full.min.js', './vendor/jspdf.umd.min.js',
  './assets/icon.svg',
  './js/app.js', './js/config/config.js', './js/config/firebase-config.js',
  './js/core/router.js', './js/core/state.js', './js/core/ui.js',
  './js/database/firebase.js', './js/database/store.js', './js/database/schema.js',
  './js/services/accounting.service.js', './js/services/audit.service.js', './js/services/auth.service.js',
  './js/services/backup.service.js', './js/services/fee.service.js', './js/services/finance.service.js',
  './js/services/query.service.js', './js/services/settings.service.js', './js/services/units.service.js',
  './js/utils/date.js', './js/utils/dom.js', './js/utils/excel.js', './js/utils/id.js', './js/utils/money.js',
  './js/printing/receipt.js', './js/modules/shared.js',
  './js/modules/dashboard.js', './js/modules/units.js', './js/modules/months.js', './js/modules/payments.js',
  './js/modules/expenses.js', './js/modules/fund.js', './js/modules/elevator.js', './js/modules/projects.js',
  './js/modules/debts.js', './js/modules/receipts.js', './js/modules/reports.js', './js/modules/annual.js',
  './js/modules/settings.js', './js/modules/backup.js', './js/modules/audit.js', './js/modules/onboarding.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS).catch((e) => {
      console.warn('تعذّر تخزين بعض الملفات:', e.message);
    })).then(() => self.skipWaiting())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // طلبات Firebase/Google تمر مباشرة للشبكة (Firestore يدير التخزين والمزامنة بنفسه)
  if (/googleapis|gstatic|firebaseio|cloudfunctions/.test(url.hostname)) return;

  const isAppCode = req.mode === 'navigate' || /\.(js|css|html|json)$/.test(url.pathname);

  // ملفات التطبيق: الشبكة أولاً حتى تصل التحديثات، ثم الكاش عند انقطاع الإنترنت
  if (isAppCode) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((c) => c || caches.match('./index.html')))
    );
    return;
  }

  // بقية الملفات (خطوط، أيقونات): الكاش أولاً
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});

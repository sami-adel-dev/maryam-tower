/* اختبار حالة الإقلاع: خطأ القراءة لا يُعامَل كقاعدة فارغة */
import { createFakeStore } from './fake-store.mjs';
import { setStore } from '../js/database/store.js';
import { readBootState } from '../js/core/boot.js';

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => { if (c) { pass += 1; console.log(`  ✓ ${n}`); } else { fail += 1; console.log(`  ✗ ${n} ${d}`); } };

// أ) قاعدة فارغة فعلاً
let s = createFakeStore(); setStore(s);
let r = await readBootState(s);
ok('قاعدة فارغة → empty', r.state === 'empty' && r.units === 0);

// ب) بيانات موجودة
s = createFakeStore(); setStore(s);
await s.set('units', 'u1', { floor: 1 });
r = await readBootState(s);
ok('بيانات موجودة → ready', r.state === 'ready' && r.units === 1);

// ج) فشل قراءة الخادم بلا كاش → error (لا empty)
s = createFakeStore(); setStore(s); s.failServer = true;
r = await readBootState(s);
ok('فشل القراءة بلا كاش → error وليس empty', r.state === 'error', r.state);

// د) فشل قراءة الخادم مع كاش فيه بيانات → offline-cache
s = createFakeStore(); setStore(s);
await s.set('units', 'u1', { floor: 1 });
await s.set('months', '2026-01', { key: '2026-01' });
s.failServer = true;
r = await readBootState(s);
ok('فشل القراءة مع كاش → offline-cache', r.state === 'offline-cache' && r.units >= 1, r.state);

console.log(`\nالنتيجة: ${pass} ناجح، ${fail} فاشل`);
process.exit(fail ? 1 : 0);

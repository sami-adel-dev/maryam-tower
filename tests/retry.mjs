/* اختبار إعادة المحاولة عند سباق المصادقة + أدوات DOM الآمنة */
import { retryOnPermission, isPermissionError, warmAuthToken } from '../js/core/retry.js';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><body><div id="hint"></div></body>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const { setHTML, setBusy } = await import('../js/utils/dom.js');

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => { if (c) { pass += 1; console.log(`  ✓ ${n}`); } else { fail += 1; console.log(`  ✗ ${n} ${d}`); } };

const permErr = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });

// أ) فشل مرة ثم نجاح
let calls = 0;
let out = await retryOnPermission(async () => { calls += 1; if (calls < 3) throw permErr(); return 'ok'; }, { delays: [0, 1, 1, 1] });
ok('يُعيد المحاولة حتى النجاح', out === 'ok' && calls === 3, `calls=${calls}`);

// ب) خطأ غير متعلق بالصلاحيات لا يُعاد
calls = 0;
let threw = null;
try { await retryOnPermission(async () => { calls += 1; throw new Error('boom'); }, { delays: [0, 1, 1] }); } catch (e) { threw = e; }
ok('خطأ عادي لا يُعاد', calls === 1 && threw && threw.message === 'boom');

// ج) استنفاد المحاولات
calls = 0;
threw = null;
try { await retryOnPermission(async () => { calls += 1; throw permErr(); }, { delays: [0, 1, 1] }); } catch (e) { threw = e; }
ok('عدد المحاولات محدود', calls === 3 && !!threw, `calls=${calls}`);

ok('تمييز خطأ الصلاحيات', isPermissionError(permErr()) && !isPermissionError(new Error('network')));

// د) انتظار رمز المصادقة
const user = { getIdToken: async () => 'tok' };
ok('warmAuthToken ينجح', (await warmAuthToken(user)) === true);
const stuck = { getIdToken: () => new Promise(() => {}) };
ok('warmAuthToken لا يتعلّق', (await warmAuthToken(stuck, 30)) === false);

// هـ) setHTML لا يفشل عند غياب العنصر
ok('setHTML على عنصر موجود', setHTML('#hint', '<b>x</b>') === true && document.getElementById('hint').innerHTML === '<b>x</b>');
ok('setHTML على عنصر غائب لا يرمي', setHTML('#missing', '<b>x</b>') === false);

// و) setBusy يحفظ النص الأصلي
const btn = document.createElement('button');
btn.innerHTML = 'دخول';
setBusy(btn, true, 'جارٍ…');
const busyOk = btn.disabled === true && btn.textContent === 'جارٍ…';
setBusy(btn, false);
ok('setBusy يعيد الزر لحالته', busyOk && btn.disabled === false && btn.innerHTML === 'دخول', btn.innerHTML);

console.log(`\nالنتيجة: ${pass} ناجح، ${fail} فاشل`);
process.exit(fail ? 1 : 0);

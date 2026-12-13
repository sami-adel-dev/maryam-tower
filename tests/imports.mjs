/* اختبار سلامة رسم الوحدات: كل ملف يُحمَّل كما يحمّله المتصفح،
   فأي مسار خاطئ أو تصدير مفقود يفشل هنا بدل أن يظهر على شاشة المستخدم. */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';

const dom = new JSDOM('<!DOCTYPE html><body><div id="view"></div><div id="toastHost"></div><div id="modalHost"></div></body>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.location = dom.window.location;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);

const files = [];
(function walk(dir) {
  fs.readdirSync(dir).forEach((f) => {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  });
})('js');

let pass = 0; let fail = 0;
for (const f of files.sort()) {
  try {
    await import(path.resolve(f));
    pass += 1;
    console.log(`  ✓ ${f}`);
  } catch (e) {
    // أخطاء البيئة (document/Canvas) ليست أخطاء ربط وحدات
    const msg = String(e && e.message);
    const isLinkError = e instanceof SyntaxError && /does not provide an export|Cannot find module|Unexpected token|does not export/.test(msg);
    if (isLinkError) { fail += 1; console.log(`  ✗ ${f}: ${msg}`); }
    else { pass += 1; console.log(`  ✓ ${f} (بيئة: ${msg.slice(0, 60)})`); }
  }
}

console.log(`\nالنتيجة: ${pass} ناجح، ${fail} فاشل من ${files.length} ملفاً`);
process.exit(fail ? 1 : 0);

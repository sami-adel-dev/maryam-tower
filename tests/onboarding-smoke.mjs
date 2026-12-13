/* اختبار انحدار: نموذج الدخول القديم موجود في الصفحة + شاشة الإعداد الأول
   يجب أن يُربط النموذج الظاهر فقط، ويُمنع الإرسال الأصلي، وتُحفظ البيانات مرة واحدة. */
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>
  <div id="authGate" hidden>
    <div id="authCard">
      <form id="setupForm"><input name="email" /><button type="submit" id="decoyBtn">إنشاء الحساب</button></form>
    </div>
  </div>
  <div id="appShell"><main id="view"></main></div>
  <div id="modalHost"></div><div id="toastHost"></div>
  <select id="globalMonth"></select><select id="globalYear"></select>
</body></html>`, { url: 'http://localhost/' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
globalThis.location = dom.window.location;
globalThis.XLSX = { utils: { aoa_to_sheet: () => ({}), book_new: () => ({}), book_append_sheet: () => {}, writeFile: () => {} } };

const { createFakeStore } = await import('./fake-store.mjs');
const { setStore } = await import('../js/database/store.js');
const store = createFakeStore();
setStore(store);
const { setProfile } = await import('../js/services/auth.service.js');
setProfile({ id: 'u', name: 'مدير', roleId: 'admin', roleName: 'مدير النظام', permissions: [], active: true, hasProfile: true });

const onboarding = (await import('../js/modules/onboarding.js')).default;
const { listUnits } = await import('../js/services/units.service.js');
const view = document.getElementById('view');

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => { if (c) { pass += 1; console.log(`  ✓ ${n}`); } else { fail += 1; console.log(`  ✗ ${n} ${d}`); } };

await onboarding(view, {});
const form = view.querySelector('#onboardingForm');
ok('النموذج الظاهر موجود داخل الشاشة', !!form);
ok('لا يوجد تكرار للمعرّف setupForm في الشاشة', view.querySelector('#setupForm') === null);
ok('نموذج الدخول القديم ما زال في الصفحة (شرط الاختبار)', !!document.getElementById('setupForm'));

// إرسال النموذج الظاهر
const ev = new dom.window.Event('submit', { bubbles: true, cancelable: true });
form.dispatchEvent(ev);
await new Promise((r) => setTimeout(r, 400));

ok('تم منع الإرسال الأصلي (preventDefault)', ev.defaultPrevented === true);
const settings = await store.get('settings', 'config');
ok('حُفظت الإعدادات', !!settings && !!settings.buildingName, JSON.stringify(settings && settings.buildingName));
const units1 = await listUnits({ includeArchived: true });
ok('أُنشئت 26 وحدة', units1.length === 26, `عدد=${units1.length}`);

// الضغط مرة ثانية على شاشة جديدة: لا تكرار
const view2 = document.createElement('main');
document.body.appendChild(view2);
await onboarding(view2, {});
const form2 = view2.querySelector('#onboardingForm');
form2.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 400));
const units2 = await listUnits({ includeArchived: true });
ok('الضغط الثاني لا يضاعف الوحدات', units2.length === 26, `عدد=${units2.length}`);

// حالة ثالثة: وحدات موجودة مسبقاً (كما حدث فعلياً) — لا خطأ ولا تكرار ولا بقاء في الشاشة
const { generateUnits } = await import('../js/services/units.service.js');
const view3 = document.createElement('main');
document.body.appendChild(view3);
await onboarding(view3, {});
const before3 = (await listUnits({ includeArchived: true })).length;
const form3 = view3.querySelector('#onboardingForm');
form3.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 400));
const after3 = (await listUnits({ includeArchived: true })).length;
ok('مع وجود وحدات: لا تُنشأ وحدات جديدة', after3 === before3, `قبل=${before3} بعد=${after3}`);
ok('مع وجود وحدات: ينتقل إلى شاشة الشقق', dom.window.location.hash === '#/units', dom.window.location.hash);

console.log(`\nالنتيجة: ${pass} ناجح، ${fail} فاشل`);
process.exit(fail ? 1 : 0);

/* اختبار عرض الشاشات: يُنفِّذ كل شاشة على DOM حقيقي (jsdom) بمتجر وهمي */
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!DOCTYPE html><html dir="rtl"><body>
  <div id="bootScreen"></div><div id="authGate" hidden><div id="authCard"></div></div>
  <div id="appShell" hidden><aside id="sidebar"><nav id="sidebarNav"></nav><span id="appVersion"></span><button id="btnLogout"></button></aside>
  <div id="brandName"></div><div id="brandAddress"></div><div id="userChip"></div><div id="pageTitle"></div>
  <select id="globalMonth"></select><select id="globalYear"></select><span id="syncBadge"></span><button id="btnTheme"></button><button id="btnMenu"></button>
  <main id="view"></main></div><div id="modalHost"></div><div id="toastHost"></div></body></html>`, { url: 'http://localhost/' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
globalThis.Chart = class { constructor() {} destroy() {} };
globalThis.XLSX = { utils: { aoa_to_sheet: () => ({}), book_new: () => ({}), book_append_sheet: () => {}, writeFile: () => {}, sheet_to_json: () => [], sheet_to_csv: () => '' } };

const { createFakeStore } = await import('./fake-store.mjs');
const { setStore } = await import('../js/database/store.js');
const store = createFakeStore();
setStore(store);

const { saveSettings } = await import('../js/services/settings.service.js');
const { generateUnits, listUnits, saveUnit } = await import('../js/services/units.service.js');
const { createMonth, recordPayment, addExpense, createProject, distributeProject } = await import('../js/services/accounting.service.js');
const { setProfile } = await import('../js/services/auth.service.js');
const { state } = await import('../js/core/state.js');
const { toP } = await import('../js/utils/money.js');

const ACTOR = { id: 'smoke', name: 'مدير الاختبار', roleId: 'admin' };
setProfile({ id: 'smoke', name: 'مدير الاختبار', roleId: 'admin', roleName: 'مدير النظام', permissions: [], active: true, hasProfile: true });
state.user = ACTOR;

await saveSettings({ buildingName: 'برج الاختبار', buildingAddress: 'شارع الاختبار', receiptPrefix: 'R' }, ACTOR);
await generateUnits({ floorsCount: 13, unitsPerFloor: 2, actor: ACTOR });
const units = await listUnits();
await saveUnit({ ...units[0], unitNo: '101', status: 'occupied', residentType: 'owner', elevatorUse: true, ownerName: 'أحمد' }, ACTOR);
await saveUnit({ ...units[1], unitNo: '102', status: 'closed', residentType: 'closed', ownerName: 'ورثة' }, ACTOR);
await createMonth({ key: '2026-01', actor: ACTOR });
await recordPayment({ unitId: units[0].id, monthKey: '2026-01', amountP: 17000, method: 'cash', date: '2026-01-10', actor: ACTOR });
await addExpense({ name: 'كهرباء', category: 'electricity', amountP: 30000, date: '2026-01-12', monthKey: '2026-01', actor: ACTOR });
const prj = await createProject({ name: 'مشروع مياه', totalCostP: 3000000, distributionMethod: 'equal', actor: ACTOR });
await distributeProject({ projectId: prj.id, actor: ACTOR });
state.monthKey = '2026-01';

const screens = ['dashboard', 'units', 'months', 'payments', 'expenses', 'fund', 'elevator', 'projects', 'debts', 'receipts', 'reports', 'annual', 'settings', 'backup', 'audit'];
let failed = 0;
for (const name of screens) {
  const view = document.getElementById('view');
  view.innerHTML = '';
  try {
    const mod = await import(`../js/modules/${name}.js`);
    await mod.default(view, {});
    const html = view.innerHTML.length;
    if (html < 100) { console.log(`✗ ${name}: مخرجات فارغة (${html})`); failed += 1; }
    else console.log(`✓ ${name} (${html} حرف)`);
  } catch (e) {
    console.log(`✗ ${name}: ${e.message}`);
    failed += 1;
  }
}
console.log(failed === 0 ? '\nكل الشاشات تُعرض بنجاح' : `\n${failed} شاشة فشلت`);
process.exit(failed === 0 ? 0 : 1);

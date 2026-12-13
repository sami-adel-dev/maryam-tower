/* اختبار الترتيب الموحد: الدور ثم رقم الشقة في كل الشاشات والتقارير */
import { createFakeStore } from './fake-store.mjs';
import { setStore } from '../js/database/store.js';
import { setProfile } from '../js/services/auth.service.js';
import { computeCollectionRows, computeDebts, computeAnnualReport } from '../js/services/query.service.js';
import { listUnits } from '../js/services/units.service.js';
import { compareUnits, sortUnits } from '../js/utils/units-order.js';

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => { if (c) { pass += 1; console.log(`  ✓ ${n}`); } else { fail += 1; console.log(`  ✗ ${n} ${d}`); } };

// وحدات بترتيب عشوائي (كما تصل من Firestore)
const shuffled = [
  { id: 'u9', floor: 8, unitNo: '802', side: 'left', status: 'occupied', residentType: 'owner', elevatorUse: true },
  { id: 'u1', floor: 2, unitNo: '201', side: 'right', status: 'occupied', residentType: 'owner', elevatorUse: false },
  { id: 'u5', floor: 11, unitNo: '1101', side: 'right', status: 'occupied', residentType: 'owner', elevatorUse: true },
  { id: 'u3', floor: 1, unitNo: '102', side: 'left', status: 'occupied', residentType: 'tenant', elevatorUse: true },
  { id: 'u2', floor: 1, unitNo: '101', side: 'right', status: 'occupied', residentType: 'owner', elevatorUse: true },
  { id: 'u7', floor: 10, unitNo: '1002', side: 'left', status: 'occupied', residentType: 'owner', elevatorUse: true },
  { id: 'u6', floor: 10, unitNo: '1001', side: 'right', status: 'occupied', residentType: 'owner', elevatorUse: true },
  { id: 'u4', floor: 3, unitNo: '302', side: 'left', status: 'occupied', residentType: 'owner', elevatorUse: true }
];
const expected = ['101', '102', '201', '302', '802', '1001', '1002', '1101'];

ok('compareUnits يقدّم الدور الأصغر', compareUnits({ floor: 2, unitNo: '201' }, { floor: 10, unitNo: '1001' }) < 0);
ok('naturalCompare: 1001 قبل 1002', compareUnits({ floor: 10, unitNo: '1001' }, { floor: 10, unitNo: '1002' }) < 0);
ok('sortUnits يرتب صحيحاً', sortUnits(shuffled).map((u) => u.unitNo).join(',') === expected.join(','), sortUnits(shuffled).map((u) => u.unitNo).join(','));

// لقطة كاملة للاختبار
const store = createFakeStore();
setStore(store);
setProfile({ id: 't', name: 'مدير', roleId: 'admin', permissions: [], active: true, hasProfile: true });
for (const u of shuffled) await store.set('units', u.id, { ...u, archived: false, residentName: u.residentType === 'tenant' ? 'مستأجر' : 'مالك' });
for (const u of shuffled) {
  await store.set('monthlyCharges', `2026-01__${u.id}`, {
    id: `2026-01__${u.id}`, monthKey: '2026-01', unitId: u.id, unitNo: u.unitNo, floor: u.floor,
    feeP: 17000, paidP: 0, exemptP: 0, status: 'unpaid'
  });
}
const snap = {
  units: await store.list('units'), charges: await store.list('monthlyCharges'),
  payments: [], allocations: [], maintAllocs: [], debts: [], transactions: [], expenses: [],
  projects: [], months: [], receipts: [], receiptItems: [], elevatorMaintenance: []
};

const rows = computeCollectionRows('2026-01', snap);
ok('جدول التحصيل مرتب بالدور والشقة', rows.map((r) => r.unitNo).join(',') === expected.join(','), rows.map((r) => r.unitNo).join(','));

const debts = computeDebts(snap);
ok('شاشة المديونيات مرتبة بالدور افتراضياً', debts.map((r) => r.unitNo).join(',') === expected.join(','), debts.map((r) => r.unitNo).join(','));

const annual = computeAnnualReport(2026, snap);
ok('التقرير السنوي بنفس الترتيب', annual.unitRows.map((r) => r.unitNo).join(',') === expected.join(','), annual.unitRows.map((r) => r.unitNo).join(','));

const units = await listUnits();
ok('شاشة الشقق بنفس الترتيب', units.map((u) => u.unitNo).join(',') === expected.join(','), units.map((u) => u.unitNo).join(','));

console.log(`\nالنتيجة: ${pass} ناجح، ${fail} فاشل`);
process.exit(fail ? 1 : 0);

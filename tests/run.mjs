/* اختبارات القسم 25 — تعمل على محاكي Firestore بنفس كود الخدمات المستخدم في التطبيق */
import { setupDb, wipe, check, eq, summary } from './harness.mjs';
import { saveSettings, getSettings } from '../js/services/settings.service.js';
import { generateUnits, listUnits, saveUnit } from '../js/services/units.service.js';
import { computeUnitFee } from '../js/services/fee.service.js';
import {
  createMonth, recordPayment, cancelPayment, cancelReceipt, addExpense, closeMonth,
  createElevatorMaintenance, markReceiptPrinted, loadUnitDues
} from '../js/services/accounting.service.js';
import {
  loadSnapshot, computeCollectionRows, computeMonthSummary, checkIntegrity,
  computeUnitStatement, computeAnnualReport, computeDashboard
} from '../js/services/query.service.js';
import { exportBackup, restoreBackup } from '../js/services/backup.service.js';

const ACTOR = { id: 'test-admin', name: 'مدير الاختبار' };
const store = await setupDb();
const log = (...a) => console.log(...a);

async function integrity(label) {
  const snap = await loadSnapshot();
  const r = checkIntegrity(snap);
  check(`سلامة الأرصدة بعد ${label}`, r.ok, r.issues.map((i) => i.message).join(' | '));
  return r;
}

await wipe(store);
await saveSettings({ buildingName: 'برج الاختبار', buildingAddress: 'شارع الاختبار', receiptPrefix: 'R' }, ACTOR);
await generateUnits({ floorsCount: 13, unitsPerFloor: 2, actor: ACTOR });
let units = await listUnits();
eq('عدد الوحدات المولدة', units.length, 26);

// بيانات اختبار (بيانات اختبار فقط — لا تُشحن مع النظام)
const setup = [
  { i: 0, unitNo: '101', status: 'occupied', residentType: 'owner', elevatorUse: true, ownerName: 'أحمد مالك', phone1: '0100' },
  { i: 1, unitNo: '102', status: 'occupied', residentType: 'owner', elevatorUse: false, ownerName: 'بهاء مالك', phone1: '0101' },
  { i: 2, unitNo: '201', status: 'occupied', residentType: 'tenant', elevatorUse: true, ownerName: 'توفيق مالك', tenantName: 'سامي مستأجر', phone1: '0102' },
  { i: 3, unitNo: '202', status: 'closed', residentType: 'closed', elevatorUse: false, ownerName: 'ورثة محمد', phone1: '0103' }
];
for (const s of setup) {
  const u = units[s.i];
  await saveUnit({ ...u, ...s, id: u.id, floor: u.floor, side: u.side }, ACTOR);
}
units = await listUnits();
for (let i = 4; i < units.length; i += 1) {
  const u = units[i];
  await saveUnit({ ...u, unitNo: `${u.floor}${u.side === 'right' ? '1' : '2'}`, status: 'occupied', residentType: 'owner', elevatorUse: true, ownerName: `مالك ${i + 1}` }, ACTOR);
}
units = await listUnits();

log('\n— اختبار محرك الرسوم (الحالات الأربع) —');
const settings = await getSettings({ force: true });
const feeOf = (u) => computeUnitFee(u, settings);
eq('مالك يستخدم الأسانسير', feeOf(units[0]).feeP, 17000);
eq('مالك لا يستخدم الأسانسير', feeOf(units[1]).feeP, 15000);
eq('مستأجر', feeOf(units[2]).feeP, 22000);
eq('شقة مغلقة', feeOf(units[3]).feeP, 7500);
check('الوحدة المغلقة تُحمَّل على المالك', feeOf(units[3]).category === 'closed');

log('\n— إنشاء شهر يناير 2026 —');
const jan = await createMonth({ key: '2026-01', actor: ACTOR });
eq('عدد المستحقات المنشأة', jan.created, 26);
eq('إجمالي الرسوم', jan.month.totalFeeP, (23 * 170 + 150 + 220 + 75) * 100);
await integrity('إنشاء الشهر');

log('\n— دفع كامل / جزئي / لم يدفع —');
const pay1 = await recordPayment({ unitId: units[0].id, monthKey: '2026-01', amountP: 17000, method: 'cash', date: '2026-01-10', actor: ACTOR });
eq('إيصال الدفع الكامل', pay1.receipt.receiptNo, 'R-00001');
eq('مبلغ الدفعة', pay1.payment.amountP, 17000);
const pay2 = await recordPayment({ unitId: units[1].id, monthKey: '2026-01', amountP: 5000, method: 'instapay', date: '2026-01-12', actor: ACTOR });
eq('إيصال الدفع الجزئي', pay2.receipt.receiptNo, 'R-00002');
await integrity('تسجيل الدفعات');

let snap = await loadSnapshot();
let rows = computeCollectionRows('2026-01', snap);
const row = (u) => rows.find((r) => r.unitId === u.id);
eq('حالة الوحدة المدفوعة', row(units[0]).status, 'paid');
eq('متبقي الوحدة المدفوعة', row(units[0]).remainingP, 0);
eq('حالة الدفع الجزئي', row(units[1]).status, 'partial');
eq('متبقي الدفع الجزئي', row(units[1]).remainingP, 10000);
eq('حالة عدم الدفع', row(units[4]).status, 'unpaid');
eq('متبقي عدم الدفع', row(units[4]).remainingP, 17000);
eq('رصيد الصندوق بعد الدفعتين', computeMonthSummary('2026-01', snap).closingP, 22000);

log('\n— دين سابق وترحيله —');
const feb = await createMonth({ key: '2026-02', actor: ACTOR });
eq('رصيد افتتاح فبراير = إغلاق يناير', feb.month.openingBalanceP, 22000);
snap = await loadSnapshot();
const febRows = computeCollectionRows('2026-02', snap);
const febRow = (u) => febRows.find((r) => r.unitId === u.id);
eq('الدين السابق لشهر فبراير', febRow(units[1]).previousDebtP, 10000);
eq('إجمالي المطلوب في فبراير', febRow(units[1]).totalDueP, 25000);
eq('لا تكرار للدين (لا يوجد مستحق جديد)', febRow(units[1]).feeP, 15000);
await integrity('إنشاء فبراير');

log('\n— دين صيانة الأسانسير وتوزيع التكلفة —');
const elev = await createElevatorMaintenance({
  description: 'تغيير موتور الأسانسير', workType: 'motor', totalCostP: 1000000,
  date: '2026-02-05', vendor: 'شركة الأسانسير', distributionMethod: 'equal',
  beneficiaries: units.filter((u) => u.id !== units[10].id).map((u) => u.id),
  closedUnitPolicy: 'deferred', exemptUnits: [units[10].id], actor: ACTOR
});
const shares = elev.allocations.map((a) => a.amountP);
eq('مجموع الحصص = التكلفة بالضبط', shares.reduce((a, b) => a + b, 0), 1000000);
check('التوزيع بالتقريب الأكبر باقي (فرق أقصى قرش)', Math.max(...shares) - Math.min(...shares) <= 1);
eq('عدد الوحدات المستفيدة', elev.allocations.length, 26);
const closedAlloc = elev.allocations.find((a) => a.unitId === units[3].id);
eq('الوحدة المغلقة: دين مؤجل', closedAlloc.status, 'deferred');
eq('الوحدة المعفاة', elev.allocations.find((a) => a.unitId === units[10].id).status, 'exempt');
await integrity('توزيع مشروع الأسانسير');

const alloc4 = elev.allocations.find((a) => a.unitId === units[4].id);
const elevShareUnit1 = alloc4.amountP;
await recordPayment({
  unitId: units[4].id, monthKey: '2026-02', amountP: elevShareUnit1, method: 'cash', date: '2026-02-06',
  items: [{ kind: 'maintenance', refId: alloc4.id, amountP: elevShareUnit1 }], actor: ACTOR
});
snap = await loadSnapshot();
const st4 = computeUnitStatement(units[4].id, snap);
eq('سداد حصة الأسانسير', st4.maintRows[0].paidP, elevShareUnit1);
await integrity('سداد حصة مشروع');

log('\n— المصروفات —');
const beforeExp = computeMonthSummary('2026-02', snap).closingP;
await addExpense({ name: 'فاتورة كهرباء', category: 'electricity', amountP: 30000, date: '2026-02-10', actor: ACTOR });
snap = await loadSnapshot();
eq('خصم المصروف من الصندوق', computeMonthSummary('2026-02', snap).closingP, beforeExp - 30000);
await integrity('تسجيل مصروف');

log('\n— إغلاق الشهر وفتح شهر جديد وترحيل الرصيد —');
const closedFeb = await closeMonth({ key: '2026-02', actor: ACTOR });
eq('حالة الشهر بعد الإغلاق', closedFeb.status, 'closed');
const febClose = computeMonthSummary('2026-02', await loadSnapshot()).closingP;
const mar = await createMonth({ key: '2026-03', actor: ACTOR });
eq('رصيد افتتاح مارس = إغلاق فبراير', mar.month.openingBalanceP, febClose);

log('\n— تعديل الرسوم —');
await saveSettings({ fees: { owner_elevator: 200, owner_no_elevator: 150, tenant: 220, closed: 75 } }, ACTOR);
await createMonth({ key: '2026-04', actor: ACTOR });
const snapAfterFee = await loadSnapshot();
eq('يناير لم يتأثر بتغيير الرسوم', snapAfterFee.charges.find((c) => c.monthKey === '2026-01' && c.unitId === units[0].id).feeP, 17000);
eq('مارس (منشأ قبل التغيير) لم يتأثر', snapAfterFee.charges.find((c) => c.monthKey === '2026-03' && c.unitId === units[0].id).feeP, 17000);
eq('أبريل (منشأ بعد التغيير) يأخذ الرسوم الجديدة', snapAfterFee.charges.find((c) => c.monthKey === '2026-04' && c.unitId === units[0].id).feeP, 20000);
const janRowsAgain = computeCollectionRows('2026-01', snapAfterFee);
eq('الرجوع لشهر سابق يعرض رسومه القديمة', janRowsAgain.find((r) => r.unitId === units[0].id).feeP, 17000);

log('\n— الإيصال: إعادة طباعة وإلغاء —');
const r1 = await markReceiptPrinted({ receiptId: pay1.receipt.id, actor: ACTOR });
eq('عدد مرات الطباعة', r1.reprintCount, 1);
const r2 = await markReceiptPrinted({ receiptId: pay1.receipt.id, actor: ACTOR });
eq('إعادة الطباعة لا تنشئ حركة مالية', computeMonthSummary('2026-01', await loadSnapshot()).closingP, 22000);
eq('عدد مرات إعادة الطباعة', r2.reprintCount, 2);
const allBalanceBefore = (await loadSnapshot()).transactions.reduce((a, x) => a + (x.type === 'expense' ? -x.amountP : x.amountP), 0);
await cancelReceipt({ receiptId: pay1.receipt.id, reason: 'خطأ في المبلغ', actor: ACTOR });
snap = await loadSnapshot();
const allBalanceAfter = snap.transactions.reduce((a, x) => a + (x.type === 'expense' ? -x.amountP : x.amountP), 0);
eq('حركة عكسية في الصندوق', allBalanceAfter, allBalanceBefore - 17000);
check('الحركة العكسية مسجلة كمصروف', snap.transactions.some((x) => x.source === 'payment_reversal' && x.amountP === 17000));
eq('المستحق عاد غير مدفوع', snap.charges.find((c) => c.id === pay1.payment.receiptId || (c.monthKey === '2026-01' && c.unitId === units[0].id)).status, 'unpaid');
eq('الإيصال ملغى', snap.payments.find((p) => p.id === pay1.payment.id).status, 'cancelled');
const st1 = computeUnitStatement(units[0].id, snap);
eq('كشف الوحدة بعد الإلغاء', st1.chargeRows[0].remainingP, 17000);
await integrity('إلغاء الإيصال');

log('\n— النسخ الاحتياطي والاستعادة —');
const backup = await exportBackup();
const counts = backup.meta.counts;
check('النسخة تحتوي الدفعات', counts.payments > 0 && counts.receipts > 0, JSON.stringify(counts));
const beforeRestore = await loadSnapshot();
await wipe(store);
const empty = await loadSnapshot();
eq('قاعدة فارغة بعد المسح', empty.units.length, 0);
const report = await restoreBackup(backup, { mode: 'merge', actor: ACTOR });
check('تمت الاستعادة', report.added > 0, JSON.stringify(report));
const afterRestore = await loadSnapshot();
eq('عدد الوحدات بعد الاستعادة', afterRestore.units.length, beforeRestore.units.length);
eq('عدد المستحقات بعد الاستعادة', afterRestore.charges.length, beforeRestore.charges.length);
eq('عدد الدفعات بعد الاستعادة', afterRestore.payments.length, beforeRestore.payments.length);
eq('رصيد الصندوق نفسه', (await loadSnapshot()).transactions.reduce((a, t) => a + (t.type === 'expense' ? -t.amountP : t.amountP), 0),
  beforeRestore.transactions.reduce((a, t) => a + (t.type === 'expense' ? -t.amountP : t.amountP), 0));
await integrity('الاستعادة');

log('\n— التقرير السنوي —');
const annual = computeAnnualReport(2026, await loadSnapshot());
eq('عدد أشهر التقرير', annual.months.length, 12);
eq('عدد صفوف الوحدات', annual.unitRows.length, 26);

process.exit(summary() ? 0 : 1);

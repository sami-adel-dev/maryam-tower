/* =========================================================================
 *  قراءة البيانات وبناء نماذج العرض (لا تعديل ولا كتابة هنا)
 *  كل المبالغ تُحسب من الحركات الفعلية، وليس من قيم الإعدادات الحالية.
 * ========================================================================= */
import { getStore } from '../database/store.js';
import { COLLECTIONS as C } from '../config/config.js';
import * as F from './finance.service.js';
import { unitLabel } from './units.service.js';
import { compareUnits, sortUnits } from '../utils/units-order.js';
import { parseMonthKey, monthLabel, monthsOfYear, currentMonthKey } from '../utils/date.js';

/** تحميل لقطة كاملة من البيانات (حجم العقار صغير: عشرات الوحدات) */
export async function loadSnapshot() {
  const store = getStore();
  const [units, charges, payments, allocations, maintAllocs, debts, transactions, expenses,
    projects, months, receipts, receiptItems, elevatorMaintenance] = await Promise.all([
    store.list(C.units),
    store.list(C.monthlyCharges),
    store.list(C.payments),
    store.list(C.paymentAllocations),
    store.list(C.maintenanceAllocations),
    store.list(C.deferredDebts),
    store.list(C.fundTransactions),
    store.list(C.expenses),
    store.list(C.maintenanceProjects),
    store.list(C.months),
    store.list(C.receipts),
    store.list(C.receiptItems),
    store.list(C.elevatorMaintenance)
  ]);
  return { units, charges, payments, allocations, maintAllocs, debts, transactions, expenses,
    projects, months, receipts, receiptItems, elevatorMaintenance };
}

export function monthStart(key) { return `${key}-01`; }

export function lastDayOfMonth(key) {
  const { year, month } = parseMonthKey(key);
  const d = new Date(year, month, 0);
  return `${key}-${String(d.getDate()).padStart(2, '0')}`;
}

function inMonth(dateStr, key) {
  return String(dateStr || '').slice(0, 7) === key;
}

/** خريطة الدفعات السارية فقط (الملغاة لا تُحسب) */
function activePaymentMap(snap) {
  const map = new Map();
  snap.payments.forEach((p) => { if (p.status !== 'cancelled') map.set(p.id, p); });
  return map;
}

/** هل الدفعة التي أنشأت هذا التخصيص سارية وتاريخها قبل/في حد معين */
function allocDate(alloc, payMap) {
  const p = payMap.get(alloc.paymentId);
  return p ? p.date : null;
}

/**
 * صفوف جدول التحصيل لشهر: الرسوم المجمدة + المتأخرات قبل الشهر + مدفوعات الشهر.
 */
export function computeCollectionRows(key, snap) {
  const payMap = activePaymentMap(snap);
  const units = sortUnits(snap.units.filter((u) => !u.archived));
  const start = monthStart(key);
  const end = lastDayOfMonth(key);

  const chargesByUnit = new Map();
  snap.charges.forEach((c) => {
    if (!chargesByUnit.has(c.unitId)) chargesByUnit.set(c.unitId, []);
    chargesByUnit.get(c.unitId).push(c);
  });

  const allocsByUnit = new Map();
  snap.allocations.forEach((a) => {
    const d = allocDate(a, payMap);
    if (!d) return;
    if (!allocsByUnit.has(a.unitId)) allocsByUnit.set(a.unitId, []);
    allocsByUnit.get(a.unitId).push({ ...a, payDate: d });
  });

  const maintByUnit = new Map();
  snap.maintAllocs.forEach((a) => {
    if (!maintByUnit.has(a.unitId)) maintByUnit.set(a.unitId, []);
    maintByUnit.get(a.unitId).push(a);
  });

  const debtByUnit = new Map();
  snap.debts.forEach((d) => {
    if (!debtByUnit.has(d.unitId)) debtByUnit.set(d.unitId, []);
    debtByUnit.get(d.unitId).push(d);
  });

  return units.map((unit) => {
    const charges = chargesByUnit.get(unit.id) || [];
    const charge = charges.find((c) => c.monthKey === key) || null;
    const allocs = allocsByUnit.get(unit.id) || [];

    // مدفوعات هذا الشهر (على أي بند)
    const paidP = allocs.filter((a) => inMonth(a.payDate, key)).reduce((s, a) => s + a.amountP, 0);
    const lastPayment = allocs.filter((a) => inMonth(a.payDate, key)).sort((a, b) => String(b.payDate).localeCompare(String(a.payDate)))[0];
    const lastPayDoc = lastPayment ? payMap.get(lastPayment.paymentId) : null;

    // المتأخرات قبل بداية الشهر
    let previousDebtP = 0;
    charges.filter((c) => c.monthKey < key).forEach((c) => {
      if (c.status === 'exempt' || c.status === 'deferred') return;
      const paidBefore = allocs.filter((a) => a.refId === c.id && a.payDate < start).reduce((s, a) => s + a.amountP, 0);
      previousDebtP += Math.max(0, c.feeP - paidBefore - (c.exemptP || 0));
    });
    (maintByUnit.get(unit.id) || []).forEach((a) => {
      if (a.status === 'exempt' || a.status === 'deferred') return;
      if (String(a.createdAt || '').slice(0, 10) >= start) return;
      const paidBefore = allocs.filter((x) => x.refId === a.id && x.payDate < start).reduce((s, x) => s + x.amountP, 0);
      previousDebtP += Math.max(0, a.amountP - paidBefore);
    });
    (debtByUnit.get(unit.id) || []).forEach((d) => {
      if (d.status !== 'due' && d.status !== 'paid') return;
      const ref = d.activatedAt || d.createdAt;
      if (String(ref || '').slice(0, 10) >= start) return;
      const paidBefore = allocs.filter((x) => x.refId === d.id && x.payDate < start).reduce((s, x) => s + x.amountP, 0);
      previousDebtP += Math.max(0, d.amountP - paidBefore);
    });

    const feeP = charge ? charge.feeP : 0;
    const totalDueP = feeP + previousDebtP;
    const remainingP = Math.max(0, totalDueP - paidP);
    let status = charge ? charge.status : 'unpaid';
    if (charge && (charge.status === 'exempt' || charge.status === 'deferred')) status = charge.status;
    else if (totalDueP <= 0) status = 'paid';
    else if (paidP >= totalDueP) status = 'paid';
    else if (paidP > 0) status = 'partial';

    return {
      unitId: unit.id, unit, charge, unitNo: unitLabel(unit), floor: unit.floor,
      residentName: unit.residentName || '', residentType: unit.residentType,
      feeP, previousDebtP, totalDueP, paidP, remainingP, status,
      method: lastPayDoc ? lastPayDoc.method : null,
      chargeId: charge ? charge.id : null
    };
  });
}

/** ملخص الشهر */
export function computeMonthSummary(key, snap) {
  const rows = computeCollectionRows(key, snap);
  const fund = F.monthFundSummary({ transactions: snap.transactions, monthKey: key });
  const dueP = rows.reduce((a, r) => a + r.feeP, 0);
  const prevDebtP = rows.reduce((a, r) => a + r.previousDebtP, 0);
  const collectedP = rows.reduce((a, r) => a + r.paidP, 0);
  const remainingP = rows.reduce((a, r) => a + r.remainingP, 0);
  return {
    key, label: monthLabel(key), rows, dueP, prevDebtP, collectedP, remainingP,
    totalRequiredP: dueP + prevDebtP,
    rate: F.collectionRate(collectedP, dueP + prevDebtP),
    ...fund
  };
}

/* ------------------------------ لوحة التحكم ----------------------------- */

export function computeDashboard(key, snap) {
  const summary = computeMonthSummary(key, snap);
  const rows = summary.rows;
  const activeUnits = snap.units.filter((u) => !u.archived);
  const monthExpenses = snap.expenses.filter((e) => e.status !== 'cancelled' && e.monthKey === key);
  const expensesP = monthExpenses.reduce((a, e) => a + e.amountP, 0);
  const allBalanceP = F.fundBalance(snap.transactions);

  const maintOutstandingP = snap.maintAllocs
    .filter((a) => a.status !== 'exempt')
    .reduce((a, x) => a + F.maintOutstanding(x), 0);
  const deferredP = snap.debts.filter((d) => d.status === 'deferred').reduce((a, d) => a + (d.amountP - d.paidP), 0);
  const priorDebtP = rows.reduce((a, r) => a + r.previousDebtP, 0);

  const payments = snap.payments.filter((p) => p.status !== 'cancelled');
  const receipts = snap.receipts || [];

  return {
    key, label: monthLabel(key),
    totalUnits: activeUnits.length,
    occupied: activeUnits.filter((u) => u.status === 'occupied').length,
    closed: activeUnits.filter((u) => u.status === 'closed').length,
    finishing: activeUnits.filter((u) => u.status === 'finishing').length,
    unsold: activeUnits.filter((u) => u.status === 'unsold').length,
    unset: activeUnits.filter((u) => !u.status || u.status === 'unset').length,
    owners: activeUnits.filter((u) => u.residentType === 'owner').length,
    tenants: activeUnits.filter((u) => u.residentType === 'tenant').length,
    monthlyDueP: summary.dueP,
    collectedP: summary.collectedP,
    remainingP: summary.remainingP,
    previousDebtsP: priorDebtP,
    maintenanceDebtsP: maintOutstandingP,
    deferredP,
    expensesP,
    fundBalanceP: allBalanceP,
    openingP: summary.openingP,
    closingP: summary.closingP,
    rate: summary.rate,
    paidCount: rows.filter((r) => r.status === 'paid').length,
    partialCount: rows.filter((r) => r.status === 'partial').length,
    unpaidCount: rows.filter((r) => r.status === 'unpaid').length,
    exemptCount: rows.filter((r) => r.status === 'exempt').length,
    deferredCount: rows.filter((r) => r.status === 'deferred').length,
    recentPayments: payments.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6),
    recentExpenses: snap.expenses.filter((e) => e.status !== 'cancelled')
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6),
    recentReceipts: receipts.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6)
  };
}

/* ------------------------------- الصندوق -------------------------------- */

export function computeFund(key, snap) {
  const summary = F.monthFundSummary({ transactions: snap.transactions, monthKey: key });
  const monthTx = snap.transactions.filter((t) => t.monthKey === key);
  const bySource = {};
  const byMethod = {};
  monthTx.filter((t) => t.type === 'income').forEach((t) => {
    bySource[t.source || 'other'] = (bySource[t.source || 'other'] || 0) + t.amountP;
  });
  const payMap = new Map(snap.payments.map((p) => [p.id, p]));
  snap.payments.filter((p) => p.status !== 'cancelled' && p.monthKey === key).forEach((p) => {
    byMethod[p.method] = (byMethod[p.method] || 0) + p.amountP;
  });
  const byCategory = {};
  snap.expenses.filter((e) => e.status !== 'cancelled' && e.monthKey === key).forEach((e) => {
    byCategory[e.category] = (byCategory[e.category] || 0) + e.amountP;
  });
  return {
    ...summary, bySource, byMethod, byCategory,
    allBalanceP: F.fundBalance(snap.transactions),
    transactions: monthTx.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    paymentMap: payMap
  };
}

/* --------------------------- كشف حساب الوحدة ---------------------------- */

export function computeUnitStatement(unitId, snap) {
  const unit = snap.units.find((u) => u.id === unitId);
  if (!unit) return null;
  const payMap = activePaymentMap(snap);
  const charges = snap.charges.filter((c) => c.unitId === unitId)
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const allocs = snap.allocations.filter((a) => a.unitId === unitId && payMap.has(a.paymentId));
  const payments = snap.payments.filter((p) => p.unitId === unitId)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const maint = snap.maintAllocs.filter((a) => a.unitId === unitId);
  const debts = snap.debts.filter((d) => d.unitId === unitId);
  const projects = new Map(snap.projects.map((p) => [p.id, p]));

  const chargeRows = charges.map((c) => {
    const paidP = allocs.filter((a) => a.kind === 'monthly' && a.refId === c.id).reduce((s, a) => s + a.amountP, 0);
    return {
      monthKey: c.monthKey, feeP: c.feeP, paidP, exemptP: c.exemptP || 0,
      remainingP: Math.max(0, c.feeP - paidP - (c.exemptP || 0)), status: c.status, chargeId: c.id
    };
  });

  const maintRows = maint.map((a) => ({
    projectName: (projects.get(a.projectId) || {}).name || '-', amountP: a.amountP,
    paidP: a.paidP, status: a.status, policy: a.policy, id: a.id
  }));

  const totalFeeP = chargeRows.reduce((s, r) => s + r.feeP, 0);
  const totalPaidP = payments.filter((p) => p.status !== 'cancelled').reduce((s, p) => s + p.amountP, 0);
  const chargeOutstandingP = chargeRows.reduce((s, r) => s + r.remainingP, 0);
  const maintOutstandingP = maintRows.reduce((s, r) => s + (r.status === 'exempt' || r.status === 'deferred' ? 0 : Math.max(0, r.amountP - r.paidP)), 0);
  const deferredP = debts.filter((d) => d.status === 'deferred').reduce((s, d) => s + (d.amountP - d.paidP), 0);
  const dueDebtsP = debts.filter((d) => d.status === 'due').reduce((s, d) => s + (d.amountP - d.paidP), 0);

  return {
    unit, chargeRows, payments, maintRows, debts,
    receipts: (snap.receipts || []).filter((r) => r.unitId === unitId).sort((a, b) => String(b.date).localeCompare(String(a.date))),
    totalFeeP, totalPaidP,
    totalOutstandingP: chargeOutstandingP + maintOutstandingP + dueDebtsP,
    deferredP
  };
}

/* --------------------------- التقارير الشهرية --------------------------- */

export function computeMonthlyReport(key, snap) {
  const summary = computeMonthSummary(key, snap);
  const expenses = snap.expenses.filter((e) => e.status !== 'cancelled' && e.monthKey === key);
  const projects = snap.projects.filter((p) => p.status === 'distributed');
  const projectRows = projects.map((p) => {
    const allocs = snap.maintAllocs.filter((a) => a.projectId === p.id);
    const dueP = allocs.filter((a) => a.status !== 'exempt').reduce((s, a) => s + a.amountP, 0);
    const collectedP = allocs.reduce((s, a) => s + (a.paidP || 0), 0);
    return { name: p.name, totalCostP: p.totalCostP, dueP, collectedP, remainingP: Math.max(0, dueP - collectedP), status: p.status };
  });
  return {
    ...summary,
    expenses,
    expensesP: expenses.reduce((a, e) => a + e.amountP, 0),
    projectRows,
    unitsCount: summary.rows.length,
    owners: summary.rows.filter((r) => r.residentType === 'owner').length,
    tenants: summary.rows.filter((r) => r.residentType === 'tenant').length,
    closed: summary.rows.filter((r) => r.unit.status === 'closed').length
  };
}

/* --------------------------- التقرير السنوي ----------------------------- */

export function computeAnnualReport(year, snap) {
  const months = monthsOfYear(year);
  const payMap = activePaymentMap(snap);
  const units = sortUnits(snap.units.filter((u) => !u.archived));

  const paidByUnitMonth = new Map();
  snap.allocations.forEach((a) => {
    const p = payMap.get(a.paymentId);
    if (!p) return;
    const k = `${a.unitId}|${String(p.date).slice(0, 7)}`;
    paidByUnitMonth.set(k, (paidByUnitMonth.get(k) || 0) + a.amountP);
  });

  const unitRows = units.map((u) => {
    const cells = months.map((m) => paidByUnitMonth.get(`${u.id}|${m}`) || 0);
    return { unit: u, unitNo: unitLabel(u), residentName: u.residentName, cells, totalP: cells.reduce((a, b) => a + b, 0) };
  });

  const monthRows = months.map((m) => {
    const fund = F.monthFundSummary({ transactions: snap.transactions, monthKey: m });
    const charges = snap.charges.filter((c) => c.monthKey === m);
    const dueP = charges.reduce((a, c) => a + c.feeP, 0);
    const collectedP = snap.payments.filter((p) => p.status !== 'cancelled' && p.monthKey === m).reduce((a, p) => a + p.amountP, 0);
    const expensesP = snap.expenses.filter((e) => e.status !== 'cancelled' && e.monthKey === m).reduce((a, e) => a + e.amountP, 0);
    const exists = snap.months.some((x) => x.key === m) || dueP > 0 || fund.incomeP > 0 || fund.expenseP > 0;
    return { monthKey: m, label: monthLabel(m), exists, openingP: fund.openingP, dueP, collectedP, expensesP, closingP: fund.closingP };
  });

  return { year, months, unitRows, monthRows };
}

/* ------------------------------ المديونيات ------------------------------ */

export function computeDebts(snap) {
  const units = snap.units.filter((u) => !u.archived);
  const payMap = activePaymentMap(snap);
  const rows = units.map((unit) => {
    const charges = snap.charges.filter((c) => c.unitId === unit.id && c.status !== 'exempt');
    const monthlyDueP = charges.reduce((a, c) => {
      const paid = snap.allocations.filter((x) => x.kind === 'monthly' && x.refId === c.id && payMap.has(x.paymentId)).reduce((s, x) => s + x.amountP, 0);
      return a + Math.max(0, c.feeP - paid - (c.exemptP || 0));
    }, 0);
    const maint = snap.maintAllocs.filter((a) => a.unitId === unit.id);
    const maintDueP = maint.filter((a) => a.status !== 'exempt' && a.status !== 'deferred').reduce((s, a) => s + F.maintOutstanding(a), 0);
    const debts = snap.debts.filter((d) => d.unitId === unit.id);
    const deferredP = debts.filter((d) => d.status === 'deferred').reduce((s, d) => s + (d.amountP - d.paidP), 0);
    const dueDebtsP = debts.filter((d) => d.status === 'due').reduce((s, d) => s + (d.amountP - d.paidP), 0);
    return {
      unit, unitNo: unitLabel(unit), residentName: unit.residentName,
      monthlyDueP, maintDueP, dueDebtsP, deferredP,
      totalDueP: monthlyDueP + maintDueP + dueDebtsP,
      totalWithDeferredP: monthlyDueP + maintDueP + dueDebtsP + deferredP,
      monthsLate: charges.filter((c) => c.feeP - c.paidP - (c.exemptP || 0) > 0).length
    };
  });
  // الترتيب الافتراضي: الدور ثم رقم الشقة (نفس ترتيب بقية الشاشات)
  return rows.sort((a, b) => compareUnits(a.unit, b.unit));
}

/* --------------------------- فحص سلامة الأرصدة -------------------------- */

export function checkIntegrity(snap) {
  const issues = [];
  const ledgerP = F.fundBalance(snap.transactions);
  const incomeP = snap.transactions.filter((t) => t.type === 'income').reduce((a, t) => a + t.amountP, 0);
  const expenseP = snap.transactions.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amountP, 0);

  if (ledgerP !== incomeP - expenseP) {
    issues.push({ type: 'fund', message: 'رصيد الصندوق لا يساوي مجموع الحركات' });
  }

  // كل تخصيص يجب أن يكون له دفعة سارية أو ملغاة معروفة
  const payIds = new Set(snap.payments.map((p) => p.id));
  const orphanAllocs = snap.allocations.filter((a) => !payIds.has(a.paymentId));
  if (orphanAllocs.length) issues.push({ type: 'allocations', message: `${orphanAllocs.length} تخصيص بلا دفعة` });

  // مجموع التخصيصات السارية على المستحقات = paidP المخزّن
  const activePays = new Set(snap.payments.filter((p) => p.status !== 'cancelled').map((p) => p.id));
  snap.charges.forEach((c) => {
    const paid = snap.allocations
      .filter((a) => a.kind === 'monthly' && a.refId === c.id && activePays.has(a.paymentId))
      .reduce((s, a) => s + a.amountP, 0);
    if (paid !== c.paidP) {
      issues.push({ type: 'charge', message: `مستحق ${c.unitNo} ${c.monthKey}: paidP=${c.paidP} والتخصيصات=${paid}` });
    }
  });

  // سلسلة الشهور
  snap.months.forEach((m) => {
    const s = F.monthFundSummary({ transactions: snap.transactions, monthKey: m.key });
    if (Number.isInteger(m.openingBalanceP) && m.openingBalanceP !== s.openingP) {
      issues.push({ type: 'month', message: `رصيد بداية ${m.key} المسجل ${m.openingBalanceP} والمحسوب ${s.openingP}` });
    }
    if (m.status === 'closed' && Number.isInteger(m.closingBalanceP) && m.closingBalanceP !== s.closingP) {
      issues.push({ type: 'month', message: `رصيد نهاية ${m.key} المسجل ${m.closingBalanceP} والمحسوب ${s.closingP}` });
    }
  });

  return { ok: issues.length === 0, ledgerP, incomeP, expenseP, issues };
}

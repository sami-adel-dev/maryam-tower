/* =========================================================================
 *  الحسابات المالية البحتة (بدون قاعدة بيانات)
 *  ---------------------------------------------------------------------
 *  كل قاعدة حسابية في النظام موجودة هنا مرة واحدة فقط:
 *  حالة السداد، المتأخرات، أرصدة الشهر، رصيد الصندوق، نسب التحصيل،
 *  أوزان توزيع تكاليف المشروعات.
 * ========================================================================= */
import { pct, sum } from '../utils/money.js';
import { parseMonthKey } from '../utils/date.js';

/* ------------------------------ المستحقات ------------------------------- */

export function chargePaid(c) { return Math.round(Number(c.paidP) || 0); }
export function chargeExempt(c) { return Math.round(Number(c.exemptP) || 0); }
export function chargeFee(c) { return Math.round(Number(c.feeP) || 0); }

/** المتبقي على مستحق شهري (لا يقل عن صفر) */
export function chargeOutstanding(c) {
  if (!c) return 0;
  if (c.status === 'exempt' || c.status === 'deferred') return 0;
  return Math.max(0, chargeFee(c) - chargePaid(c) - chargeExempt(c));
}

/** حالة السداد المحسوبة من الأرقام (وليس من حقل مخزّن) */
export function chargeStatusOf(c) {
  if (!c) return 'unpaid';
  if (c.status === 'exempt') return 'exempt';
  if (c.status === 'deferred') return 'deferred';
  const fee = chargeFee(c);
  const paid = chargePaid(c);
  const exempt = chargeExempt(c);
  if (fee <= 0) return 'paid';
  if (paid + exempt >= fee) return 'paid';
  if (paid > 0 || exempt > 0) return 'partial';
  return 'unpaid';
}

export function maintOutstanding(a) {
  if (!a) return 0;
  if (a.status === 'exempt' || a.status === 'deferred') return 0;
  return Math.max(0, Math.round(Number(a.amountP) || 0) - Math.round(Number(a.paidP) || 0));
}

export function debtOutstanding(d) {
  if (!d) return 0;
  if (d.status === 'exempt' || d.status === 'paid') return 0;
  if (d.status === 'deferred') return 0; // مؤجل: لا يُحمَّل الآن
  return Math.max(0, Math.round(Number(d.amountP) || 0) - Math.round(Number(d.paidP) || 0));
}

/* ------------------------------ الصندوق -------------------------------- */

export function signedAmount(tx) {
  const amt = Math.round(Number(tx.amountP) || 0);
  return tx.type === 'expense' ? -amt : amt;
}

/** رصيد الصندوق = مجموع حركات الإيراد ناقص المصروف */
export function fundBalance(transactions) {
  return transactions.reduce((acc, t) => acc + signedAmount(t), 0);
}

export function fundBalanceBefore(transactions, isoDate) {
  return transactions
    .filter((t) => String(t.date || '') < String(isoDate))
    .reduce((acc, t) => acc + signedAmount(t), 0);
}

export function totalsByType(transactions) {
  return transactions.reduce((acc, t) => {
    const amt = Math.round(Number(t.amountP) || 0);
    if (t.type === 'expense') acc.expenseP += amt; else acc.incomeP += amt;
    return acc;
  }, { incomeP: 0, expenseP: 0 });
}

/** ملخص الشهر: رصيد البداية + الإيراد - المصروف = رصيد النهاية */
export function monthFundSummary({ transactions, monthKey }) {
  const opening = fundBalanceBefore(transactions, `${monthKey}-01`);
  const inMonth = transactions.filter((t) => t.monthKey === monthKey);
  const { incomeP, expenseP } = totalsByType(inMonth);
  return {
    openingP: opening,
    incomeP,
    expenseP,
    closingP: opening + incomeP - expenseP,
    count: inMonth.length
  };
}

/* ---------------------------- نسب وتجميعات ------------------------------ */

export function collectionRate(paidP, dueP) { return pct(paidP, dueP); }

export function groupSum(rows, keyFn, valueFn) {
  const map = new Map();
  rows.forEach((r) => {
    const k = keyFn(r);
    map.set(k, (map.get(k) || 0) + Math.round(Number(valueFn(r)) || 0));
  });
  return map;
}

export function sumMoney(rows, field) {
  return sum(rows, (r) => r[field]);
}

/* ------------------------- توزيع تكاليف المشروعات ------------------------ */

/**
 * أوزان التوزيع حسب الطريقة المختارة.
 * @returns {Array<{unitId:string, weight:number}>}
 */
export function distributionWeights({ method, units, manualShares = {}, beneficiaries }) {
  const list = units.filter((u) => !beneficiaries || beneficiaries.includes(u.id));
  switch (method) {
    case 'area':
      return list.map((u) => ({ unitId: u.id, weight: Number(u.area) > 0 ? Number(u.area) : 0 }));
    case 'share':
      return list.map((u) => ({ unitId: u.id, weight: Number(u.ownershipShare) > 0 ? Number(u.ownershipShare) : 0 }));
    case 'manual':
      return list.map((u) => ({ unitId: u.id, weight: Math.max(0, Math.round(Number(manualShares[u.id]) || 0)) }));
    case 'equal':
    case 'beneficiaries':
    default:
      return list.map((u) => ({ unitId: u.id, weight: 1 }));
  }
}

/** هل هذه الوحدة مستفيدة افتراضياً (غير مغلقة وغير معفاة) */
export function defaultBeneficiary(unit) {
  return !!unit && !unit.archived && unit.status !== 'closed' && unit.status !== 'unset';
}

export function isClosedUnit(unit) {
  return !!unit && (unit.status === 'closed' || unit.residentType === 'closed');
}

/** ترتيب الشهور تصاعدياً */
export function sortMonthKeys(keys) {
  return [...keys].sort((a, b) => {
    const A = parseMonthKey(a); const B = parseMonthKey(b);
    return (A.year - B.year) || (A.month - B.month);
  });
}

/* =========================================================================
 *  خدمة المحاسبة — كل عملية مالية في النظام تمر من هنا.
 *  كل عملية تُنفَّذ داخل معاملة Firestore ذرّية (أو دفعة ذرّية).
 *  الحسابات نفسها في finance.service.js و fee.service.js فقط.
 *  ملاحظة تقنية: SDK يسمح بقراءة المستندات فقط داخل المعاملة، لذلك تُقرأ
 *  المجموعات أولاً ثم تُعاد قراءة المستندات المتأثرة داخل المعاملة نفسها.
 * ========================================================================= */
import { getStore } from '../database/store.js';
import { COLLECTIONS as C } from '../config/config.js';
import { computeUnitFee, feePayerFor } from './fee.service.js';
import * as F from './finance.service.js';
import { newId } from '../utils/id.js';
import { allocateLargestRemainder } from '../utils/money.js';
import { nowISO, todayISO, monthLabel, parseMonthKey } from '../utils/date.js';
import { normalizeSettings } from './settings.service.js';
import { auditInTx, logAudit } from './audit.service.js';
import { requirePermission } from './auth.service.js';

/* ------------------------------ أدوات داخلية ---------------------------- */

export function monthKeyOfDate(isoDate) {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return todayISO().slice(0, 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function chargeStatusFromNumbers(feeP, paidP, exemptP, deferred) {
  if (deferred) return 'deferred';
  if (feeP <= 0) return 'paid';
  if (paidP + exemptP >= feeP) return 'paid';
  if (paidP > 0 || exemptP > 0) return 'partial';
  return 'unpaid';
}

async function logSafe(entry) {
  try { await logAudit(entry); } catch (e) { /* السجل لا يعطّل العملية */ }
}

/* ------------------------------ إنشاء شهر ------------------------------- */

export async function createMonth({ key, actor }) {
  requirePermission('months.create');
  const parsed = parseMonthKey(key);
  if (!parsed.year || !parsed.month) throw new Error('شهر غير صالح');
  const store = getStore();

  const [units, transactions, priorCharges] = await Promise.all([
    store.list(C.units),
    store.list(C.fundTransactions),
    store.list(C.monthlyCharges, { where: [['monthKey', '<', key]] })
  ]);
  const openingBalanceP = F.fundBalanceBefore(transactions, `${key}-01`);

  return store.transaction(async (tx) => {
    if (await tx.get(C.months, key)) throw new Error(`الشهر ${monthLabel(key)} موجود بالفعل`);
    const settings = normalizeSettings(await tx.get(C.settings, 'config'));
    const now = nowISO();
    const skipped = [];
    const created = [];

    units.filter((u) => !u.archived).forEach((unit) => {
      const { feeP, category, needsData, reason } = computeUnitFee(unit, settings);
      if (needsData) { skipped.push({ unitId: unit.id, unitNo: unit.unitNo, reason }); return; }
      const { payerType, payerName } = feePayerFor(unit, settings);
      const previousDebtP = priorCharges.filter((c) => c.unitId === unit.id)
        .reduce((acc, c) => acc + F.chargeOutstanding(c), 0);
      const charge = {
        id: `${key}__${unit.id}`, monthKey: key, unitId: unit.id, unitNo: unit.unitNo,
        floor: unit.floor, feeP, feeCategory: category, payerType, payerName,
        previousDebtP, paidP: 0, exemptP: 0, status: feeP > 0 ? 'unpaid' : 'paid',
        note: null, createdAt: now, createdBy: actor ? actor.name : null
      };
      tx.set(C.monthlyCharges, charge.id, charge);
      created.push(charge);
    });

    const totalFeeP = created.reduce((a, c) => a + c.feeP, 0);
    const month = {
      id: key, key, year: parsed.year, month: parsed.month, label: monthLabel(key),
      status: 'open', openingBalanceP, totalFeeP,
      feeSnapshot: { ...settings.fees },
      statusFeeRulesSnapshot: { ...settings.statusFeeRules },
      carryRulesSnapshot: { ...settings.carryRules },
      chargesCount: created.length, skippedCount: skipped.length,
      createdAt: now, createdBy: actor ? actor.name : null,
      closedAt: null, closedBy: null, closingBalanceP: null, note: null
    };
    tx.set(C.months, key, month);
    auditInTx(tx, {
      action: 'month.create', description: `إنشاء شهر ${monthLabel(key)} بعدد ${created.length} وحدة`,
      entity: 'months', entityId: key, after: { totalFeeP, openingBalanceP, skipped: skipped.length }, actor
    });
    return { month, created: created.length, skipped };
  });
}

/* --------------------------- إغلاق / إعادة فتح --------------------------- */

export async function closeMonth({ key, actor, note }) {
  requirePermission('months.close');
  const store = getStore();
  const [transactions, charges] = await Promise.all([
    store.list(C.fundTransactions),
    store.list(C.monthlyCharges, { where: [['monthKey', '==', key]] })
  ]);
  return store.transaction(async (tx) => {
    const month = await tx.get(C.months, key);
    if (!month) throw new Error('الشهر غير موجود');
    if (month.status === 'closed') throw new Error('الشهر مغلق بالفعل');
    const summary = F.monthFundSummary({ transactions, monthKey: key });
    const dueP = charges.reduce((a, c) => a + c.feeP, 0);
    const paidP = charges.reduce((a, c) => a + c.paidP, 0);
    const patch = {
      status: 'closed', closedAt: nowISO(), closedBy: actor ? actor.name : null,
      closingBalanceP: summary.closingP, incomeP: summary.incomeP, expenseP: summary.expenseP,
      dueP, paidP, note: note || null
    };
    tx.update(C.months, key, patch);
    auditInTx(tx, {
      action: 'month.close', description: `إغلاق شهر ${monthLabel(key)}`,
      entity: 'months', entityId: key, before: { status: month.status }, after: patch, actor
    });
    return { ...month, ...patch };
  });
}

export async function reopenMonth({ key, actor, reason }) {
  requirePermission('months.edit_closed');
  if (!reason) throw new Error('سبب إعادة الفتح مطلوب');
  const store = getStore();
  return store.transaction(async (tx) => {
    const month = await tx.get(C.months, key);
    if (!month) throw new Error('الشهر غير موجود');
    if (month.status === 'open') throw new Error('الشهر مفتوح بالفعل');
    const patch = { status: 'open', closedAt: null, closedBy: null, closingBalanceP: null };
    tx.update(C.months, key, patch);
    auditInTx(tx, {
      action: 'month.reopen', description: `إعادة فتح شهر ${monthLabel(key)}`,
      entity: 'months', entityId: key, reason, before: { status: month.status }, after: patch, actor
    });
    return { ...month, ...patch };
  });
}

/* ------------------- إعادة حساب شهر مفتوح / إعفاء / تأجيل ----------------- */

export async function recalcMonthCharges({ key, actor }) {
  requirePermission('months.create');
  const store = getStore();
  const [units, charges] = await Promise.all([
    store.list(C.units),
    store.list(C.monthlyCharges, { where: [['monthKey', '==', key]] })
  ]);
  return store.transaction(async (tx) => {
    const month = await tx.get(C.months, key);
    if (!month) throw new Error('الشهر غير موجود');
    if (month.status === 'closed') throw new Error('لا يمكن إعادة حساب شهر مغلق');
    const settings = normalizeSettings(await tx.get(C.settings, 'config'));
    const byUnit = new Map(charges.map((c) => [c.unitId, c]));
    const now = nowISO();
    let added = 0; let updated = 0;
    const totalFeeP = { value: 0 };

    units.filter((u) => !u.archived).forEach((unit) => {
      const { feeP, category, needsData } = computeUnitFee(unit, settings);
      const existing = byUnit.get(unit.id);
      if (needsData) { if (existing) totalFeeP.value += existing.feeP; return; }
      if (!existing) {
        const { payerType, payerName } = feePayerFor(unit, settings);
        tx.set(C.monthlyCharges, `${key}__${unit.id}`, {
          id: `${key}__${unit.id}`, monthKey: key, unitId: unit.id, unitNo: unit.unitNo,
          floor: unit.floor, feeP, feeCategory: category, payerType, payerName,
          previousDebtP: 0, paidP: 0, exemptP: 0, status: feeP > 0 ? 'unpaid' : 'paid',
          note: null, createdAt: now, createdBy: actor ? actor.name : null
        });
        added += 1;
        totalFeeP.value += feeP;
        return;
      }
      totalFeeP.value += existing.feeP;
      if (existing.paidP > 0 || existing.exemptP > 0 || existing.status === 'deferred') return;
      if (existing.feeP === feeP && existing.feeCategory === category) return;
      tx.update(C.monthlyCharges, existing.id, {
        feeP, feeCategory: category,
        status: chargeStatusFromNumbers(feeP, existing.paidP, existing.exemptP, false),
        updatedAt: now, updatedBy: actor ? actor.name : null
      });
      totalFeeP.value += feeP - existing.feeP;
      updated += 1;
    });

    tx.update(C.months, key, { totalFeeP: totalFeeP.value });
    auditInTx(tx, {
      action: 'month.recalc',
      description: `إعادة حساب مستحقات ${monthLabel(key)}: ${added} جديدة، ${updated} محدثة`,
      entity: 'months', entityId: key, after: { added, updated, totalFeeP: totalFeeP.value }, actor
    });
    return { added, updated, totalFeeP: totalFeeP.value };
  });
}

export async function setChargeExempt({ chargeId, reason, actor }) {
  requirePermission('debts.edit');
  if (!reason) throw new Error('سبب الإعفاء مطلوب');
  const store = getStore();
  return store.transaction(async (tx) => {
    const charge = await tx.get(C.monthlyCharges, chargeId);
    if (!charge) throw new Error('المستحق غير موجود');
    const remaining = F.chargeOutstanding(charge);
    const patch = {
      exemptP: charge.paidP + remaining, status: 'exempt', exemptReason: reason,
      updatedAt: nowISO(), updatedBy: actor ? actor.name : null
    };
    tx.update(C.monthlyCharges, chargeId, patch);
    auditInTx(tx, {
      action: 'charge.exempt',
      description: `إعفاء مستحق ${charge.unitNo} لشهر ${monthLabel(charge.monthKey)} بمبلغ ${remaining / 100}`,
      entity: 'monthlyCharges', entityId: chargeId, reason,
      before: { status: charge.status, paidP: charge.paidP, exemptP: charge.exemptP }, after: patch, actor
    });
    return { ...charge, ...patch };
  });
}

export async function deferCharge({ chargeId, reason, actor }) {
  requirePermission('debts.edit');
  if (!reason) throw new Error('سبب التأجيل مطلوب');
  const store = getStore();
  return store.transaction(async (tx) => {
    const charge = await tx.get(C.monthlyCharges, chargeId);
    if (!charge) throw new Error('المستحق غير موجود');
    const remaining = F.chargeOutstanding(charge);
    if (remaining <= 0) throw new Error('لا يوجد مبلغ متبقٍ للتأجيل');
    const debtId = newId('dbt');
    const debt = {
      id: debtId, unitId: charge.unitId, unitNo: charge.unitNo, floor: charge.floor,
      sourceType: 'monthly', sourceId: chargeId, monthKey: charge.monthKey,
      amountP: remaining, paidP: 0, status: 'deferred', reason,
      createdAt: nowISO(), createdBy: actor ? actor.name : null, activatedAt: null
    };
    tx.set(C.deferredDebts, debtId, debt);
    tx.update(C.monthlyCharges, chargeId, { status: 'deferred', deferredDebtId: debtId, updatedAt: nowISO() });
    auditInTx(tx, {
      action: 'charge.defer', description: `تأجيل مستحق ${charge.unitNo} بمبلغ ${remaining / 100}`,
      entity: 'monthlyCharges', entityId: chargeId, reason, after: debt, actor
    });
    return debt;
  });
}

export async function activateDeferredDebt({ debtId, actor }) {
  requirePermission('debts.edit');
  const store = getStore();
  return store.transaction(async (tx) => {
    const debt = await tx.get(C.deferredDebts, debtId);
    if (!debt) throw new Error('الدين غير موجود');
    if (debt.status !== 'deferred') throw new Error('الدين ليس مؤجلاً');
    const patch = { status: 'due', activatedAt: nowISO(), activatedBy: actor ? actor.name : null };
    tx.update(C.deferredDebts, debtId, patch);
    auditInTx(tx, {
      action: 'debt.activate', description: `تنشيط دين مؤجل للوحدة ${debt.unitNo}`,
      entity: 'deferredDebts', entityId: debtId, before: { status: debt.status }, after: patch, actor
    });
    return { ...debt, ...patch };
  });
}

/* ------------------------------ التحصيل --------------------------------- */

/** بنود مستحقة على وحدة */
export function paymentCandidates({ charges = [], maintenanceAllocations = [], deferredDebts = [] }) {
  const out = [];
  charges.forEach((c) => {
    const amountP = F.chargeOutstanding(c);
    if (amountP > 0) out.push({ kind: 'monthly', refId: c.id, monthKey: c.monthKey, amountP, label: `اشتراك ${monthLabel(c.monthKey)}`, doc: c });
  });
  maintenanceAllocations.forEach((a) => {
    const amountP = F.maintOutstanding(a);
    if (amountP > 0) out.push({ kind: 'maintenance', refId: a.id, monthKey: a.monthKey || null, amountP, label: `مشروع ${a.projectName || 'صيانة'}`, doc: a });
  });
  deferredDebts.forEach((d) => {
    const amountP = F.debtOutstanding(d);
    if (amountP > 0) out.push({ kind: 'deferred', refId: d.id, monthKey: d.monthKey || null, amountP, label: 'دين مؤجل', doc: d });
  });
  return out.sort((a, b) => String(a.monthKey || '9999').localeCompare(String(b.monthKey || '9999')));
}

export async function loadUnitDues(unitId) {
  const store = getStore();
  const [charges, maintenanceAllocations, deferredDebts] = await Promise.all([
    store.where(C.monthlyCharges, 'unitId', '==', unitId),
    store.where(C.maintenanceAllocations, 'unitId', '==', unitId),
    store.where(C.deferredDebts, 'unitId', '==', unitId)
  ]);
  return paymentCandidates({ charges, maintenanceAllocations, deferredDebts });
}

export async function recordPayment({
  unitId, monthKey, amountP, method = 'cash', date = todayISO(),
  items = null, payerName = null, notes = null, actor
}) {
  requirePermission('payments.create');
  const amount = Math.round(Number(amountP) || 0);
  if (amount <= 0) throw new Error('المبلغ يجب أن يكون أكبر من صفر');
  const store = getStore();

  const [c0, m0, d0, projects] = await Promise.all([
    store.where(C.monthlyCharges, 'unitId', '==', unitId),
    store.where(C.maintenanceAllocations, 'unitId', '==', unitId),
    store.where(C.deferredDebts, 'unitId', '==', unitId),
    store.list(C.maintenanceProjects)
  ]);

  return store.transaction(async (tx) => {
    const unit = await tx.get(C.units, unitId);
    if (!unit) throw new Error('الوحدة غير موجودة');
    const settings = normalizeSettings(await tx.get(C.settings, 'config'));
    const [charges, maintAllocs, debts, receiptCounter, paymentCounter] = await Promise.all([
      tx.getMany(C.monthlyCharges, c0.map((x) => x.id)),
      tx.getMany(C.maintenanceAllocations, m0.map((x) => x.id)),
      tx.getMany(C.deferredDebts, d0.map((x) => x.id)),
      tx.get(C.counters, 'receipt'),
      tx.get(C.counters, 'payment')
    ]);

    const candidates = paymentCandidates({ charges, maintenanceAllocations: maintAllocs, deferredDebts: debts });
    const totalBeforeP = candidates.reduce((a, c) => a + c.amountP, 0);
    let plan = [];

    if (Array.isArray(items) && items.length) {
      const sumItems = items.reduce((a, i) => a + Math.round(Number(i.amountP) || 0), 0);
      if (sumItems !== amount) throw new Error('مجموع البنود لا يساوي مبلغ الدفعة');
      plan = items.map((item) => {
        const cand = candidates.find((c) => c.kind === item.kind && c.refId === item.refId);
        if (!cand) throw new Error('بند غير مستحق أو مسدد بالفعل');
        const value = Math.round(Number(item.amountP) || 0);
        if (value <= 0) throw new Error('قيمة البند يجب أن تكون أكبر من صفر');
        if (value > cand.amountP) throw new Error(`المبلغ أكبر من المتبقي على البند (${cand.amountP / 100})`);
        return { ...cand, amountP: value };
      });
    } else {
      let left = amount;
      for (const cand of candidates) {
        if (left <= 0) break;
        const take = Math.min(left, cand.amountP);
        plan.push({ ...cand, amountP: take });
        left -= take;
      }
      if (left > 0) throw new Error(`المبلغ أكبر من إجمالي المستحق على الوحدة (${totalBeforeP / 100} ج.م)`);
    }

    const now = nowISO();
    const paymentId = newId('pay');
    const paymentSeq = ((paymentCounter && Number(paymentCounter.value)) || 0) + 1;
    const receiptSeq = ((receiptCounter && Number(receiptCounter.value)) || 0) + 1;
    const receiptId = newId('rcp');
    const prefix = settings.receiptPrefix || 'R';
    const receiptNo = `${prefix}-${String(receiptSeq).padStart(5, '0')}`;
    const payMonthKey = monthKeyOfDate(date);

    const payment = {
      id: paymentId, paymentNo: `P-${String(paymentSeq).padStart(5, '0')}`,
      unitId, unitNo: unit.unitNo, floor: unit.floor,
      payerName: payerName || unit.residentName || unit.ownerName || `وحدة ${unit.unitNo}`,
      amountP: amount, date, method, monthKey: monthKey || payMonthKey,
      notes: notes || null, status: 'active', receiptId, receiptNo,
      collectorId: actor ? actor.id : null, collectorName: actor ? actor.name : null,
      createdAt: now
    };
    tx.set(C.payments, paymentId, payment);

    plan.forEach((item) => {
      const allocId = newId('alc');
      tx.set(C.paymentAllocations, allocId, {
        id: allocId, paymentId, unitId, kind: item.kind, refId: item.refId,
        monthKey: item.monthKey || payMonthKey, amountP: item.amountP, date, createdAt: now
      });
      if (item.kind === 'monthly') {
        const c = item.doc;
        const paidP = c.paidP + item.amountP;
        tx.update(C.monthlyCharges, c.id, {
          paidP, status: chargeStatusFromNumbers(c.feeP, paidP, c.exemptP || 0, c.status === 'deferred'),
          lastPaymentAt: now
        });
      } else if (item.kind === 'maintenance') {
        const a = item.doc;
        const paidP = a.paidP + item.amountP;
        tx.update(C.maintenanceAllocations, a.id, { paidP, status: paidP >= a.amountP ? 'paid' : 'partial', lastPaymentAt: now });
      } else {
        const d = item.doc;
        const paidP = d.paidP + item.amountP;
        tx.update(C.deferredDebts, d.id, { paidP, status: paidP >= d.amountP ? 'paid' : 'due', lastPaymentAt: now });
      }
    });

    const ftxId = newId('ftx');
    tx.set(C.fundTransactions, ftxId, {
      id: ftxId, date, monthKey: payMonthKey, type: 'income', source: 'payment',
      refId: paymentId, amountP: amount,
      description: `تحصيل ${unit.unitNo} - ${payment.payerName}`,
      createdAt: now, createdBy: actor ? actor.name : null
    });

    const receipt = {
      id: receiptId, receiptNo, paymentId, unitId, unitNo: unit.unitNo, floor: unit.floor,
      payerName: payment.payerName, date, monthKey: monthKey || payMonthKey,
      totalDueP: totalBeforeP, paidP: amount, remainingP: Math.max(0, totalBeforeP - amount),
      method, collectorName: actor ? actor.name : null, status: 'active',
      template: 'standard', notes: notes || null, createdAt: now,
      reprintCount: 0, lastPrintedAt: null, cancelledAt: null, cancelReason: null
    };
    tx.set(C.receipts, receiptId, receipt);

    plan.forEach((item, idx) => {
      const project = item.kind === 'maintenance' ? projects.find((p) => p.id === item.doc.projectId) : null;
      const desc = item.kind === 'monthly' ? item.label
        : item.kind === 'maintenance' ? `مساهمة مشروع ${project ? project.name : ''}`.trim()
          : 'سداد دين مؤجل';
      const itemId = newId('rit');
      tx.set(C.receiptItems, itemId, {
        id: itemId, receiptId, position: idx + 1, description: desc,
        monthKey: item.monthKey || payMonthKey, amountP: item.amountP
      });
    });

    tx.set(C.counters, 'payment', { id: 'payment', value: paymentSeq, updatedAt: now });
    tx.set(C.counters, 'receipt', { id: 'receipt', value: receiptSeq, updatedAt: now });

    auditInTx(tx, {
      action: 'payment.create',
      description: `تحصيل ${amount / 100} ج من ${unit.unitNo} - إيصال ${receiptNo}`,
      entity: 'payments', entityId: paymentId,
      after: { amountP: amount, receiptNo, allocations: plan.length }, actor
    });

    return { payment, receipt, allocations: plan.map((p) => ({ kind: p.kind, refId: p.refId, amountP: p.amountP })) };
  });
}

/* ---------------------------- إلغاء دفعة / إيصال -------------------------- */

export async function cancelPayment({ paymentId, reason, actor }) {
  requirePermission('payments.cancel');
  if (!reason) throw new Error('سبب الإلغاء مطلوب');
  const store = getStore();
  const allocations = await store.where(C.paymentAllocations, 'paymentId', '==', paymentId);
  return store.transaction(async (tx) => {
    const payment = await tx.get(C.payments, paymentId);
    if (!payment) throw new Error('الدفعة غير موجودة');
    if (payment.status === 'cancelled') throw new Error('الدفعة ملغاة بالفعل');
    const [charges, maints, debts, receipt] = await Promise.all([
      tx.getMany(C.monthlyCharges, allocations.filter((a) => a.kind === 'monthly').map((a) => a.refId)),
      tx.getMany(C.maintenanceAllocations, allocations.filter((a) => a.kind === 'maintenance').map((a) => a.refId)),
      tx.getMany(C.deferredDebts, allocations.filter((a) => a.kind === 'deferred').map((a) => a.refId)),
      payment.receiptId ? tx.get(C.receipts, payment.receiptId) : Promise.resolve(null)
    ]);
    const now = nowISO();

    allocations.forEach((alloc) => {
      if (alloc.kind === 'monthly') {
        const c = charges.find((x) => x.id === alloc.refId);
        if (!c) return;
        const paidP = Math.max(0, c.paidP - alloc.amountP);
        tx.update(C.monthlyCharges, c.id, {
          paidP, status: chargeStatusFromNumbers(c.feeP, paidP, c.exemptP || 0, c.status === 'deferred'),
          lastReversalAt: now
        });
      } else if (alloc.kind === 'maintenance') {
        const a = maints.find((x) => x.id === alloc.refId);
        if (!a) return;
        const paidP = Math.max(0, a.paidP - alloc.amountP);
        tx.update(C.maintenanceAllocations, a.id, {
          paidP,
          status: a.status === 'exempt' || a.status === 'deferred' ? a.status
            : (paidP >= a.amountP ? 'paid' : paidP > 0 ? 'partial' : 'due')
        });
      } else if (alloc.kind === 'deferred') {
        const d = debts.find((x) => x.id === alloc.refId);
        if (!d) return;
        const paidP = Math.max(0, d.paidP - alloc.amountP);
        tx.update(C.deferredDebts, d.id, { paidP, status: paidP >= d.amountP ? 'paid' : 'due' });
      }
    });

    const ftxId = newId('ftx');
    tx.set(C.fundTransactions, ftxId, {
      id: ftxId, date: todayISO(), monthKey: monthKeyOfDate(todayISO()), type: 'expense',
      source: 'payment_reversal', refId: paymentId, amountP: payment.amountP,
      description: `إلغاء دفعة ${payment.paymentNo} - ${payment.unitNo}`,
      createdAt: now, createdBy: actor ? actor.name : null
    });

    tx.update(C.payments, paymentId, {
      status: 'cancelled', cancelledAt: now, cancelReason: reason,
      cancelledBy: actor ? actor.name : null, reversalTxId: ftxId
    });
    if (receipt) {
      tx.update(C.receipts, receipt.id, { status: 'cancelled', cancelledAt: now, cancelReason: reason });
    }
    auditInTx(tx, {
      action: 'payment.cancel',
      description: `إلغاء دفعة ${payment.paymentNo} بمبلغ ${payment.amountP / 100} ج`,
      entity: 'payments', entityId: paymentId, reason,
      before: { status: payment.status }, after: { status: 'cancelled', reversalTxId: ftxId }, actor
    });
    return { paymentId, reversalTxId: ftxId, amountP: payment.amountP };
  });
}

export async function cancelReceipt({ receiptId, reason, actor }) {
  requirePermission('receipts.cancel');
  const receipt = await getStore().get(C.receipts, receiptId);
  if (!receipt) throw new Error('الإيصال غير موجود');
  if (receipt.status === 'cancelled') throw new Error('الإيصال ملغى بالفعل');
  return cancelPayment({ paymentId: receipt.paymentId, reason, actor });
}

/** تسجيل طباعة / إعادة طباعة — لا ينشئ أي حركة مالية */
export async function markReceiptPrinted({ receiptId, actor }) {
  const store = getStore();
  const receipt = await store.get(C.receipts, receiptId);
  if (!receipt) throw new Error('الإيصال غير موجود');
  const isReprint = (receipt.reprintCount || 0) > 0 || !!receipt.lastPrintedAt;
  const patch = { reprintCount: (receipt.reprintCount || 0) + 1, lastPrintedAt: nowISO() };
  await store.update(C.receipts, receiptId, patch);
  if (isReprint) {
    await logSafe({
      action: 'receipt.reprint', description: `إعادة طباعة الإيصال ${receipt.receiptNo}`,
      entity: 'receipts', entityId: receiptId, actor
    });
  }
  return { ...receipt, ...patch, isReprint };
}

/* ------------------------------ المصروفات ------------------------------- */

export async function addExpense({
  date = todayISO(), name, category = 'other', amountP, vendor = '', method = 'cash',
  invoiceNo = '', notes = '', monthKey = null, actor
}) {
  requirePermission('expenses.create');
  const amount = Math.round(Number(amountP) || 0);
  if (amount <= 0) throw new Error('مبلغ المصروف يجب أن يكون أكبر من صفر');
  if (!name) throw new Error('اسم المصروف مطلوب');
  const store = getStore();
  const now = nowISO();
  const id = newId('exp');
  const key = monthKey || monthKeyOfDate(date);
  const expense = {
    id, date, monthKey: key, name, category, amountP: amount, vendor, method,
    invoiceNo, notes, status: 'active', createdAt: now,
    createdBy: actor ? actor.name : null, cancelledAt: null, cancelReason: null
  };
  const ftxId = newId('ftx');
  await store.batch((b) => {
    b.set(C.expenses, id, expense);
    b.set(C.fundTransactions, ftxId, {
      id: ftxId, date, monthKey: key, type: 'expense', source: 'expense', refId: id,
      amountP: amount, description: `مصروف: ${name}`,
      createdAt: now, createdBy: actor ? actor.name : null
    });
  });
  await logSafe({
    action: 'expense.create', description: `تسجيل مصروف ${name} بمبلغ ${amount / 100} ج`,
    entity: 'expenses', entityId: id, after: expense, actor
  });
  return expense;
}

export async function cancelExpense({ expenseId, reason, actor }) {
  requirePermission('expenses.cancel');
  if (!reason) throw new Error('سبب الإلغاء مطلوب');
  const store = getStore();
  return store.transaction(async (tx) => {
    const expense = await tx.get(C.expenses, expenseId);
    if (!expense) throw new Error('المصروف غير موجود');
    if (expense.status === 'cancelled') throw new Error('المصروف ملغى بالفعل');
    const now = nowISO();
    const ftxId = newId('ftx');
    tx.set(C.fundTransactions, ftxId, {
      id: ftxId, date: todayISO(), monthKey: monthKeyOfDate(todayISO()), type: 'income',
      source: 'expense_reversal', refId: expenseId, amountP: expense.amountP,
      description: `إلغاء مصروف: ${expense.name}`,
      createdAt: now, createdBy: actor ? actor.name : null
    });
    tx.update(C.expenses, expenseId, {
      status: 'cancelled', cancelledAt: now, cancelReason: reason,
      cancelledBy: actor ? actor.name : null, reversalTxId: ftxId
    });
    auditInTx(tx, {
      action: 'expense.cancel', description: `إلغاء مصروف ${expense.name}`,
      entity: 'expenses', entityId: expenseId, reason,
      before: { status: expense.status }, after: { status: 'cancelled', reversalTxId: ftxId }, actor
    });
    return { expenseId, reversalTxId: ftxId };
  });
}

/* ------------------------- المشروعات وتوزيع التكاليف ---------------------- */

/** توزيع داخل معاملة قائمة — الوحدات تُقرأ قبل بدء المعاملة */
function distributeInTx(tx, project, units, actor) {
  const now = nowISO();
  const exemptUnits = project.exemptUnits || [];
  const beneficiaryIds = (project.beneficiaries && project.beneficiaries.length)
    ? project.beneficiaries
    : units.filter((u) => F.defaultBeneficiary(u)).map((u) => u.id);
  // الوحدات المعفاة تُسجَّل أيضاً بقرار مستقل (إعفاء) مع بقاء التكلفة موزعة بالكامل
  const targetIds = new Set([...beneficiaryIds, ...exemptUnits]);
  const targets = units.filter((u) => targetIds.has(u.id) && !u.archived);
  if (targets.length === 0) throw new Error('لا توجد وحدات مستفيدة');

  const weights = F.distributionWeights({
    method: project.distributionMethod || 'equal',
    units: targets,
    manualShares: project.manualShares || {}
  });
  const shares = allocateLargestRemainder(project.totalCostP, weights.map((w) => w.weight));
  const allocations = [];
  const debts = [];

  targets.forEach((unit, i) => {
    const amountP = shares[i];
    let policy = 'due';
    if (exemptUnits.includes(unit.id)) policy = 'exempt';
    else if (F.isClosedUnit(unit)) policy = project.closedUnitPolicy || 'due';

    const allocId = newId('mal');
    const status = policy === 'exempt' ? 'exempt' : policy === 'deferred' ? 'deferred' : 'due';
    const alloc = {
      id: allocId, projectId: project.id, projectName: project.name,
      unitId: unit.id, unitNo: unit.unitNo, floor: unit.floor,
      amountP, paidP: 0, policy, status, monthKey: project.monthKey || null,
      createdAt: now, createdBy: actor ? actor.name : null
    };
    tx.set(C.maintenanceAllocations, allocId, alloc);
    allocations.push(alloc);

    if (policy === 'deferred') {
      const debtId = newId('dbt');
      const debt = {
        id: debtId, unitId: unit.id, unitNo: unit.unitNo, floor: unit.floor,
        sourceType: 'maintenance', sourceId: allocId, projectId: project.id,
        monthKey: project.monthKey || null, amountP, paidP: 0, status: 'deferred',
        reason: `تأجيل نصيب مشروع ${project.name}`,
        createdAt: now, createdBy: actor ? actor.name : null, activatedAt: null
      };
      tx.set(C.deferredDebts, debtId, debt);
      debts.push(debt);
    }
  });

  const totalAllocatedP = shares.reduce((a, b) => a + b, 0);
  const patch = {
    status: 'distributed', distributedAt: now, distributedBy: actor ? actor.name : null,
    distributedTotalP: totalAllocatedP, beneficiaries: targets.map((u) => u.id)
  };
  tx.update(C.maintenanceProjects, project.id, patch);
  auditInTx(tx, {
    action: 'project.distribute',
    description: `توزيع تكلفة مشروع ${project.name} على ${targets.length} وحدة`,
    entity: 'maintenanceProjects', entityId: project.id,
    after: { totalAllocatedP, units: targets.length, method: project.distributionMethod }, actor
  });
  return { allocations, debts, totalAllocatedP, project: { ...project, ...patch } };
}

export async function createProject({
  name, description = '', type = 'other', totalCostP, startDate = null, endDate = null,
  distributionMethod = 'beneficiaries', beneficiaries = [], closedUnitPolicy = 'due',
  exemptUnits = [], manualShares = {}, monthKey = null, notes = '', actor
}) {
  requirePermission('projects.edit');
  const total = Math.round(Number(totalCostP) || 0);
  if (!name) throw new Error('اسم المشروع مطلوب');
  if (total <= 0) throw new Error('التكلفة الإجمالية يجب أن تكون أكبر من صفر');
  const id = newId('prj');
  const project = {
    id, name, description, type, totalCostP: total, startDate, endDate,
    status: 'draft', distributionMethod, beneficiaries, closedUnitPolicy,
    exemptUnits, manualShares, monthKey, notes,
    createdAt: nowISO(), createdBy: actor ? actor.name : null,
    distributedAt: null, distributedTotalP: null
  };
  await getStore().set(C.maintenanceProjects, id, project);
  await logSafe({ action: 'project.create', description: `إنشاء مشروع ${name} بتكلفة ${total / 100} ج`, entity: 'maintenanceProjects', entityId: id, after: project, actor });
  return project;
}

export async function distributeProject({ projectId, actor }) {
  requirePermission('projects.edit');
  const store = getStore();
  const [units, existing] = await Promise.all([
    store.list(C.units),
    store.list(C.maintenanceAllocations, { where: [['projectId', '==', projectId]] })
  ]);
  return store.transaction(async (tx) => {
    const project = await tx.get(C.maintenanceProjects, projectId);
    if (!project) throw new Error('المشروع غير موجود');
    if (project.status !== 'draft') throw new Error('المشروع موزّع بالفعل — لا يمكن إعادة توزيعه دون تسوية');
    if (existing.length) throw new Error('يوجد توزيع سابق لهذا المشروع');
    return distributeInTx(tx, project, units, actor);
  });
}

export async function createElevatorMaintenance({
  description, workType = 'periodic', totalCostP, date = todayISO(), vendor = '', technician = '',
  beneficiaries = [], distributionMethod = 'beneficiaries', closedUnitPolicy = 'due',
  exemptUnits = [], manualShares = {}, monthKey = null, notes = '', actor
}) {
  requirePermission('elevator.edit');
  const total = Math.round(Number(totalCostP) || 0);
  if (!description) throw new Error('وصف الصيانة مطلوب');
  if (total <= 0) throw new Error('التكلفة يجب أن تكون أكبر من صفر');
  const store = getStore();
  const units = await store.list(C.units);
  return store.transaction(async (tx) => {
    const now = nowISO();
    const elevatorId = newId('elv');
    const projectId = newId('prj');
    const key = monthKey || monthKeyOfDate(date);
    const elevator = {
      id: elevatorId, description, workType, totalCostP: total, date, monthKey: key,
      vendor, technician, beneficiaries, distributionMethod, closedUnitPolicy,
      exemptUnits, projectId, notes, createdAt: now, createdBy: actor ? actor.name : null
    };
    tx.set(C.elevatorMaintenance, elevatorId, elevator);
    const project = {
      id: projectId, name: `صيانة الأسانسير: ${description}`, description,
      type: 'elevator', totalCostP: total, startDate: date, endDate: date,
      status: 'draft', distributionMethod, beneficiaries, closedUnitPolicy,
      exemptUnits, manualShares, monthKey: key, notes,
      source: 'elevator', sourceId: elevatorId,
      createdAt: now, createdBy: actor ? actor.name : null, distributedAt: null
    };
    tx.set(C.maintenanceProjects, projectId, project);
    const result = distributeInTx(tx, project, units, actor);
    return { elevator, ...result };
  });
}

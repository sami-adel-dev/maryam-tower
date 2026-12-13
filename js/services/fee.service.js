/* =========================================================================
 *  محرك حساب رسوم الاشتراك الشهري  (Maintenance Fee Calculation Engine)
 *  ---------------------------------------------------------------------
 *  القيم كلها من الإعدادات — لا توجد أي قيمة رسوم ثابتة في الكود.
 *  الناتج دائماً بالقروش + سبب واضح عند تعذّر الحساب.
 * ========================================================================= */
import { toP } from '../utils/money.js';

/** تحويل إعدادات الرسوم (بالجنيه) إلى قروش */
export function feeTableP(settings) {
  const f = (settings && settings.fees) || {};
  return {
    owner_elevator: toP(f.owner_elevator),
    owner_no_elevator: toP(f.owner_no_elevator),
    tenant: toP(f.tenant),
    closed: toP(f.closed)
  };
}

/**
 * تحديد فئة الرسوم للوحدة.
 * @returns {{category:string|null, needsData:boolean, reason:string}}
 */
export function feeCategoryFor(unit, settings) {
  if (!unit) return { category: null, needsData: true, reason: 'الوحدة غير موجودة' };
  if (unit.archived) return { category: null, needsData: true, reason: 'الوحدة مؤرشفة' };

  const status = unit.status || 'unset';
  const type = unit.residentType || 'unset';

  if (status === 'unset') {
    return { category: null, needsData: true, reason: 'حالة الوحدة غير محددة' };
  }

  // قاعدة 1: الشقة المغلقة برسومها بصرف النظر عن المالك أو المستأجر
  if (status === 'closed' || type === 'closed') {
    return { category: 'closed', needsData: false, reason: 'شقة مغلقة' };
  }

  // حالات لا يحددها النص الأصلي: تُقرأ من الإعدادات (قابلة للتعديل)
  const rules = (settings && settings.statusFeeRules) || {};
  if (status === 'finishing' || status === 'unsold') {
    const mapped = rules[status];
    if (!mapped) {
      return { category: null, needsData: true, reason: 'لا توجد قاعدة رسوم لهذه الحالة في الإعدادات' };
    }
    return { category: mapped, needsData: false, reason: 'حسب إعداد الحالة' };
  }

  if (type === 'tenant') return { category: 'tenant', needsData: false, reason: 'مستأجر' };
  if (type === 'owner') {
    if (unit.elevatorUse === true) return { category: 'owner_elevator', needsData: false, reason: 'مالك يستخدم الأسانسير' };
    if (unit.elevatorUse === false) return { category: 'owner_no_elevator', needsData: false, reason: 'مالك لا يستخدم الأسانسير' };
    return { category: null, needsData: true, reason: 'استخدام الأسانسير غير محدد' };
  }
  return { category: null, needsData: true, reason: 'نوع الساكن غير محدد' };
}

/**
 * حساب رسوم الوحدة الشهرية بالقروش.
 * @returns {{feeP:number, category:string|null, needsData:boolean, reason:string}}
 */
export function computeUnitFee(unit, settings) {
  if (unit && Number.isInteger(unit.feeOverrideP) && unit.feeOverrideP >= 0) {
    return { feeP: unit.feeOverrideP, category: 'override', needsData: false, reason: 'رسوم مخصصة للوحدة' };
  }
  const { category, needsData, reason } = feeCategoryFor(unit, settings);
  if (needsData || !category) return { feeP: 0, category: null, needsData: true, reason };
  const table = feeTableP(settings);
  const feeP = table[category] ?? 0;
  if (!feeP) return { feeP: 0, category, needsData: true, reason: 'قيمة الرسوم غير مضبوطة في الإعدادات' };
  return { feeP, category, needsData: false, reason };
}

/** الرسوم المتوقعة لكل الوحدات (لعرض شاشة الوحدات) */
export function feePreview(units, settings) {
  return units.map((u) => ({ unitId: u.id, ...computeUnitFee(u, settings) }));
}

/** من يتحمل رسوم الوحدة المغلقة (قرار قابل للتعديل في الإعدادات) */
export function feePayerFor(unit, settings) {
  const payer = (settings && settings.closedUnitFeePayer) || 'owner';
  if (payer === 'owner') {
    return { payerType: 'owner', payerName: unit.ownerName || unit.residentName || 'مالك الوحدة' };
  }
  return { payerType: 'unit', payerName: unit.ownerName || unit.residentName || 'الوحدة' };
}

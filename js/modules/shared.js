/* عناصر عرض مشتركة بين الشاشات */
import { CHARGE_STATUS, PAYMENT_METHODS, EXPENSE_CATEGORIES, UNIT_STATUS, RESIDENT_TYPE, DEBT_STATUS } from '../config/config.js';
import { esc } from '../utils/dom.js';

const STATUS_TONE = {
  paid: 'success', partial: 'warning', unpaid: 'danger', exempt: 'info', deferred: 'muted',
  due: 'danger', active: 'success', cancelled: 'muted', closed: 'muted', open: 'success',
  distributed: 'success', draft: 'warning'
};

export function statusBadge(status) {
  const label = CHARGE_STATUS[status] || DEBT_STATUS[status] || (status === 'active' ? 'سارية' : status === 'cancelled' ? 'ملغاة' : status);
  return `<span class="badge-pill badge-${STATUS_TONE[status] || 'muted'}">${esc(label)}</span>`;
}

export function methodLabel(method) { return PAYMENT_METHODS[method] || method || '-'; }
export function categoryLabel(cat) { return EXPENSE_CATEGORIES[cat] || cat || '-'; }
export function unitStatusLabel(s) { return UNIT_STATUS[s] || s || '-'; }
export function residentTypeLabel(t) { return RESIDENT_TYPE[t] || t || '-'; }

export function unitName(unit) {
  if (!unit) return '-';
  return unit.unitNo ? String(unit.unitNo) : `د${unit.floor}`;
}

/** وصف مختصر للحقل الناقص بدل «بيانات ناقصة» العامة */
export function missingLabel(reason) {
  const r = String(reason || '');
  if (r.includes('الأسانسير')) return 'ناقص: استخدام الأسانسير';
  if (r.includes('حالة الوحدة')) return 'ناقص: حالة الوحدة';
  if (r.includes('نوع الساكن')) return 'ناقص: نوع الساكن';
  if (r.includes('قيمة الرسوم')) return 'ناقص: قيمة الرسوم في الإعدادات';
  if (r.includes('مؤرشفة')) return 'مؤرشفة';
  return 'ناقص: بيانات الوحدة';
}

export function pctBar(rate) {
  return `<div class="progress-line"><span style="width:${Math.min(100, Math.max(0, rate))}%"></span></div>`;
}

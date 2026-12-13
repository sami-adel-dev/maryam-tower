/* =========================================================================
 *  أدوات المبالغ — كل المبالغ داخل النظام أعداد صحيحة بالقروش (Piasters)
 *  لا تُستخدم الأعداد العشرية في أي حساب مالي.
 * ========================================================================= */

export const PIASTERS = 100;

/** تحويل جنيه (رقم أو نص) إلى قروش صحيحة */
export function toP(value) {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * PIASTERS);
}

/** تحويل قروش إلى جنيه (للعرض أو التصدير فقط) */
export function toEGP(piasters) {
  return Math.round(Number(piasters) || 0) / PIASTERS;
}

/** تنسيق مبلغ بالجنيه المصري */
export function fmt(piasters, { decimals = 2, withCurrency = false } = {}) {
  const v = toEGP(piasters);
  const s = v.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
  return withCurrency ? `${s} ج.م` : s;
}

/** تنسيق مختصر بدون كسور عند كون المبلغ صحيحاً */
export function fmtSmart(piasters) {
  const p = Math.round(Number(piasters) || 0);
  return fmt(p, { decimals: p % PIASTERS === 0 ? 0 : 2 });
}

export function sum(arr, selector = (x) => x) {
  return arr.reduce((acc, item) => acc + Math.round(Number(selector(item)) || 0), 0);
}

/**
 * توزيع مبلغ صحيح على أوزان بنسبة تناسبية مع ضمان أن مجموع الحصص = المبلغ بالضبط.
 * طريقة أكبر باقي (Largest Remainder / Hare quota).
 * @param {number} totalP المبلغ الإجمالي بالقروش
 * @param {number[]} weights الأوزان (غير سالبة)
 * @returns {number[]} حصص صحيحة مجموعها totalP
 */
export function allocateLargestRemainder(totalP, weights) {
  const total = Math.round(Number(totalP) || 0);
  const n = weights.length;
  if (n === 0) return [];
  const clean = weights.map((w) => Math.max(0, Number(w) || 0));
  const weightSum = clean.reduce((a, b) => a + b, 0);

  if (weightSum === 0) {
    // لا أوزان: توزيع متساوٍ مع توزيع الباقي على أول الوحدات
    const base = Math.trunc(total / n);
    const rest = total - base * n;
    return clean.map((_, i) => base + (i < rest ? 1 : 0));
  }

  const raw = clean.map((w) => (total * w) / weightSum);
  const floors = raw.map((x) => Math.floor(x));
  let remainder = total - floors.reduce((a, b) => a + b, 0);

  const order = raw
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => (b.frac - a.frac) || (a.i - b.i));

  const out = floors.slice();
  let k = 0;
  while (remainder > 0 && order.length > 0) {
    out[order[k % order.length].i] += 1;
    remainder -= 1;
    k += 1;
  }
  // لو كان الإجمالي سالباً (تسوية) نعالج الباقي بالسالب
  while (remainder < 0 && order.length > 0) {
    out[order[k % order.length].i] -= 1;
    remainder += 1;
    k += 1;
  }
  return out;
}

/** نسبة مئوية آمنة (0 عند القسمة على صفر) */
export function pct(part, whole) {
  const w = Number(whole) || 0;
  if (w === 0) return 0;
  return Math.round((Number(part) || 0) * 1000 / w) / 10;
}

/** تحويل نص إدخال إلى قروش مع رفض القيم غير الرقمية */
export function parseAmountInput(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (s === '') return null;
  if (!/^-?\d+([.,]\d{1,2})?$/.test(s)) return null;
  return toP(s.replace(',', '.'));
}

/** ضرب مبلغ في معامل مع تقريب للنصف لأعلى (يُستخدم في النسب فقط) */
export function mulRound(piasters, factor) {
  return Math.round((Number(piasters) || 0) * (Number(factor) || 0));
}

/* =========================================================================
 *  أدوات التاريخ والشهور — كل التواريخ ISO والتوقيت المحلي للجهاز
 * ========================================================================= */
import { MONTH_NAMES_AR } from '../config/config.js';

export function nowISO() { return new Date().toISOString(); }

export function todayISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

/** مفتاح الشهر بصيغة YYYY-MM */
export function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function currentMonthKey() {
  const d = new Date();
  return monthKey(d.getFullYear(), d.getMonth() + 1);
}

export function parseMonthKey(key) {
  const [y, m] = String(key || '').split('-').map(Number);
  return { year: y || 0, month: m || 0 };
}

export function monthLabel(key) {
  const { year, month } = parseMonthKey(key);
  if (!year || !month) return key || '-';
  return `${MONTH_NAMES_AR[month - 1]} ${year}`;
}

export function monthLabelShort(key) {
  const { month } = parseMonthKey(key);
  return MONTH_NAMES_AR[month - 1] || key;
}

export function addMonths(key, delta) {
  const { year, month } = parseMonthKey(key);
  const idx = (year * 12 + (month - 1)) + delta;
  return monthKey(Math.floor(idx / 12), (idx % 12) + 1);
}

export function prevMonthKey(key) { return addMonths(key, -1); }
export function nextMonthKey(key) { return addMonths(key, 1); }

/** أول يوم في الشهر بصيغة ISO كامل */
export function monthStartISO(key) {
  const { year, month } = parseMonthKey(key);
  return new Date(year, month - 1, 1, 0, 0, 0, 0).toISOString();
}

/** أول يوم في الشهر التالي — يُستخدم كحد أعلى حصري */
export function monthEndExclusiveISO(key) {
  return monthStartISO(nextMonthKey(key));
}

export function dateInMonthKey(dateISO, key) {
  if (!dateISO) return false;
  const d = new Date(dateISO);
  if (Number.isNaN(d.getTime())) return false;
  return monthKey(d.getFullYear(), d.getMonth() + 1) === key;
}

export function fmtDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${fmtDate(iso)} - ${t}`;
}

export function yearOf(key) { return parseMonthKey(key).year; }

export function monthsOfYear(year) {
  return Array.from({ length: 12 }, (_, i) => monthKey(year, i + 1));
}

export function ageInDays(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

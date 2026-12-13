/* =========================================================================
 *  الترتيب المعتمد للوحدات: الدور تصاعدياً ثم رقم الشقة ثم المكان
 *  ترتيب واحد يُستخدم في كل الشاشات والتقارير والتصدير.
 * ========================================================================= */

/** مقارنة طبيعية: «2» قبل «10»، والأرقام تُقارن كأرقام */
export function naturalCompare(a, b) {
  const sa = String(a ?? '').trim();
  const sb = String(b ?? '').trim();
  if (sa === sb) return 0;
  const na = Number(sa);
  const nb = Number(sb);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return sa.localeCompare(sb, 'ar-EG', { numeric: true, sensitivity: 'base' });
}

const SIDE_ORDER = { right: 0, left: 1, middle: 2 };

/** الترتيب القانوني للوحدات */
export function compareUnits(a, b) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const floorDiff = (Number(a.floor) || 0) - (Number(b.floor) || 0);
  if (floorDiff !== 0) return floorDiff;
  const noDiff = naturalCompare(a.unitNo, b.unitNo);
  if (noDiff !== 0) return noDiff;
  const sideDiff = (SIDE_ORDER[a.side] ?? 9) - (SIDE_ORDER[b.side] ?? 9);
  if (sideDiff !== 0) return sideDiff;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

export function sortUnits(units) {
  return [...(units || [])].sort(compareUnits);
}

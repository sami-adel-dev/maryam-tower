/* =========================================================================
 *  خدمة الوحدات: إضافة، تعديل، أرشفة، توليد الهيكل، استيراد وتصدير
 *  لا تحذف أي سجل مالي عند تعديل الوحدة (الأرشفة فقط).
 * ========================================================================= */
import { getStore } from '../database/store.js';
import { COLLECTIONS as C, UNIT_STATUS, RESIDENT_TYPE, UNIT_SIDE } from '../config/config.js';
import { newId } from '../utils/id.js';
import { nowISO, currentMonthKey } from '../utils/date.js';
import { computeUnitFee } from './fee.service.js';
import { getSettings } from './settings.service.js';
import { logAudit } from './audit.service.js';
import { requirePermission } from './auth.service.js';

export function unitLabel(unit) {
  if (!unit) return '-';
  if (unit.unitNo) return String(unit.unitNo);
  return `د${unit.floor}-${unit.side === 'left' ? 'يسار' : 'يمين'}`;
}

export function residentNameOf(unit) {
  if (!unit) return '';
  if (unit.residentType === 'tenant') return unit.tenantName || '';
  return unit.ownerName || '';
}

export async function listUnits({ includeArchived = false } = {}) {
  const rows = await getStore().list(C.units);
  const filtered = includeArchived ? rows : rows.filter((u) => !u.archived);
  return filtered.sort((a, b) => (Number(a.floor) - Number(b.floor)) || String(a.unitNo).localeCompare(String(b.unitNo)) || String(a.side).localeCompare(String(b.side)));
}

export function validateUnit(unit) {
  const errors = [];
  const floor = Number(unit.floor);
  if (!Number.isInteger(floor) || floor < 0) errors.push('الدور مطلوب (رقم صحيح)');
  if (unit.unitNo !== undefined && unit.unitNo !== null && String(unit.unitNo).trim() === '' && unit.allowEmptyNumber !== true) {
    // مسموح في حالة الهيكل المبدئي فقط
  }
  if (!Object.keys(UNIT_STATUS).includes(unit.status || 'unset')) errors.push('حالة الوحدة غير صحيحة');
  if (!Object.keys(RESIDENT_TYPE).includes(unit.residentType || 'unset')) errors.push('نوع الساكن غير صحيح');
  if (unit.status === 'occupied' && !residentNameOf(unit)) errors.push('اسم الساكن مطلوب للوحدة الساكنة');
  return errors;
}

export async function saveUnit(input, actor) {
  requirePermission('units.edit');
  const store = getStore();
  const now = nowISO();
  const existing = input.id ? await store.get(C.units, input.id) : null;
  const unit = {
    ...(existing || {}),
    ...input,
    id: input.id || newId('unt'),
    floor: Number(input.floor),
    unitNo: input.unitNo === undefined ? (existing ? existing.unitNo : '') : String(input.unitNo).trim(),
    side: input.side || 'right',
    status: input.status || 'unset',
    residentType: input.residentType || 'unset',
    elevatorUse: input.elevatorUse === true ? true : input.elevatorUse === false ? false : null,
    waterUse: input.waterUse === true ? true : input.waterUse === false ? false : null,
    feeOverrideP: Number.isInteger(input.feeOverrideP) && input.feeOverrideP >= 0 ? input.feeOverrideP : null,
    area: Number(input.area) > 0 ? Number(input.area) : null,
    ownershipShare: Number(input.ownershipShare) > 0 ? Number(input.ownershipShare) : null,
    archived: existing ? !!existing.archived : false,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    updatedBy: actor ? actor.name : null
  };
  unit.residentName = residentNameOf(unit);
  const errors = validateUnit(unit);
  if (errors.length) throw new Error(errors.join(' - '));

  await store.transaction(async (tx) => {
    tx.set(C.units, unit.id, unit);
    const changedResident = !existing || existing.residentName !== unit.residentName ||
      existing.residentType !== unit.residentType;
    if (changedResident && unit.residentName) {
      const rid = newId('res');
      tx.set(C.residents, rid, {
        id: rid, unitId: unit.id, unitNo: unit.unitNo, floor: unit.floor,
        name: unit.residentName, phone: unit.phone1 || '', type: unit.residentType,
        fromMonth: currentMonthKey(), toMonth: null, createdAt: now
      });
      if (existing && existing.residentName) {
        const prev = await tx.list(C.residents, { where: [['unitId', '==', unit.id], ['toMonth', '==', null]] });
        prev.filter((r) => r.name !== unit.residentName).forEach((r) => tx.update(C.residents, r.id, { toMonth: currentMonthKey() }));
      }
    }
  });

  await logAudit({
    action: existing ? 'unit.update' : 'unit.create',
    description: `${existing ? 'تعديل' : 'إضافة'} وحدة ${unitLabel(unit)}`,
    entity: 'units', entityId: unit.id,
    before: existing ? { status: existing.status, residentName: existing.residentName, feeOverrideP: existing.feeOverrideP } : null,
    after: { status: unit.status, residentName: unit.residentName, feeOverrideP: unit.feeOverrideP },
    actor
  });
  return unit;
}

export async function archiveUnit(id, actor) {
  requirePermission('units.archive');
  const store = getStore();
  const unit = await store.get(C.units, id);
  if (!unit) throw new Error('الوحدة غير موجودة');
  await store.update(C.units, id, { archived: true, archivedAt: nowISO(), updatedBy: actor ? actor.name : null });
  await logAudit({ action: 'unit.archive', description: `أرشفة وحدة ${unitLabel(unit)}`, entity: 'units', entityId: id, actor });
  return { ...unit, archived: true };
}

/** توليد هيكل الوحدات (أدوار × شقق لكل دور) بدون أي بيانات مخترعة */
export async function generateUnits({ floorsCount, unitsPerFloor, actor }) {
  requirePermission('units.edit');
  const store = getStore();
  const existing = await store.list(C.units);
  if (existing.length > 0) throw new Error('توجد وحدات بالفعل — احذفها أو استخدم الاستيراد');
  const floors = Math.max(1, Number(floorsCount) || 13);
  const perFloor = Math.max(1, Number(unitsPerFloor) || 2);
  const now = nowISO();
  const sides = ['right', 'left', 'middle'];
  let serial = 0;
  await store.batch((b) => {
    for (let f = 1; f <= floors; f += 1) {
      for (let i = 0; i < perFloor; i += 1) {
        serial += 1;
        const id = newId('unt');
        b.set(C.units, id, {
          id, serial, floor: f, unitNo: '', side: sides[i] || 'middle',
          status: 'unset', residentType: 'unset', elevatorUse: null, waterUse: null,
          ownerName: '', tenantName: '', residentName: '', phone1: '', phone2: '',
          notes: '', area: null, ownershipShare: null, feeOverrideP: null,
          archived: false, createdAt: now, createdBy: actor ? actor.name : null
        });
      }
    }
  });
  await logAudit({ action: 'units.generate', description: `توليد هيكل ${serial} وحدة`, actor });
  return { created: serial };
}

/* ---------------------------- الاستيراد والتصدير -------------------------- */

export const UNIT_IMPORT_HEADERS = [
  'مسلسل', 'الدور', 'رقم الشقة', 'مكان الشقة', 'اسم المالك', 'اسم الساكن',
  'رقم الهاتف الأساسي', 'رقم هاتف إضافي', 'حالة الشقة', 'نوع الساكن',
  'استخدام الأسانسير', 'استخدام المياه', 'المساحة', 'نسبة الملكية', 'ملاحظات'
];

const STATUS_BY_LABEL = {
  'ساكنة': 'occupied', 'مغلقة': 'closed', 'تحت التشطيب': 'finishing', 'غير مباعة': 'unsold', 'غير محددة': 'unset'
};
const TYPE_BY_LABEL = { 'مالك': 'owner', 'مستأجر': 'tenant', 'مغلقة': 'closed', 'غير محدد': 'unset' };

/**
 * قراءة قيم نعم/لا من ملف الاستيراد بأي صيغة معقولة:
 * «يستخدم» / «يستخدم الأسانسير» / «لا يستخدم» / «لا» / «نعم» / yes / no …
 */
export function parseBool(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const s = raw
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')   // تشكيل
    .replace(/[إأآا]/g, 'ا')
    .replace(/\s+/g, ' ')
    .toLowerCase();

  const negative = ['لا', 'غير', 'بدون', 'no', 'false', '0', '✗', 'x', 'ليس'];
  const positive = ['نعم', 'يستخدم', 'مستخدم', 'yes', 'true', '1', '✓', '✔'];

  if (negative.some((w) => s === w || s.startsWith(w + ' ') || s.startsWith(w))) return false;
  if (positive.some((w) => s === w || s.includes(w))) return true;
  return null;
}

/** تحويل صف من ملف Excel إلى وحدة */
export function mapImportRow(row) {
  const statusLabel = String(row['حالة الشقة'] ?? '').trim();
  const typeLabel = String(row['نوع الساكن'] ?? '').trim();
  return {
    serial: Number(row['مسلسل']) || null,
    floor: Number(row['الدور']) || null,
    unitNo: String(row['رقم الشقة'] ?? '').trim(),
    side: /يسار/.test(String(row['مكان الشقة'] ?? '')) ? 'left' : /يمين/.test(String(row['مكان الشقة'] ?? '')) ? 'right' : 'right',
    ownerName: String(row['اسم المالك'] ?? '').trim(),
    tenantName: String(row['اسم الساكن'] ?? '').trim(),
    phone1: String(row['رقم الهاتف الأساسي'] ?? '').trim(),
    phone2: String(row['رقم هاتف إضافي'] ?? '').trim(),
    status: STATUS_BY_LABEL[statusLabel] || 'unset',
    residentType: TYPE_BY_LABEL[typeLabel] || 'unset',
    elevatorUse: parseBool(row['استخدام الأسانسير']),
    waterUse: parseBool(row['استخدام المياه']),
    area: Number(row['المساحة']) || null,
    ownershipShare: Number(row['نسبة الملكية']) || null,
    notes: String(row['ملاحظات'] ?? '').trim()
  };
}

/**
 * استيراد وحدات من صفوف Excel.
 * المطابقة: برقم الشقة إن وُجد، وإلا بالمسلسل، وإلا بالدور + المكان.
 */
export async function importUnits(rows, actor) {
  requirePermission('units.edit');
  const store = getStore();
  const existing = await store.list(C.units);
  const byNo = new Map(existing.filter((u) => u.unitNo).map((u) => [String(u.unitNo), u]));
  const bySerial = new Map(existing.filter((u) => u.serial).map((u) => [Number(u.serial), u]));
  const result = { created: 0, updated: 0, errors: [] };

  for (let i = 0; i < rows.length; i += 1) {
    const raw = rows[i];
    const mapped = mapImportRow(raw);
    if (!mapped.floor) { result.errors.push(`صف ${i + 2}: الدور مطلوب`); continue; }
    if (!mapped.unitNo && !mapped.serial) { result.errors.push(`صف ${i + 2}: رقم الشقة أو المسلسل مطلوب`); continue; }
    if (mapped.status === 'unset' && String(raw['حالة الشقة'] || '').trim()) {
      result.errors.push(`صف ${i + 2}: حالة غير معروفة «${raw['حالة الشقة']}»`);
      continue;
    }
    const match = (mapped.unitNo && byNo.get(mapped.unitNo)) || (mapped.serial && bySerial.get(Number(mapped.serial))) || null;
    try {
      const saved = await saveUnit({ ...(match || {}), ...mapped, id: match ? match.id : undefined, allowEmptyNumber: true }, actor);
      if (match) result.updated += 1; else result.created += 1;
      if (saved.unitNo) byNo.set(String(saved.unitNo), saved);
      if (saved.serial) bySerial.set(Number(saved.serial), saved);
    } catch (e) {
      result.errors.push(`صف ${i + 2}: ${e.message}`);
    }
  }
  await logAudit({
    action: 'units.import',
    description: `استيراد وحدات: ${result.created} جديد، ${result.updated} محدّث`,
    actor
  });
  return result;
}

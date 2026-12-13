/* =========================================================================
 *  تعريف مخطط قاعدة البيانات: الحقول الافتراضية والتحقق من صحة النسخ
 * ========================================================================= */
import { COLLECTIONS } from '../config/config.js';

export const SCHEMA_VERSION = 1;

/** كل مجموعة: الحقول الأساسية المطلوبة للتحقق من النسخ الاحتياطي */
export const COLLECTION_SPEC = {
  [COLLECTIONS.settings]: { required: [], money: [], docIds: ['config'] },
  [COLLECTIONS.units]: { required: ['floor'], money: ['feeOverrideP'] },
  [COLLECTIONS.residents]: { required: ['unitId', 'name'], money: [] },
  [COLLECTIONS.owners]: { required: ['name'], money: [] },
  [COLLECTIONS.tenants]: { required: ['name'], money: [] },
  [COLLECTIONS.months]: { required: ['key', 'year', 'month'], money: ['openingBalanceP'] },
  [COLLECTIONS.monthlyCharges]: { required: ['monthKey', 'unitId'], money: ['feeP', 'paidP', 'exemptP'] },
  [COLLECTIONS.payments]: { required: ['unitId', 'amountP'], money: ['amountP'] },
  [COLLECTIONS.paymentAllocations]: { required: ['paymentId'], money: ['amountP'] },
  [COLLECTIONS.expenses]: { required: ['amountP'], money: ['amountP'] },
  [COLLECTIONS.fundTransactions]: { required: ['type', 'amountP'], money: ['amountP'] },
  [COLLECTIONS.receipts]: { required: ['receiptNo'], money: ['paidP', 'totalDueP', 'remainingP'] },
  [COLLECTIONS.receiptItems]: { required: ['receiptId'], money: ['amountP'] },
  [COLLECTIONS.maintenanceProjects]: { required: ['name'], money: ['totalCostP'] },
  [COLLECTIONS.maintenanceAllocations]: { required: ['projectId', 'unitId'], money: ['amountP', 'paidP'] },
  [COLLECTIONS.deferredDebts]: { required: ['unitId'], money: ['amountP', 'paidP'] },
  [COLLECTIONS.elevatorMaintenance]: { required: ['description'], money: ['totalCostP'] },
  [COLLECTIONS.auditLog]: { required: ['action'], money: [] },
  [COLLECTIONS.users]: { required: ['username', 'roleId'], money: [] },
  [COLLECTIONS.roles]: { required: ['name'], money: [] },
  [COLLECTIONS.permissions]: { required: ['key'], money: [] },
  [COLLECTIONS.counters]: { required: [], money: [] }
};

/** المجموعات التي تُصدَّر في النسخة الاحتياطية */
export const BACKUP_COLLECTIONS = Object.keys(COLLECTION_SPEC);

/** فحص سريع لشكل نسخة احتياطية قبل الاستعادة */
export function validateBackup(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { ok: false, errors: ['الملف ليس كائن JSON صالح'] };
  }
  if (!payload.meta || !payload.collections) {
    return { ok: false, errors: ['الملف لا يحتوي على meta و collections'] };
  }
  if (payload.meta.schemaVersion && payload.meta.schemaVersion > SCHEMA_VERSION) {
    errors.push(`إصدار المخطط في الملف (${payload.meta.schemaVersion}) أحدث من إصدار النظام (${SCHEMA_VERSION})`);
  }
  Object.entries(payload.collections).forEach(([name, rows]) => {
    if (!Array.isArray(rows)) { errors.push(`المجموعة ${name} ليست مصفوفة`); return; }
    const spec = COLLECTION_SPEC[name];
    if (!spec) { errors.push(`مجموعة غير معروفة: ${name}`); return; }
    rows.forEach((row, i) => {
      if (!row || typeof row !== 'object') { errors.push(`${name}[${i}] ليس سجلاً صالحاً`); return; }
      (spec.required || []).forEach((field) => {
        if (row[field] === undefined || row[field] === null || row[field] === '') {
          errors.push(`${name}[${i}] يفتقد الحقل ${field}`);
        }
      });
      (spec.money || []).forEach((field) => {
        if (row[field] !== undefined && row[field] !== null && !Number.isInteger(row[field])) {
          errors.push(`${name}[${i}].${field} ليس عدداً صحيحاً بالقروش`);
        }
      });
    });
  });
  return { ok: errors.length === 0, errors };
}

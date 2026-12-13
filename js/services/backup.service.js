/* =========================================================================
 *  النسخ الاحتياطي والاستعادة — JSON كامل لكل المجموعات
 *  الاستعادة لا تحذف شيئاً قبل تأكيد صريح (mode: replace)
 * ========================================================================= */
import { getStore } from '../database/store.js';
import { BACKUP_COLLECTIONS, SCHEMA_VERSION, validateBackup } from '../database/schema.js';
import { firebaseConfig } from '../config/firebase-config.js';
import { nowISO } from '../utils/date.js';
import { newId } from '../utils/id.js';
import { logAudit } from './audit.service.js';
import { requirePermission } from './auth.service.js';

export async function exportBackup() {
  requirePermission('backup.export');
  const store = getStore();
  const collections = {};
  const counts = {};
  for (const name of BACKUP_COLLECTIONS) {
    const rows = await store.list(name);
    collections[name] = rows;
    counts[name] = rows.length;
  }
  return {
    meta: {
      app: 'BMAS',
      schemaVersion: SCHEMA_VERSION,
      projectId: firebaseConfig.projectId,
      exportedAt: nowISO(),
      counts
    },
    collections
  };
}

export function backupFileName() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `bmas-backup-${stamp}.json`;
}

export { validateBackup };

/**
 * استعادة نسخة. mode = 'merge' (الافتراضي: إضافة الناقص فقط) أو 'replace'.
 */
export async function restoreBackup(payload, { mode = 'merge', actor } = {}) {
  requirePermission('backup.restore');
  const check = validateBackup(payload);
  if (!check.ok) {
    const err = new Error(`ملف غير صالح:\n${check.errors.slice(0, 8).join('\n')}`);
    err.validation = check.errors;
    throw err;
  }
  const store = getStore();
  const report = { added: 0, skipped: 0, deleted: 0, mode };

  if (mode === 'replace') {
    for (const name of BACKUP_COLLECTIONS) {
      const existing = await store.list(name);
      for (let i = 0; i < existing.length; i += 400) {
        const chunk = existing.slice(i, i + 400);
        await store.batch((b) => chunk.forEach((row) => b.remove(name, row.id)));
        report.deleted += chunk.length;
      }
    }
  }

  for (const name of BACKUP_COLLECTIONS) {
    const rows = payload.collections[name] || [];
    if (!rows.length) continue;
    const existingIds = mode === 'replace' ? new Set() : new Set((await store.list(name)).map((r) => r.id));
    const toWrite = rows.filter((r) => r && r.id && !existingIds.has(r.id));
    report.skipped += rows.length - toWrite.length;
    for (let i = 0; i < toWrite.length; i += 400) {
      const chunk = toWrite.slice(i, i + 400);
      await store.batch((b) => chunk.forEach((row) => b.set(name, row.id, row)));
      report.added += chunk.length;
    }
  }

  await logAudit({
    action: 'backup.restore',
    description: `استعادة نسخة احتياطية (${mode}) — ${report.added} سجل`,
    entity: 'backup', entityId: null, after: report, actor
  });
  return report;
}

/** نسخة أمان قبل الاستعادة */
export async function safetyCopy(actor) {
  const payload = await exportBackup();
  await logAudit({ action: 'backup.pre_restore', description: 'نسخة أمان قبل الاستعادة', actor });
  return payload;
}

export async function lastBackupInfo() {
  const store = getStore();
  const rows = await store.list('auditLog', { where: [['action', '==', 'backup.export']], limit: 1, orderBy: [['ts', 'desc']] });
  return rows[0] || null;
}

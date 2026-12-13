/* =========================================================================
 *  سجل العمليات — كل عملية مهمة تُسجَّل مع المستخدم والوقت والتغيير
 *  ملاحظة: مجموعة auditLog للإضافة فقط (قواعد Firestore تمنع التعديل والحذف)
 * ========================================================================= */
import { getStore } from '../database/store.js';
import { COLLECTIONS } from '../config/config.js';
import { newId } from '../utils/id.js';
import { nowISO } from '../utils/date.js';

export function buildAuditEntry({ action, description, entity, entityId, before, after, reason, actor }) {
  return {
    id: newId('aud'),
    action: action || 'unknown',
    description: description || '',
    entity: entity || null,
    entityId: entityId || null,
    before: before === undefined ? null : before,
    after: after === undefined ? null : after,
    reason: reason || null,
    userId: actor ? actor.id : null,
    userName: actor ? (actor.name || actor.username) : 'غير محدد',
    ts: nowISO()
  };
}

/** كتابة السجل داخل معاملة قائمة (نفس ذرّية العملية المالية) */
export function auditInTx(tx, entry) {
  const doc = buildAuditEntry(entry);
  tx.set(COLLECTIONS.auditLog, doc.id, doc);
  return doc;
}

/** كتابة سجل خارج معاملة (لعمليات غير مالية) */
export async function logAudit(entry) {
  const doc = buildAuditEntry(entry);
  await getStore().set(COLLECTIONS.auditLog, doc.id, doc);
  return doc;
}

export async function listAudit({ limit = 300, action } = {}) {
  const opts = { orderBy: [['ts', 'desc']], limit };
  if (action) opts.where = [['action', '==', action]];
  return getStore().list(COLLECTIONS.auditLog, opts);
}

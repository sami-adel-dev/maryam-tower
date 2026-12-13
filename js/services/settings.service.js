/* =========================================================================
 *  إعدادات العقار — قراءة وكتابة مع دمج القيم الافتراضية
 * ========================================================================= */
import { getStore } from '../database/store.js';
import { COLLECTIONS, DEFAULT_SETTINGS } from '../config/config.js';
import { nowISO } from '../utils/date.js';
import { auditInTx } from './audit.service.js';

let cache = null;

function deepMerge(base, extra) {
  const out = { ...base };
  Object.entries(extra || {}).forEach(([k, v]) => {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
      out[k] = { ...base[k], ...v };
    } else if (v !== undefined) {
      out[k] = v;
    }
  });
  return out;
}

export function normalizeSettings(raw) {
  const s = deepMerge(DEFAULT_SETTINGS, raw || {});
  s.fees = { ...DEFAULT_SETTINGS.fees, ...(raw && raw.fees) };
  s.statusFeeRules = { ...DEFAULT_SETTINGS.statusFeeRules, ...(raw && raw.statusFeeRules) };
  s.carryRules = { ...DEFAULT_SETTINGS.carryRules, ...(raw && raw.carryRules) };
  return s;
}

export function clearSettingsCache() { cache = null; }

export async function getSettings({ force = false } = {}) {
  if (cache && !force) return cache;
  const raw = await getStore().get(COLLECTIONS.settings, 'config');
  cache = normalizeSettings(raw);
  return cache;
}

export function settingsFromStoreSync() { return cache ? normalizeSettings(cache) : normalizeSettings(null); }

/**
 * حفظ الإعدادات. تغيير الرسوم لا يمس أي شهر قائم (كل شهر يحمل نسخته المجمدة).
 */
export async function saveSettings(patch, actor) {
  const before = await getSettings({ force: true });
  const after = normalizeSettings({ ...before, ...patch, updatedAt: nowISO(), updatedBy: actor ? actor.name : null });
  await getStore().transaction(async (tx) => {
    tx.set(COLLECTIONS.settings, 'config', after, { merge: false });
    auditInTx(tx, {
      action: 'settings.update',
      description: 'تعديل إعدادات العقار أو الرسوم',
      entity: 'settings',
      entityId: 'config',
      before: { fees: before.fees, statusFeeRules: before.statusFeeRules, carryRules: before.carryRules, buildingName: before.buildingName },
      after: { fees: after.fees, statusFeeRules: after.statusFeeRules, carryRules: after.carryRules, buildingName: after.buildingName },
      actor
    });
  });
  cache = after;
  return after;
}

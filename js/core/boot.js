/* =========================================================================
 *  تحديد حالة الإقلاع: بيانات موجودة / قاعدة فارغة / خطأ قراءة
 *  لا يُعامَل خطأ القراءة أبداً كقاعدة فارغة.
 * ========================================================================= */
import { COLLECTIONS } from '../config/config.js';

/**
 * @returns {Promise<{state:'ready'|'empty'|'offline-cache'|'error', units:number, months:number, error:string|null}>}
 */
export async function readBootState(store) {
  const count = async (name) => (await store.listServer(name, { limit: 5 })).length;

  try {
    const [units, months] = await Promise.all([count(COLLECTIONS.units), count(COLLECTIONS.months)]);
    return { state: units === 0 && months === 0 ? 'empty' : 'ready', units, months, error: null, source: 'server' };
  } catch (serverError) {
    // تعذّرت قراءة الخادم (انقطاع أو قواعد): نقرأ الكاش ونوضّح المصدر
    try {
      const [units, months] = await Promise.all([
        store.listCache(COLLECTIONS.units, { limit: 5 }),
        store.listCache(COLLECTIONS.months, { limit: 5 })
      ]);
      if (units.length || months.length) {
        return {
          state: 'offline-cache', units: units.length, months: months.length,
          error: serverError.message || String(serverError), source: 'cache'
        };
      }
      return { state: 'error', units: 0, months: 0, error: serverError.message || String(serverError), source: 'none' };
    } catch (cacheError) {
      return { state: 'error', units: 0, months: 0, error: `${serverError.message} / ${cacheError.message}`, source: 'none' };
    }
  }
}

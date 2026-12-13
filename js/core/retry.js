/* =========================================================================
 *  إعادة محاولة العمليات التي تفشل بسبب سباق المصادقة (permission-denied)
 * ========================================================================= */

export function isPermissionError(err) {
  const msg = String((err && (err.message || err.code)) || '');
  return /permission|insufficient|unauthenticated/i.test(msg);
}

/**
 * ينفّذ fn مع إعادة محاولة محدودة عند أخطاء الصلاحيات فقط.
 * @param {Function} fn
 * @param {{delays?:number[], onRetry?:Function}} options
 */
export async function retryOnPermission(fn, { delays = [0, 400, 900, 1800], onRetry = null } = {}) {
  let lastError = null;
  for (let i = 0; i < delays.length; i += 1) {
    if (delays[i]) await new Promise((r) => setTimeout(r, delays[i]));
    try {
      return await fn(i);
    } catch (e) {
      lastError = e;
      if (!isPermissionError(e)) throw e;
      if (onRetry) onRetry(i + 1, e);
    }
  }
  throw lastError;
}

/** انتظار قصير حتى يصبح رمز المصادقة متاحاً لعميل Firestore */
export async function warmAuthToken(user, timeoutMs = 3000) {
  if (!user || typeof user.getIdToken !== 'function') return false;
  try {
    const ok = await Promise.race([
      user.getIdToken().then(() => true).catch(() => false),
      new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs))
    ]);
    return ok === true;
  } catch (e) {
    return false;
  }
}

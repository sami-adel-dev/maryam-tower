/* توليد معرفات فريدة على العميل (تعمل داخل المعاملات) */
export function newId(prefix = '') {
  let uuid;
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    uuid = globalThis.crypto.randomUUID();
  } else {
    uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
  return prefix ? `${prefix}_${uuid}` : uuid;
}

/** معرف مركّب ثابت لمنع التكرار (شهر + وحدة) */
export function compositeId(...parts) {
  return parts.filter((p) => p !== undefined && p !== null && p !== '')
    .map((p) => String(p).replace(/[/#[\]]/g, '-'))
    .join('__');
}

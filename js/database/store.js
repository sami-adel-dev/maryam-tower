/* =========================================================================
 *  طبقة الوصول لقاعدة البيانات — واجهة واحدة فوق Firestore (Modular SDK)
 *  ---------------------------------------------------------------------
 *  كل الكود يتعامل مع هذه الطبقة فقط ولا يستورد SDK مباشرة.
 *  تُبنى بنفس الشكل في المتصفح وفي الاختبارات (محاكي Firestore).
 * ========================================================================= */

const CHUNK = 10; // حد عمليات in في Firestore

export function createStore(db, sdk) {
  const {
    collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
    query, where, orderBy, limit, runTransaction, writeBatch, documentId
  } = sdk;

  const col = (name) => collection(db, name);
  const ref = (name, id) => doc(db, name, String(id));
  const toObj = (snap) => (snap.exists() ? { id: snap.id, ...snap.data() } : null);
  const snapList = (snap) => { const out = []; snap.forEach((d) => out.push({ id: d.id, ...d.data() })); return out; };

  function buildQuery(name, opts = {}) {
    const parts = [];
    (opts.where || []).forEach(([field, op, value]) => parts.push(where(field, op, value)));
    (opts.orderBy || []).forEach(([field, dir]) => parts.push(orderBy(field, dir || 'asc')));
    if (opts.limit) parts.push(limit(opts.limit));
    // orderBy(__name__) يضمن إرجاع Query حقيقية (لا CollectionReference) داخل المعاملات
    if (parts.length === 0) parts.push(orderBy(documentId()));
    return query(col(name), ...parts);
  }

  const store = {
    raw: db,
    sdk,

    async get(name, id) {
      if (id === undefined || id === null || id === '') return null;
      return toObj(await getDoc(ref(name, id)));
    },

    async list(name, opts = {}) {
      return snapList(await getDocs(buildQuery(name, opts)));
    },

    async all(name) { return store.list(name); },

    /** قراءة من الخادم حصراً — تفشل بوضوح عند انقطاع الاتصال (لا تُخفي الخطأ) */
    async listServer(name, opts = {}) {
      return snapList(await getDocs(buildQuery(name, opts), { source: 'server' }));
    },

    /** قراءة من الكاش المحلي حصراً */
    async listCache(name, opts = {}) {
      return snapList(await getDocs(buildQuery(name, opts), { source: 'cache' }));
    },

    async where(name, field, op, value, opts = {}) {
      return store.list(name, { ...opts, where: [[field, op, value], ...(opts.where || [])] });
    },

    async getMany(name, ids) {
      const unique = [...new Set((ids || []).filter(Boolean))];
      const out = [];
      for (let i = 0; i < unique.length; i += CHUNK) {
        const chunk = unique.slice(i, i + CHUNK);
        const q = query(col(name), where(documentId(), 'in', chunk.map(String)));
        snapList(await getDocs(q)).forEach((r) => out.push(r));
      }
      return out;
    },

    async set(name, id, data, { merge = false } = {}) {
      await setDoc(ref(name, id), data, { merge });
      return { id: String(id), ...data };
    },

    async add(name, data) {
      const r = await addDoc(col(name), data);
      return { id: r.id, ...data };
    },

    async update(name, id, patch) {
      await updateDoc(ref(name, id), patch);
      return { id: String(id), ...patch };
    },

    async remove(name, id) { await deleteDoc(ref(name, id)); },

    /** معاملة ذرّية — كل القراءات قبل كل الكتابات */
    async transaction(fn) {
      return runTransaction(db, async (t) => {
        const tx = {
          async get(name, id) {
            if (id === undefined || id === null || id === '') return null;
            return toObj(await t.get(ref(name, id)));
          },
          // ملاحظة: SDK الحالي يسمح بقراءة المستندات فقط داخل المعاملة (لا استعلامات)
          async getMany(name, ids) {
            const unique = [...new Set((ids || []).filter(Boolean))];
            const docs = await Promise.all(unique.map((id) => t.get(ref(name, id))));
            return docs.map(toObj).filter(Boolean);
          },
          set(name, id, data, options = {}) {
            t.set(ref(name, id), data, options);
            return { id: String(id), ...data };
          },
          update(name, id, patch) { t.update(ref(name, id), patch); },
          remove(name, id) { t.delete(ref(name, id)); }
        };
        return fn(tx);
      });
    },

    /** دفعة كتابة ذرّية بدون قراءات */
    async batch(fn) {
      const b = writeBatch(db);
      let ops = 0;
      const api = {
        set(name, id, data, options = {}) { b.set(ref(name, id), data, options); ops += 1; },
        update(name, id, patch) { b.update(ref(name, id), patch); ops += 1; },
        remove(name, id) { b.delete(ref(name, id)); ops += 1; }
      };
      const result = await fn(api);
      if (ops) await b.commit();
      return result;
    }
  };

  return store;
}

/* حاوية واحدة للـ store تُهيأ عند الإقلاع أو في الاختبارات */
let current = null;
export function setStore(s) { current = s; }
export function getStore() {
  if (!current) {
    const err = new Error('قاعدة البيانات غير مهيأة بعد');
    err.code = 'STORE_NOT_READY';
    throw err;
  }
  return current;
}
export function hasStore() { return !!current; }

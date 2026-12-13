/* متجر وهمي في الذاكرة — لاختبار عرض الشاشات فقط (ليس لاختبار المحاسبة) */
export function createFakeStore() {
  const data = new Map();
  const col = (n) => { if (!data.has(n)) data.set(n, new Map()); return data.get(n); };
  const match = (doc, where = []) => where.every(([f, op, v]) => {
    const val = doc[f];
    if (op === '==') return val === v;
    if (op === '<') return String(val) < String(v);
    if (op === '<=') return String(val) <= String(v);
    if (op === '>') return String(val) > String(v);
    if (op === 'in') return v.includes(val);
    return true;
  });
  const api = {
    async get(n, id) { return col(n).get(String(id)) || null; },
    async list(n, opts = {}) {
      let rows = [...col(n).values()].filter((d) => match(d, opts.where));
      if (opts.orderBy) {
        const [f, dir] = opts.orderBy[0];
        rows.sort((a, b) => (String(a[f]) < String(b[f]) ? -1 : 1) * (dir === 'desc' ? -1 : 1));
      }
      if (opts.limit) rows = rows.slice(0, opts.limit);
      return rows.map((r) => ({ ...r }));
    },
    async where(n, f, op, v, opts = {}) { return api.list(n, { ...opts, where: [[f, op, v]] }); },
    async listServer(n, opts = {}) {
      if (api.failServer) { const e = new Error('server unavailable'); e.code = 'unavailable'; throw e; }
      return api.list(n, opts);
    },
    async listCache(n, opts = {}) { return api.list(n, opts); },
    failServer: false,
    async getMany(n, ids) { return (ids || []).map((id) => col(n).get(String(id))).filter(Boolean).map((r) => ({ ...r })); },
    async set(n, id, doc) { col(n).set(String(id), { ...doc, id: String(id) }); return { ...doc, id: String(id) }; },
    async add(n, doc) { const id = `id${col(n).size + 1}`; return api.set(n, id, doc); },
    async update(n, id, patch) { const cur = col(n).get(String(id)) || {}; col(n).set(String(id), { ...cur, ...patch }); },
    async remove(n, id) { col(n).delete(String(id)); },
    async transaction(fn) {
      const tx = {
        get: api.get, list: api.list, getMany: api.getMany, set: api.set, update: api.update, remove: api.remove
      };
      return fn(tx);
    },
    async batch(fn) { return fn({ set: api.set, update: api.update, remove: api.remove }); },
    raw: null
  };
  return api;
}

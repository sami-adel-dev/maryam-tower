/* موجّه بسيط بالهاش */
const routes = new Map();
let current = null;

export function register(id, handler) { routes.set(id, handler); }

export function navigate(id, params = {}) {
  const target = `#/${id}${params && Object.keys(params).length ? '?' + new URLSearchParams(params).toString() : ''}`;
  if (location.hash === target) { render(); } else { location.hash = target; }
}

export function parseHash() {
  const raw = (location.hash || '#/dashboard').replace(/^#\/?/, '');
  const [id, qs] = raw.split('?');
  return { id: id || 'dashboard', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

export async function render() {
  const { id, params } = parseHash();
  const handler = routes.get(id) || routes.get('dashboard');
  const old = document.getElementById('view');
  if (!handler || !old) return;
  // عقدة جديدة في كل تنقّل: تمنع تراكم مستمعي الأحداث وتُبقي الشاشة مستقلة
  const view = old.cloneNode(false);
  old.parentNode.replaceChild(view, old);
  current = id;
  document.querySelectorAll('.nav-link-custom').forEach((el) => {
    el.classList.toggle('active', el.dataset.route === id);
  });
  view.innerHTML = '<div class="loading"><span class="spinner-border spinner-border-sm"></span> جارٍ التحميل…</div>';
  try {
    await handler(view, params);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="alert alert-danger">تعذّر تحميل الشاشة: ${e.message || e}</div>`;
  }
}

export function startRouter() {
  window.addEventListener('hashchange', render);
  render();
}
export function currentRoute() { return current; }

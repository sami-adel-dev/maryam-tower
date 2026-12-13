/* أدوات DOM صغيرة: إنشاء عناصر، هروب النصوص، أحداث */
export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function qs(sel, root = document) { return root.querySelector(sel); }

/** كتابة HTML بأمان: لا يفشل إذا كان العنصر غير موجود (شاشة تغيّرت أثناء عملية غير متزامنة) */
export function setHTML(sel, markup, root = document) {
  const el = typeof sel === 'string' ? root.querySelector(sel) : sel;
  if (!el) return false;
  el.innerHTML = markup;
  return true;
}

/** تعيين نص/خصائص زر بأمان */
export function setBusy(button, busy, busyText = 'جارٍ…', idleText = null) {
  if (!button) return;
  if (busy) {
    if (!button.dataset.idleHtml) button.dataset.idleHtml = button.innerHTML;
    button.disabled = true;
    button.textContent = busyText;
  } else {
    button.disabled = false;
    if (button.dataset.idleHtml) button.innerHTML = button.dataset.idleHtml;
    else if (idleText) button.textContent = idleText;
  }
}
export function qsa(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

export function on(root, eventName, selector, handler) {
  root.addEventListener(eventName, (ev) => {
    const target = ev.target.closest(selector);
    if (target && root.contains(target)) handler(ev, target);
  });
}

export function html(strings, ...values) {
  return strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '');
}

export function val(sel, root = document) {
  const el = typeof sel === 'string' ? qs(sel, root) : sel;
  return el ? el.value : '';
}

export function checked(sel, root = document) {
  const el = typeof sel === 'string' ? qs(sel, root) : sel;
  return !!(el && el.checked);
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function download(filename, content, mime = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function emptyState(title, hint = '', icon = 'inbox') {
  return `<div class="empty-state"><i class="bi bi-${icon}"></i><h6>${esc(title)}</h6>${hint ? `<p>${esc(hint)}</p>` : ''}</div>`;
}

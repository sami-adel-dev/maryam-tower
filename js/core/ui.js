/* =========================================================================
 *  مكونات واجهة مشتركة: إشعارات، نوافذ، جداول، تأكيد
 * ========================================================================= */
import { esc, qs, qsa } from '../utils/dom.js';

export function toast(message, type = 'success', ms = 3200) {
  const host = qs('#toastHost') || document.body;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<i class="bi bi-${type === 'error' ? 'exclamation-triangle' : type === 'info' ? 'info-circle' : 'check-circle'}"></i><span>${esc(message)}</span>`;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); }, ms);
}

export function errorToast(err) {
  const msg = err && err.code === 'PERMISSION_DENIED'
    ? 'لا تملك صلاحية لهذه العملية'
    : (err && err.message) || 'حدث خطأ غير متوقع';
  toast(msg, 'error', 5000);
}

export function modal({ title, body, size = '', okText = 'حفظ', cancelText = 'إلغاء', onOk, footer = true, onOpen }) {
  const host = qs('#modalHost');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop-custom';
  wrap.innerHTML = `
    <div class="modal-box ${size}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h5>${esc(title)}</h5>
        <button type="button" class="btn-close-custom" data-close><i class="bi bi-x-lg"></i></button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">
        <button type="button" class="btn btn-light" data-close>${esc(cancelText)}</button>
        <button type="button" class="btn btn-primary" data-ok>${esc(okText)}</button>
      </div>` : ''}
    </div>`;
  host.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', (ev) => {
    if (ev.target === wrap || ev.target.closest('[data-close]')) close();
  });
  if (onOk) {
    wrap.querySelector('[data-ok]').addEventListener('click', async () => {
      const btn = wrap.querySelector('[data-ok]');
      btn.disabled = true;
      try {
        const keep = await onOk(wrap, close);
        if (keep !== false) close();
      } catch (e) { errorToast(e); } finally { btn.disabled = false; }
    });
  }
  if (onOpen) onOpen(wrap);
  return { el: wrap, close };
}

export function confirmDialog({ title = 'تأكيد', message, okText = 'تأكيد', danger = false, requireReason = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const body = `<p class="mb-2">${esc(message)}</p>
      ${requireReason ? '<label class="form-label">السبب (مطلوب)</label><textarea class="form-control" data-reason rows="2"></textarea>' : ''}`;
    const m = modal({
      title, body, okText,
      onOk: (wrap, close) => {
        let reason = null;
        if (requireReason) {
          reason = wrap.querySelector('[data-reason]').value.trim();
          if (!reason) throw new Error('السبب مطلوب');
        }
        settled = true; resolve({ ok: true, reason }); close();
        return false;
      }
    });
    m.el.addEventListener('click', (ev) => {
      if ((ev.target === m.el || ev.target.closest('[data-close]')) && !settled) resolve({ ok: false });
    });
    if (danger) m.el.querySelector('[data-ok]').classList.add('btn-danger');
  });
}

/**
 * جدول بيانات موحد.
 * columns: [{key, label, className, render(row), footer}]
 */
export function table({ columns, rows, empty = 'لا توجد بيانات', footer = null, rowClass = null, id = '' }) {
  if (!rows || rows.length === 0) {
    return `<div class="empty-state"><i class="bi bi-inbox"></i><h6>${esc(empty)}</h6></div>`;
  }
  const head = columns.map((c) => `<th class="${c.className || ''}">${esc(c.label)}</th>`).join('');
  const body = rows.map((row, i) => {
    const cells = columns.map((c) => {
      const value = c.render ? c.render(row, i) : esc(row[c.key] ?? '');
      return `<td class="${c.className || ''}">${value}</td>`;
    }).join('');
    const cls = rowClass ? rowClass(row) : '';
    return `<tr class="${cls}" data-row-index="${i}">${cells}</tr>`;
  }).join('');
  const foot = footer ? `<tfoot><tr>${footer.map((f) => `<th class="${f.className || ''}">${f.value}</th>`).join('')}</tr></tfoot>` : '';
  return `<div class="table-wrap"><table class="data-table" ${id ? `id="${id}"` : ''}><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
}

export function statCard({ label, value, sub = '', icon = 'graph-up', tone = 'primary' }) {
  return `<div class="stat-card tone-${tone}">
    <div class="stat-icon"><i class="bi bi-${icon}"></i></div>
    <div class="stat-body"><span class="stat-label">${esc(label)}</span>
      <strong class="stat-value">${value}</strong>
      ${sub ? `<span class="stat-sub">${sub}</span>` : ''}</div>
  </div>`;
}

export function sectionCard({ title, actions = '', body, id = '' }) {
  return `<section class="card-panel" ${id ? `id="${id}"` : ''}>
    ${title ? `<header class="card-head"><h6>${esc(title)}</h6><div class="card-actions">${actions}</div></header>` : ''}
    <div class="card-body">${body}</div>
  </section>`;
}

export function badge(text, tone = 'muted') { return `<span class="badge-pill badge-${tone}">${esc(text)}</span>`; }

export function spinner() { return `<div class="loading"><span class="spinner-border spinner-border-sm"></span> جارٍ التحميل…</div>`; }

export function readForm(root) {
  const out = {};
  qsa('[name]', root).forEach((el) => {
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'number') out[el.name] = el.value === '' ? null : Number(el.value);
    else out[el.name] = el.value;
  });
  return out;
}

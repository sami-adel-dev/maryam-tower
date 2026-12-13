/* مركز طباعة الإيصالات */
import { loadSnapshot } from '../services/query.service.js';
import { cancelReceipt, markReceiptPrinted } from '../services/accounting.service.js';
import { getSettings } from '../services/settings.service.js';
import { buildReceiptHTML, printReceiptHTML } from '../printing/receipt.js';
import { state } from '../core/state.js';
import { table, modal, toast, errorToast, confirmDialog, sectionCard, badge } from '../core/ui.js';
import { fmt } from '../utils/money.js';
import { esc, qs } from '../utils/dom.js';
import { fmtDate, monthLabel } from '../utils/date.js';
import { methodLabel } from './shared.js';
import { can } from '../services/auth.service.js';
import { exportRows } from '../utils/excel.js';

let search = '';

export default async function receiptsModule(view) {
  const [snap, settings] = await Promise.all([loadSnapshot(), getSettings()]);
  const receipts = snap.receipts.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const filtered = receipts.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return [r.receiptNo, r.unitNo, r.payerName, String(r.paidP / 100)].some((v) => String(v || '').toLowerCase().includes(q));
  });

  view.innerHTML = `
    ${sectionCard({
      title: `الإيصالات (${receipts.length})`,
      actions: `<input class="form-control form-control-sm" style="max-width:220px" id="rcpSearch" placeholder="بحث برقم الإيصال أو الشقة…" value="${esc(search)}" />
        <button class="btn btn-sm btn-outline-primary" id="btnExportRcp"><i class="bi bi-download"></i> تصدير</button>`,
      body: table({
        columns: [
          { label: 'رقم الإيصال', render: (r) => `<strong>${esc(r.receiptNo)}</strong>` },
          { label: 'التاريخ', render: (r) => fmtDate(r.date) },
          { label: 'الشقة', render: (r) => esc(r.unitNo) },
          { label: 'الدافع', render: (r) => esc(r.payerName || '-') },
          { label: 'الشهر', render: (r) => esc(monthLabel(r.monthKey)) },
          { label: 'المدفوع', className: 'num', render: (r) => fmt(r.paidP, { decimals: 0 }) },
          { label: 'المتبقي', className: 'num', render: (r) => fmt(r.remainingP, { decimals: 0 }) },
          { label: 'الطريقة', render: (r) => esc(methodLabel(r.method)) },
          { label: 'الحالة', render: (r) => (r.status === 'cancelled' ? '<span class="badge-pill badge-muted">ملغى</span>' : '<span class="badge-pill badge-success">سارٍ</span>') },
          { label: 'الطباعة', render: (r) => (r.reprintCount ? `<span class="text-muted small">${r.reprintCount}</span>` : '-') },
          { label: '', render: (r) => `
            ${can('receipts.print') ? `<button class="btn-icon" data-print="${r.id}" title="طباعة"><i class="bi bi-printer"></i></button>` : ''}
            ${can('receipts.cancel') && r.status !== 'cancelled' ? `<button class="btn-icon danger" data-cancel="${r.id}" title="إلغاء"><i class="bi bi-x-circle"></i></button>` : ''}` }
        ],
        rows: filtered,
        empty: 'لا توجد إيصالات'
      })
    })}`;

  view.querySelector('#rcpSearch').addEventListener('input', (ev) => { search = ev.target.value; receiptsModule(view); });
  view.querySelector('#btnExportRcp').addEventListener('click', () => exportRows(filtered, [
    { label: 'رقم الإيصال', value: (r) => r.receiptNo }, { label: 'التاريخ', value: (r) => r.date },
    { label: 'الشقة', value: (r) => r.unitNo }, { label: 'الدافع', value: (r) => r.payerName },
    { label: 'المدفوع', value: (r) => r.paidP / 100 }, { label: 'الحالة', value: (r) => r.status }
  ], 'الإيصالات.xlsx', 'الإيصالات'));

  view.addEventListener('click', async (ev) => {
    const printBtn = ev.target.closest('[data-print]');
    const cancelBtn = ev.target.closest('[data-cancel]');
    if (printBtn) {
      const receipt = receipts.find((r) => r.id === printBtn.dataset.print);
      const items = snap.receiptItems.filter((i) => i.receiptId === receipt.id).sort((a, b) => a.position - b.position);
      const unit = snap.units.find((u) => u.id === receipt.unitId);
      showReceipt(receipt, items, settings, unit, snap);
    } else if (cancelBtn) {
      const res = await confirmDialog({ title: 'إلغاء إيصال', message: 'سيتم إلغاء الدفعة وإنشاء حركة عكسية في الصندوق. يُحفظ الإيصال الأصلي في السجل.', okText: 'إلغاء الإيصال', requireReason: true, danger: true });
      if (!res.ok) return;
      try { await cancelReceipt({ receiptId: cancelBtn.dataset.cancel, reason: res.reason, actor: state.user }); toast('تم إلغاء الإيصال'); receiptsModule(view); }
      catch (e) { errorToast(e); }
    }
  });
}

function showReceipt(receipt, items, settings, unit, snap) {
  const html = buildReceiptHTML({ receipt, items, settings, unit, copies: 1 });
  modal({
    title: `الإيصال ${receipt.receiptNo}`,
    size: 'modal-lg',
    okText: 'طباعة',
    cancelText: 'إغلاق',
    body: `<div class="receipt-preview">${html}</div>`,
    onOk: async (wrap, close) => {
      printReceiptHTML(html, 1);
      try { await markReceiptPrinted({ receiptId: receipt.id, actor: state.user }); } catch (e) { /* ignore */ }
      close();
    }
  });
}

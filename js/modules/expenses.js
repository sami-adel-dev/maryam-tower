/* المصروفات */
import { addExpense, cancelExpense } from '../services/accounting.service.js';
import { loadSnapshot } from '../services/query.service.js';
import { state } from '../core/state.js';
import { table, modal, toast, errorToast, confirmDialog, sectionCard, statCard } from '../core/ui.js';
import { fmt, parseAmountInput } from '../utils/money.js';
import { esc, qs } from '../utils/dom.js';
import { fmtDate, monthLabel, todayISO } from '../utils/date.js';
import { categoryLabel, methodLabel, statusBadge } from './shared.js';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../config/config.js';
import { can } from '../services/auth.service.js';
import { exportRows } from '../utils/excel.js';

export default async function expensesModule(view) {
  const snap = await loadSnapshot();
  const monthExpenses = snap.expenses.filter((e) => e.monthKey === state.monthKey);
  const active = monthExpenses.filter((e) => e.status !== 'cancelled');
  const totalP = active.reduce((a, e) => a + e.amountP, 0);

  view.innerHTML = `
    <div class="stats-grid">
      ${statCard({ label: 'مصروفات الشهر', value: fmt(totalP, { decimals: 0 }), icon: 'receipt-cutoff', tone: 'warning' })}
      ${statCard({ label: 'عدد البنود', value: active.length, icon: 'list-ol', tone: 'primary' })}
    </div>
    ${sectionCard({
      title: `مصروفات ${monthLabel(state.monthKey)}`,
      actions: `${can('expenses.create') ? '<button class="btn btn-sm btn-primary" id="btnAddExpense"><i class="bi bi-plus-lg"></i> مصروف جديد</button>' : ''}
        <button class="btn btn-sm btn-outline-primary" id="btnExportExp"><i class="bi bi-download"></i> تصدير</button>`,
      body: table({
        columns: [
          { label: 'التاريخ', render: (e) => fmtDate(e.date) },
          { label: 'البيان', render: (e) => esc(e.name) },
          { label: 'التصنيف', render: (e) => esc(categoryLabel(e.category)) },
          { label: 'المبلغ', className: 'num', render: (e) => `<span class="${e.status === 'cancelled' ? 'text-muted text-decoration-line-through' : 'amount-neg'}">${fmt(e.amountP, { decimals: 0 })}</span>` },
          { label: 'الجهة', render: (e) => esc(e.vendor || '-') },
          { label: 'الطريقة', render: (e) => esc(methodLabel(e.method)) },
          { label: 'الفاتورة', render: (e) => esc(e.invoiceNo || '-') },
          { label: 'الحالة', render: (e) => (e.status === 'cancelled' ? '<span class="badge-pill badge-muted">ملغى</span>' : '<span class="badge-pill badge-success">سارٍ</span>') },
          { label: '', render: (e) => (can('expenses.cancel') && e.status !== 'cancelled' ? `<button class="btn-icon danger" data-cancel="${e.id}" title="إلغاء"><i class="bi bi-x-circle"></i></button>` : '') }
        ],
        rows: monthExpenses.sort((a, b) => String(b.date).localeCompare(String(a.date))),
        empty: 'لا توجد مصروفات هذا الشهر'
      })
    })}`;

  const b = view.querySelector('#btnAddExpense'); if (b) b.addEventListener('click', () => expenseDialog(view));
  view.querySelector('#btnExportExp').addEventListener('click', () => exportRows(monthExpenses, [
    { label: 'التاريخ', value: (e) => e.date }, { label: 'البيان', value: (e) => e.name },
    { label: 'التصنيف', value: (e) => categoryLabel(e.category) }, { label: 'المبلغ', value: (e) => e.amountP / 100 },
    { label: 'الجهة', value: (e) => e.vendor || '' }, { label: 'الحالة', value: (e) => e.status }
  ], `المصروفات-${state.monthKey}.xlsx`, 'المصروفات'));

  view.addEventListener('click', async (ev) => {
    const c = ev.target.closest('[data-cancel]');
    if (!c) return;
    const res = await confirmDialog({ title: 'إلغاء مصروف', message: 'سيُسجَّل مصروف عكسي في الصندوق مع الاحتفاظ بالسجل الأصلي.', okText: 'إلغاء المصروف', requireReason: true, danger: true });
    if (!res.ok) return;
    try { await cancelExpense({ expenseId: c.dataset.cancel, reason: res.reason, actor: state.user }); toast('تم إلغاء المصروف'); expensesModule(view); }
    catch (e) { errorToast(e); }
  });
}

function expenseDialog(view) {
  modal({
    title: 'تسجيل مصروف',
    body: `<div class="form-grid">
      <div><label class="form-label">التاريخ</label><input type="date" class="form-control" id="expDate" value="${todayISO()}" /></div>
      <div><label class="form-label">اسم المصروف</label><input class="form-control" id="expName" required /></div>
      <div><label class="form-label">التصنيف</label><select class="form-select" id="expCat">
        ${Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="form-label">المبلغ (ج.م)</label><input type="number" step="0.01" class="form-control" id="expAmount" required /></div>
      <div><label class="form-label">الجهة / المورد</label><input class="form-control" id="expVendor" /></div>
      <div><label class="form-label">طريقة الدفع</label><select class="form-select" id="expMethod">
        ${Object.entries(PAYMENT_METHODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="form-label">رقم الفاتورة</label><input class="form-control" id="expInvoice" /></div>
      <div class="full"><label class="form-label">ملاحظات</label><input class="form-control" id="expNotes" /></div>
    </div>`,
    onOk: async (wrap) => {
      const amountP = parseAmountInput(wrap.querySelector('#expAmount').value);
      const name = wrap.querySelector('#expName').value.trim();
      if (!name) throw new Error('اسم المصروف مطلوب');
      if (!amountP) throw new Error('أدخل مبلغاً صحيحاً');
      try {
        await addExpense({
          date: wrap.querySelector('#expDate').value, name,
          category: wrap.querySelector('#expCat').value, amountP,
          vendor: wrap.querySelector('#expVendor').value, method: wrap.querySelector('#expMethod').value,
          invoiceNo: wrap.querySelector('#expInvoice').value, notes: wrap.querySelector('#expNotes').value,
          monthKey: state.monthKey, actor: state.user
        });
        toast('تم تسجيل المصروف وخصمه من الصندوق');
        expensesModule(view);
      } catch (e) { errorToast(e); return false; }
    }
  });
}

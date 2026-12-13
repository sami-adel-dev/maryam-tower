/* التحصيل: دفع كامل/جزئي/متعدد البنود + سجل الدفعات */
import { recordPayment, loadUnitDues, cancelPayment, paymentCandidates } from '../services/accounting.service.js';
import { listUnits, unitLabel } from '../services/units.service.js';
import { loadSnapshot, computeMonthSummary } from '../services/query.service.js';
import { state } from '../core/state.js';
import { table, modal, toast, errorToast, confirmDialog, sectionCard, statCard } from '../core/ui.js';
import { fmt, toP, parseAmountInput } from '../utils/money.js';
import { esc, qs } from '../utils/dom.js';
import { fmtDate, monthLabel } from '../utils/date.js';
import { statusBadge, methodLabel } from './shared.js';
import { PAYMENT_METHODS } from '../config/config.js';
import { can } from '../services/auth.service.js';
import { exportRows } from '../utils/excel.js';
import { todayISO } from '../utils/date.js';

export default async function paymentsModule(view) {
  const [units, snap] = await Promise.all([listUnits(), loadSnapshot()]);
  const summary = computeMonthSummary(state.monthKey, snap);
  const payments = snap.payments.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 200);

  view.innerHTML = `
    <div class="stats-grid">
      ${statCard({ label: 'محصل هذا الشهر', value: fmt(summary.collectedP, { decimals: 0 }), icon: 'cash-coin', tone: 'success' })}
      ${statCard({ label: 'المتبقي', value: fmt(summary.remainingP, { decimals: 0 }), icon: 'exclamation-circle', tone: 'danger' })}
      ${statCard({ label: 'عدد الدفعات', value: payments.filter((p) => p.monthKey === state.monthKey && p.status !== 'cancelled').length, icon: 'list-ol', tone: 'primary' })}
    </div>
    ${sectionCard({
      title: `جدول التحصيل — ${monthLabel(state.monthKey)}`,
      actions: `
        ${can('payments.create') ? '<button class="btn btn-sm btn-primary" id="btnCollect"><i class="bi bi-cash-coin"></i> تسجيل دفعة</button>' : ''}
        <button class="btn btn-sm btn-outline-primary" id="btnExportPay"><i class="bi bi-download"></i> تصدير</button>`,
      body: table({
        columns: [
          { label: 'الشقة', render: (r) => `<strong>${esc(r.unitNo)}</strong>` },
          { label: 'الساكن', render: (r) => esc(r.residentName || '-') },
          { label: 'النوع', render: (r) => esc(r.unit.residentType === 'tenant' ? 'مستأجر' : r.unit.residentType === 'owner' ? 'مالك' : '-') },
          { label: 'الرسوم', className: 'num', render: (r) => fmt(r.feeP, { decimals: 0 }) },
          { label: 'ديون سابقة', className: 'num', render: (r) => fmt(r.previousDebtP, { decimals: 0 }) },
          { label: 'إجمالي المطلوب', className: 'num', render: (r) => fmt(r.totalDueP, { decimals: 0 }) },
          { label: 'المدفوع', className: 'num', render: (r) => fmt(r.paidP, { decimals: 0 }) },
          { label: 'المتبقي', className: 'num', render: (r) => `<span class="${r.remainingP ? 'amount-neg' : ''}">${fmt(r.remainingP, { decimals: 0 })}</span>` },
          { label: 'الحالة', render: (r) => statusBadge(r.status) },
          { label: 'طريقة الدفع', render: (r) => esc(r.method ? methodLabel(r.method) : '-') },
          { label: '', render: (r) => (can('payments.create') && r.remainingP > 0
            ? `<button class="btn-icon" data-pay="${r.unitId}" title="تحصيل"><i class="bi bi-cash"></i></button>` : '') }
        ],
        rows: summary.rows,
        empty: 'لا توجد مستحقات لهذا الشهر'
      })
    })}
    ${sectionCard({
      title: 'سجل الدفعات',
      body: table({
        columns: [
          { label: 'رقم العملية', render: (p) => esc(p.paymentNo || '-') },
          { label: 'الإيصال', render: (p) => esc(p.receiptNo || '-') },
          { label: 'الشقة', render: (p) => esc(p.unitNo) },
          { label: 'الدافع', render: (p) => esc(p.payerName || '-') },
          { label: 'المبلغ', className: 'num', render: (p) => fmt(p.amountP, { decimals: 0 }) },
          { label: 'التاريخ', render: (p) => fmtDate(p.date) },
          { label: 'الطريقة', render: (p) => esc(methodLabel(p.method)) },
          { label: 'الحالة', render: (p) => statusBadge(p.status) },
          { label: '', render: (p) => (can('payments.cancel') && p.status !== 'cancelled'
            ? `<button class="btn-icon danger" data-cancel="${p.id}" title="إلغاء"><i class="bi bi-x-circle"></i></button>` : '') }
        ],
        rows: payments,
        empty: 'لا توجد دفعات'
      })
    })}`;

  const collect = () => collectDialog(units, view);
  const b = view.querySelector('#btnCollect'); if (b) b.addEventListener('click', collect);
  view.querySelector('#btnExportPay').addEventListener('click', () => exportRows(summary.rows, [
    { label: 'الشقة', value: (r) => r.unitNo },
    { label: 'الساكن', value: (r) => r.residentName },
    { label: 'الرسوم', value: (r) => r.feeP / 100 },
    { label: 'ديون سابقة', value: (r) => r.previousDebtP / 100 },
    { label: 'المطلوب', value: (r) => r.totalDueP / 100 },
    { label: 'المدفوع', value: (r) => r.paidP / 100 },
    { label: 'المتبقي', value: (r) => r.remainingP / 100 },
    { label: 'الحالة', value: (r) => r.status }
  ], `التحصيل-${state.monthKey}.xlsx`, 'التحصيل'));

  view.addEventListener('click', async (ev) => {
    const pay = ev.target.closest('[data-pay]');
    const cancel = ev.target.closest('[data-cancel]');
    if (pay) {
      const unit = units.find((u) => u.id === pay.dataset.pay);
      collectDialog(units, view, unit);
    } else if (cancel) {
      const res = await confirmDialog({ title: 'إلغاء دفعة', message: 'سيتم إنشاء حركة عكسية في الصندوق وإلغاء الإيصال المرتبط. لا يُحذف السجل.', okText: 'إلغاء الدفعة', requireReason: true, danger: true });
      if (!res.ok) return;
      try { await cancelPayment({ paymentId: cancel.dataset.cancel, reason: res.reason, actor: state.user }); toast('تم إلغاء الدفعة'); paymentsModule(view); }
      catch (e) { errorToast(e); }
    }
  });
}

async function collectDialog(units, view, presetUnit = null) {
  const options = units.map((u) => `<option value="${u.id}" ${presetUnit && presetUnit.id === u.id ? 'selected' : ''}>${esc(unitLabel(u))} — ${esc(u.residentName || '')}</option>`).join('');
  modal({
    title: 'تسجيل دفعة',
    size: 'modal-lg',
    okText: 'تسجيل الدفعة',
    body: `
      <div class="form-grid">
        <div><label class="form-label">الوحدة</label><select class="form-select" id="payUnit">${options}</select></div>
        <div><label class="form-label">التاريخ</label><input type="date" class="form-control" id="payDate" value="${todayISO()}" /></div>
        <div><label class="form-label">طريقة الدفع</label><select class="form-select" id="payMethod">
          ${Object.entries(PAYMENT_METHODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label class="form-label">اسم الدافع</label><input class="form-control" id="payPayer" placeholder="اتركه فارغاً لاسم الساكن" /></div>
        <div><label class="form-label">المبلغ (ج.م)</label><input type="number" step="0.01" class="form-control" id="payAmount" /></div>
        <div><label class="form-label">ملاحظات</label><input class="form-control" id="payNotes" /></div>
      </div>
      <div class="mt-3 d-flex justify-content-between align-items-center">
        <h6 class="mb-0">البنود المستحقة</h6>
        <button class="btn btn-sm btn-outline-primary" id="btnFillAll">تحصيل كل المستحق</button>
      </div>
      <div class="dues-list mt-2" id="duesList"></div>`,
    onOk: async (wrap) => {
      const unitId = wrap.querySelector('#payUnit').value;
      const amount = parseAmountInput(wrap.querySelector('#payAmount').value);
      if (!amount) throw new Error('أدخل مبلغاً صحيحاً');
      const items = [];
      wrap.querySelectorAll('[data-alloc]').forEach((el) => {
        const v = parseAmountInput(el.value);
        if (v) items.push({ kind: el.dataset.kind, refId: el.dataset.ref, amountP: v });
      });
      try {
        const res = await recordPayment({
          unitId, monthKey: state.monthKey, amountP: amount,
          method: wrap.querySelector('#payMethod').value,
          date: wrap.querySelector('#payDate').value,
          payerName: wrap.querySelector('#payPayer').value.trim() || null,
          notes: wrap.querySelector('#payNotes').value.trim() || null,
          items: items.length ? items : null,
          actor: state.user
        });
        toast(`تم تسجيل الدفعة — إيصال ${res.receipt.receiptNo}`);
        paymentsModule(view);
      } catch (e) { errorToast(e); return false; }
    },
    onOpen: async (wrap) => {
      const renderDues = async () => {
        const unitId = wrap.querySelector('#payUnit').value;
        const dues = await loadUnitDues(unitId);
        wrap.querySelector('#duesList').innerHTML = dues.length ? dues.map((d) => `
          <div class="due-item">
            <span class="grow">${esc(d.label)} ${d.monthKey ? `<small class="text-muted">(${esc(monthLabel(d.monthKey))})</small>` : ''}</span>
            <span class="text-muted">${fmt(d.amountP, { decimals: 0 })}</span>
            <input type="number" step="0.01" class="form-control form-control-sm" data-alloc data-kind="${d.kind}" data-ref="${d.refId}" value="${(d.amountP / 100).toFixed(2)}" />
          </div>`).join('') : '<div class="text-muted small">لا توجد بنود مستحقة</div>';
        const total = dues.reduce((a, d) => a + d.amountP, 0);
        wrap.querySelector('#payAmount').value = total ? (total / 100).toFixed(2) : '';
      };
      await renderDues();
      wrap.querySelector('#payUnit').addEventListener('change', renderDues);
      wrap.querySelector('#btnFillAll').addEventListener('click', renderDues);
    }
  });
}

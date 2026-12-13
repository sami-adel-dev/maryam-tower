/* الحسابات الشهرية: إنشاء شهر، إغلاق، إعادة فتح، إعادة حساب */
import { createMonth, closeMonth, reopenMonth, recalcMonthCharges } from '../services/accounting.service.js';
import { loadSnapshot, computeMonthSummary } from '../services/query.service.js';
import { state } from '../core/state.js';
import { table, modal, toast, errorToast, confirmDialog, sectionCard, statCard } from '../core/ui.js';
import { fmt } from '../utils/money.js';
import { esc } from '../utils/dom.js';
import { monthLabel, currentMonthKey, addMonths, fmtDateTime } from '../utils/date.js';
import { statusBadge } from './shared.js';
import { can } from '../services/auth.service.js';

export default async function monthsModule(view) {
  const snap = await loadSnapshot();
  const months = snap.months.slice().sort((a, b) => String(b.key).localeCompare(String(a.key)));
  const summary = months.length ? computeMonthSummary(state.monthKey, snap) : null;

  view.innerHTML = `
    ${sectionCard({
      title: 'الحسابات الشهرية',
      actions: `
        ${can('months.create') ? '<button class="btn btn-sm btn-primary" id="btnNewMonth"><i class="bi bi-calendar-plus"></i> إنشاء شهر جديد</button>' : ''}
        ${can('months.create') ? '<button class="btn btn-sm btn-outline-primary" id="btnRecalc"><i class="bi bi-arrow-repeat"></i> إعادة حساب الشهر المعروض</button>' : ''}`,
      body: months.length ? table({
        columns: [
          { label: 'الشهر', render: (m) => `<strong>${esc(monthLabel(m.key))}</strong>` },
          { label: 'الحالة', render: (m) => (m.status === 'closed' ? '<span class="badge-pill badge-muted">مغلق</span>' : '<span class="badge-pill badge-success">مفتوح</span>') },
          { label: 'رصيد البداية', className: 'num', render: (m) => fmt(m.openingBalanceP || 0, { decimals: 0 }) },
          { label: 'المستحقات', className: 'num', render: (m) => fmt(m.totalFeeP || 0, { decimals: 0 }) },
          { label: 'رصيد النهاية', className: 'num', render: (m) => (m.status === 'closed' ? fmt(m.closingBalanceP || 0, { decimals: 0 }) : '—') },
          { label: 'تاريخ الإنشاء', render: (m) => esc(fmtDateTime(m.createdAt)) },
          { label: 'أنشأه', render: (m) => esc(m.createdBy || '-') },
          { label: '', render: (m) => `
            ${can('months.close') && m.status === 'open' ? `<button class="btn-icon" data-close-month="${m.key}" title="إغلاق"><i class="bi bi-lock"></i></button>` : ''}
            ${can('months.edit_closed') && m.status === 'closed' ? `<button class="btn-icon" data-reopen="${m.key}" title="إعادة فتح"><i class="bi bi-unlock"></i></button>` : ''}` }
        ],
        rows: months,
        empty: 'لا توجد شهور بعد'
      }) : `<div class="empty-state"><i class="bi bi-calendar3"></i><h6>لم يتم إنشاء أي شهر</h6>
            <p>ابدأ بإنشاء شهر — سيتم إنشاء مستحقات كل الوحدات بنسخة مجمدة من الرسوم الحالية.</p></div>`
    })}
    ${summary ? `
      <div class="stats-grid">
        ${statCard({ label: 'مستحقات الشهر', value: fmt(summary.dueP, { decimals: 0 }), icon: 'receipt', tone: 'primary' })}
        ${statCard({ label: 'المتأخرات السابقة', value: fmt(summary.prevDebtP, { decimals: 0 }), icon: 'clock-history', tone: 'warning' })}
        ${statCard({ label: 'المحصل', value: fmt(summary.collectedP, { decimals: 0 }), icon: 'cash-coin', tone: 'success' })}
        ${statCard({ label: 'المتبقي', value: fmt(summary.remainingP, { decimals: 0 }), icon: 'exclamation-circle', tone: 'danger' })}
        ${statCard({ label: 'نسبة التحصيل', value: `${summary.rate}%`, icon: 'percent', tone: 'accent' })}
      </div>
      ${sectionCard({
        title: `تفاصيل ${monthLabel(state.monthKey)}`,
        body: table({
          columns: [
            { label: 'الشقة', render: (r) => `<strong>${esc(r.unitNo)}</strong>` },
            { label: 'الساكن', render: (r) => esc(r.residentName || '-') },
            { label: 'الرسوم', className: 'num', render: (r) => fmt(r.feeP, { decimals: 0 }) },
            { label: 'ديون سابقة', className: 'num', render: (r) => fmt(r.previousDebtP, { decimals: 0 }) },
            { label: 'إجمالي المطلوب', className: 'num', render: (r) => fmt(r.totalDueP, { decimals: 0 }) },
            { label: 'المدفوع', className: 'num', render: (r) => fmt(r.paidP, { decimals: 0 }) },
            { label: 'المتبقي', className: 'num', render: (r) => fmt(r.remainingP, { decimals: 0 }) },
            { label: 'الحالة', render: (r) => statusBadge(r.status) }
          ],
          rows: summary.rows,
          empty: 'لا توجد مستحقات لهذا الشهر'
        })
      })}` : ''}`;

  const bind = (sel, fn) => { const el = view.querySelector(sel); if (el) el.addEventListener('click', fn); };

  bind('#btnNewMonth', () => newMonthDialog(view));
  bind('#btnRecalc', async () => {
    try {
      const res = await recalcMonthCharges({ key: state.monthKey, actor: state.user });
      toast(`تم التحديث: ${res.added} مستحق جديد، ${res.updated} محدّث`);
      monthsModule(view);
    } catch (e) { errorToast(e); }
  });

  view.addEventListener('click', async (ev) => {
    const closeBtn = ev.target.closest('[data-close-month]');
    const reopenBtn = ev.target.closest('[data-reopen]');
    if (closeBtn) {
      const res = await confirmDialog({ title: 'إغلاق الشهر', message: `إغلاق ${monthLabel(closeBtn.dataset.closeMonth)} واعتماد الحسابات؟ يمكن إعادة الفتح لاحقاً بصلاحية خاصة.`, okText: 'إغلاق الشهر' });
      if (!res.ok) return;
      try { await closeMonth({ key: closeBtn.dataset.closeMonth, actor: state.user }); toast('تم إغلاق الشهر'); monthsModule(view); }
      catch (e) { errorToast(e); }
    } else if (reopenBtn) {
      const res = await confirmDialog({ title: 'إعادة فتح شهر مغلق', message: `إعادة فتح ${monthLabel(reopenBtn.dataset.reopen)}؟ سيُسجَّل السبب في سجل العمليات.`, okText: 'إعادة الفتح', requireReason: true, danger: true });
      if (!res.ok) return;
      try { await reopenMonth({ key: reopenBtn.dataset.reopen, reason: res.reason, actor: state.user }); toast('تم إعادة الفتح'); monthsModule(view); }
      catch (e) { errorToast(e); }
    }
  });
}

function newMonthDialog(view) {
  const nextKey = addMonths(currentMonthKey(), 1);
  modal({
    title: 'إنشاء شهر جديد',
    body: `
      <div class="mb-2"><label class="form-label">الشهر</label>
        <input type="month" class="form-control" id="newMonthKey" value="${nextKey}" /></div>
      <div class="hint-box">سيتم:
        <ul class="mb-0 mt-1 small">
          <li>إنشاء مستحقات كل الوحدات بنسخة مجمدة من الرسوم الحالية.</li>
          <li>احتساب المتأخرات غير المسددة (بدون تسجيلها مرتين).</li>
          <li>ترحيل رصيد الصندوق الفعلي كرصيد افتتاحي.</li>
        </ul>
      </div>`,
    okText: 'إنشاء',
    onOk: async (wrap) => {
      const key = wrap.querySelector('#newMonthKey').value;
      if (!key) throw new Error('اختر الشهر');
      try {
        const res = await createMonth({ key, actor: state.user });
        toast(`تم إنشاء ${monthLabel(key)} — ${res.created} مستحق${res.skipped.length ? ` (${res.skipped.length} وحدة تحتاج بيانات)` : ''}`);
        state.monthKey = key;
        const mSel = document.querySelector('#globalMonth');
        const ySel = document.querySelector('#globalYear');
        if (mSel) mSel.value = String(Number(key.split('-')[1]));
        if (ySel) ySel.value = key.split('-')[0];
        monthsModule(view);
      } catch (e) { errorToast(e); return false; }
    }
  });
}

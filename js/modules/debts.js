/* المديونيات وكشف الحساب */
import { loadSnapshot, computeDebts } from '../services/query.service.js';
import { activateDeferredDebt, setChargeExempt, deferCharge } from '../services/accounting.service.js';
import { state } from '../core/state.js';
import { table, sectionCard, statCard, toast, errorToast, confirmDialog } from '../core/ui.js';
import { fmt } from '../utils/money.js';
import { esc } from '../utils/dom.js';
import { fmtDate, monthLabel } from '../utils/date.js';
import { can } from '../services/auth.service.js';
import { exportRows } from '../utils/excel.js';

let sortMode = 'floor';   // الترتيب الافتراضي: الدور ثم الشقة — ويمكن الترتيب بالمبلغ

export default async function debtsModule(view) {
  const snap = await loadSnapshot();
  const baseRows = computeDebts(snap);
  const rows = sortMode === 'amount'
    ? [...baseRows].sort((a, b) => b.totalWithDeferredP - a.totalWithDeferredP)
    : baseRows;
  const totals = rows.reduce((a, r) => ({
    due: a.due + r.totalDueP, deferred: a.deferred + r.deferredP
  }), { due: 0, deferred: 0 });

  view.innerHTML = `
    <div class="stats-grid">
      ${statCard({ label: 'إجمالي المديونية المستحقة', value: fmt(totals.due, { decimals: 0 }), icon: 'exclamation-circle', tone: 'danger' })}
      ${statCard({ label: 'ديون مؤجلة', value: fmt(totals.deferred, { decimals: 0 }), icon: 'clock-history', tone: 'warning' })}
      ${statCard({ label: 'وحدات عليها مديونية', value: rows.filter((r) => r.totalDueP > 0).length, icon: 'houses', tone: 'primary' })}
    </div>
    ${sectionCard({
      title: 'المديونيات حسب الوحدة',
      actions: '<button class="btn btn-sm btn-outline-primary" id="btnExportDebts"><i class="bi bi-download"></i> تصدير</button>',
      body: table({
        columns: [
          { label: '<button class="btn-icon" data-sort="floor" title="ترتيب بالدور والشقة">الشقة ↕</button>', render: (r) => `<strong>${esc(r.unitNo)}</strong>` },
          { label: 'الساكن', render: (r) => esc(r.residentName || '-') },
          { label: 'اشتراكات متأخرة', className: 'num', render: (r) => fmt(r.monthlyDueP, { decimals: 0 }) },
          { label: 'مديونية صيانة', className: 'num', render: (r) => fmt(r.maintDueP, { decimals: 0 }) },
          { label: 'ديون مستحقة', className: 'num', render: (r) => fmt(r.dueDebtsP, { decimals: 0 }) },
          { label: '<button class="btn-icon" data-sort="amount" title="ترتيب بالمبلغ">الإجمالي المستحق ↕</button>', className: 'num', render: (r) => `<span class="amount-neg">${fmt(r.totalDueP, { decimals: 0 })}</span>` },
          { label: 'مؤجل', className: 'num', render: (r) => fmt(r.deferredP, { decimals: 0 }) },
          { label: 'شهور متأخرة', className: 'num', render: (r) => esc(r.monthsLate) },
          { label: '', render: (r) => `<button class="btn-icon" data-details="${r.unit.id}" title="التفاصيل"><i class="bi bi-eye"></i></button>` }
        ],
        rows: rows.filter((r) => r.totalWithDeferredP > 0),
        empty: 'لا توجد مديونيات'
      })
    })}
    ${sectionCard({
      title: 'الديون المؤجلة',
      body: table({
        columns: [
          { label: 'الشقة', render: (d) => esc(d.unitNo) },
          { label: 'السبب', render: (d) => esc(d.reason || '-') },
          { label: 'المبلغ', className: 'num', render: (d) => fmt(d.amountP - d.paidP, { decimals: 0 }) },
          { label: 'تاريخ الإنشاء', render: (d) => fmtDate(d.createdAt) },
          { label: '', render: (d) => (can('debts.edit') && d.status === 'deferred' ? `<button class="btn-icon" data-activate="${d.id}" title="تنشيط"><i class="bi bi-play-circle"></i></button>` : '') }
        ],
        rows: snap.debts.filter((d) => d.status === 'deferred'),
        empty: 'لا توجد ديون مؤجلة'
      })
    })}`;

  view.querySelector('#btnExportDebts').addEventListener('click', () => exportRows(rows, [
    { label: 'الشقة', value: (r) => r.unitNo }, { label: 'الساكن', value: (r) => r.residentName },
    { label: 'اشتراكات', value: (r) => r.monthlyDueP / 100 }, { label: 'صيانة', value: (r) => r.maintDueP / 100 },
    { label: 'الإجمالي', value: (r) => r.totalDueP / 100 }, { label: 'مؤجل', value: (r) => r.deferredP / 100 }
  ], 'المديونيات.xlsx', 'المديونيات'));

  view.addEventListener('click', (ev) => {
    const sortBtn = ev.target.closest('[data-sort]');
    if (sortBtn) { sortMode = sortBtn.dataset.sort; debtsModule(view); }
  });

  view.addEventListener('click', async (ev) => {
    const act = ev.target.closest('[data-activate]');
    const det = ev.target.closest('[data-details]');
    if (act) {
      try { await activateDeferredDebt({ debtId: act.dataset.activate, actor: state.user }); toast('تم تنشيط الدين وأصبح مستحقاً'); debtsModule(view); }
      catch (e) { errorToast(e); }
    } else if (det) {
      const unit = snap.units.find((u) => u.id === det.dataset.details);
      const charges = snap.charges.filter((c) => c.unitId === unit.id).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      modal({
        title: `مديونيات ${unit.unitNo}`,
        size: 'modal-lg',
        footer: false,
        body: table({
          columns: [
            { label: 'الشهر', render: (c) => esc(monthLabel(c.monthKey)) },
            { label: 'الرسوم', className: 'num', render: (c) => fmt(c.feeP, { decimals: 0 }) },
            { label: 'المدفوع', className: 'num', render: (c) => fmt(c.paidP, { decimals: 0 }) },
            { label: 'المتبقي', className: 'num', render: (c) => fmt(Math.max(0, c.feeP - c.paidP - (c.exemptP || 0)), { decimals: 0 }) },
            { label: 'الحالة', render: (c) => esc(c.status) },
            { label: '', render: (c) => (can('debts.edit') && c.paidP === 0 && c.status === 'unpaid'
              ? `<button class="btn-icon" data-exempt="${c.id}" title="إعفاء"><i class="bi bi-shield-check"></i></button>
                 <button class="btn-icon" data-defer="${c.id}" title="تأجيل"><i class="bi bi-clock"></i></button>` : '') }
          ],
          rows: charges
        })
      });
    }
  });

  view.addEventListener('click', async (ev) => {
    const ex = ev.target.closest('[data-exempt]');
    const df = ev.target.closest('[data-defer]');
    if (ex) {
      const res = await confirmDialog({ title: 'إعفاء مستحق', message: 'سيُسجَّل إعفاء بقرار إداري مع السبب.', okText: 'إعفاء', requireReason: true });
      if (!res.ok) return;
      try { await setChargeExempt({ chargeId: ex.dataset.exempt, reason: res.reason, actor: state.user }); toast('تم الإعفاء'); debtsModule(view); }
      catch (e) { errorToast(e); }
    } else if (df) {
      const res = await confirmDialog({ title: 'تأجيل مستحق', message: 'سيُحوَّل المبلغ إلى دين مؤجل لا يُحمَّل الآن.', okText: 'تأجيل', requireReason: true });
      if (!res.ok) return;
      try { await deferCharge({ chargeId: df.dataset.defer, reason: res.reason, actor: state.user }); toast('تم التأجيل'); debtsModule(view); }
      catch (e) { errorToast(e); }
    }
  });
}

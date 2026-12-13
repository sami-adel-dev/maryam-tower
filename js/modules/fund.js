/* الصندوق: إيرادات، مصروفات، رصيد */
import { loadSnapshot, computeFund, checkIntegrity } from '../services/query.service.js';
import { state } from '../core/state.js';
import { table, sectionCard, statCard, badge } from '../core/ui.js';
import { fmt, pct } from '../utils/money.js';
import { esc } from '../utils/dom.js';
import { fmtDate, monthLabel } from '../utils/date.js';
import { categoryLabel, methodLabel } from './shared.js';
import { PAYMENT_METHODS } from '../config/config.js';

export default async function fundModule(view) {
  const snap = await loadSnapshot();
  const f = computeFund(state.monthKey, snap);
  const integrity = checkIntegrity(snap);
  const sourceLabels = {
    payment: 'تحصيل اشتراكات ومديونيات', expense: 'مصروفات', payment_reversal: 'عكس دفعة ملغاة',
    expense_reversal: 'عكس مصروف ملغى', opening: 'رصيد افتتاحي', adjustment: 'تسوية'
  };

  view.innerHTML = `
    <div class="stats-grid">
      ${statCard({ label: 'رصيد أول المدة', value: fmt(f.openingP, { decimals: 0 }), icon: 'box-arrow-in-right', tone: 'primary' })}
      ${statCard({ label: 'إيرادات الشهر', value: fmt(f.incomeP, { decimals: 0 }), icon: 'arrow-down-circle', tone: 'success' })}
      ${statCard({ label: 'مصروفات الشهر', value: fmt(f.expenseP, { decimals: 0 }), icon: 'arrow-up-circle', tone: 'danger' })}
      ${statCard({ label: 'رصيد آخر المدة', value: fmt(f.closingP, { decimals: 0 }), icon: 'wallet2', tone: 'accent' })}
      ${statCard({ label: 'رصيد الصندوق الحالي', value: fmt(f.allBalanceP, { decimals: 0 }), icon: 'bank', tone: 'success' })}
    </div>
    ${!integrity.ok ? `<div class="warn-box mb-3"><strong>تحذير:</strong> فحص سلامة الأرصدة وجد ${integrity.issues.length} ملاحظة.
      <ul class="mb-0 small">${integrity.issues.slice(0, 5).map((i) => `<li>${esc(i.message)}</li>`).join('')}</ul></div>` : ''}
    <div class="dash-grid">
      <div>
        ${sectionCard({
          title: `حركات ${monthLabel(state.monthKey)}`,
          body: table({
            columns: [
              { label: 'التاريخ', render: (t) => fmtDate(t.date) },
              { label: 'البيان', render: (t) => esc(t.description) },
              { label: 'المصدر', render: (t) => esc(sourceLabels[t.source] || t.source) },
              { label: 'إيراد', className: 'num', render: (t) => (t.type === 'income' ? `<span class="amount-pos">${fmt(t.amountP, { decimals: 0 })}</span>` : '') },
              { label: 'مصروف', className: 'num', render: (t) => (t.type === 'expense' ? `<span class="amount-neg">${fmt(t.amountP, { decimals: 0 })}</span>` : '') }
            ],
            rows: f.transactions,
            empty: 'لا توجد حركات في هذا الشهر'
          })
        })}
      </div>
      <div>
        ${sectionCard({
          title: 'الإيرادات حسب المصدر',
          body: Object.keys(f.bySource).length ? `<div class="mini-list">${Object.entries(f.bySource).map(([k, v]) => `
            <div class="mini-row"><div class="mi"><i class="bi bi-arrow-down-circle"></i></div>
              <div class="grow">${esc(sourceLabels[k] || k)}</div><span class="amt pos">${fmt(v, { decimals: 0 })}</span></div>`).join('')}</div>`
            : '<div class="empty-state"><i class="bi bi-inbox"></i><h6>لا إيرادات</h6></div>'
        })}
        ${sectionCard({
          title: 'الإيرادات حسب طريقة الدفع',
          body: Object.keys(f.byMethod).length ? `<div class="mini-list">${Object.entries(f.byMethod).map(([k, v]) => `
            <div class="mini-row"><div class="grow">${esc(methodLabel(k))}</div><span class="amt">${fmt(v, { decimals: 0 })}</span></div>`).join('')}</div>`
            : '<div class="empty-state"><i class="bi bi-credit-card"></i><h6>لا مدفوعات</h6></div>'
        })}
        ${sectionCard({
          title: 'المصروفات حسب التصنيف',
          body: Object.keys(f.byCategory).length ? `<div class="mini-list">${Object.entries(f.byCategory).map(([k, v]) => `
            <div class="mini-row"><div class="grow">${esc(categoryLabel(k))}</div><span class="amt neg">${fmt(v, { decimals: 0 })}</span></div>`).join('')}</div>`
            : '<div class="empty-state"><i class="bi bi-receipt"></i><h6>لا مصروفات</h6></div>'
        })}
      </div>
    </div>`;
}

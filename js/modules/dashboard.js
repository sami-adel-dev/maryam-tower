/* لوحة التحكم */
import { loadSnapshot, computeDashboard, computeMonthSummary } from '../services/query.service.js';
import { state, destroyCharts } from '../core/state.js';
import { statCard, sectionCard, table, badge } from '../core/ui.js';
import { fmt, pct, toEGP } from '../utils/money.js';
import { monthLabel, fmtDate, addMonths } from '../utils/date.js';
import { esc } from '../utils/dom.js';
import { statusBadge, methodLabel } from './shared.js';

export default async function dashboard(view) {
  const snap = await loadSnapshot();
  const d = computeDashboard(state.monthKey, snap);
  const rows = computeMonthSummary(state.monthKey, snap).rows;

  view.innerHTML = `
    <div class="stats-grid">
      ${statCard({ label: 'إجمالي الوحدات', value: d.totalUnits, sub: `ساكنة ${d.occupied} · مغلقة ${d.closed}`, icon: 'building', tone: 'primary' })}
      ${statCard({ label: 'الملاك', value: d.owners, sub: `مستأجرون ${d.tenants}`, icon: 'people', tone: 'accent' })}
      ${statCard({ label: 'المستحقات الشهرية', value: fmt(d.monthlyDueP, { decimals: 0 }), sub: monthLabel(state.monthKey), icon: 'receipt', tone: 'primary' })}
      ${statCard({ label: 'المحصل هذا الشهر', value: fmt(d.collectedP, { decimals: 0 }), sub: `نسبة التحصيل ${d.rate}%`, icon: 'cash-coin', tone: 'success' })}
      ${statCard({ label: 'المتبقي', value: fmt(d.remainingP, { decimals: 0 }), sub: `متأخرات سابقة ${fmt(d.previousDebtsP, { decimals: 0 })}`, icon: 'exclamation-circle', tone: 'danger' })}
      ${statCard({ label: 'مصروفات الشهر', value: fmt(d.expensesP, { decimals: 0 }), sub: '', icon: 'receipt-cutoff', tone: 'warning' })}
      ${statCard({ label: 'رصيد الصندوق', value: fmt(d.fundBalanceP, { decimals: 0 }), sub: `بداية ${fmt(d.openingP, { decimals: 0 })}`, icon: 'wallet2', tone: 'success' })}
      ${statCard({ label: 'ديون مؤجلة', value: fmt(d.deferredP, { decimals: 0 }), sub: `ديون صيانة ${fmt(d.maintenanceDebtsP, { decimals: 0 })}`, icon: 'clock-history', tone: 'warning' })}
    </div>

    ${d.unset > 0 ? `<div class="warn-box mb-3"><i class="bi bi-exclamation-triangle"></i>
      ${d.unset} وحدة بحالة «غير محددة» — لن تُحتسب في الشهر الجديد حتى تُستكمل بياناتها.
      <a href="#/units" class="ms-2">إكمال البيانات</a></div>` : ''}

    <div class="dash-grid">
      <div>
        ${sectionCard({
          title: `حالة السداد — ${monthLabel(state.monthKey)}`,
          actions: '<a class="btn btn-sm btn-outline-primary" href="#/payments">التحصيل</a>',
          body: `
            <div class="d-flex gap-3 flex-wrap mb-2">
              ${badge(`تم الدفع: ${d.paidCount}`, 'success')}
              ${badge(`دفع جزئي: ${d.partialCount}`, 'warning')}
              ${badge(`لم يدفع: ${d.unpaidCount}`, 'danger')}
              ${badge(`إعفاء: ${d.exemptCount}`, 'info')}
              ${badge(`مؤجل: ${d.deferredCount}`, 'muted')}
            </div>
            <div class="progress-line"><span style="width:${Math.min(100, d.rate)}%"></span></div>
            <div class="text-muted small">نسبة التحصيل ${d.rate}% من إجمالي المطلوب</div>
            ${table({
              columns: [
                { label: 'الشقة', render: (r) => `<strong>${esc(r.unitNo)}</strong>` },
                { label: 'الساكن', render: (r) => esc(r.residentName || '-') },
                { label: 'المطلوب', className: 'num', render: (r) => fmt(r.totalDueP, { decimals: 0 }) },
                { label: 'المدفوع', className: 'num', render: (r) => fmt(r.paidP, { decimals: 0 }) },
                { label: 'المتبقي', className: 'num', render: (r) => `<span class="${r.remainingP > 0 ? 'amount-neg' : ''}">${fmt(r.remainingP, { decimals: 0 })}</span>` },
                { label: 'الحالة', render: (r) => statusBadge(r.status) }
              ],
              rows: rows.filter((r) => r.status !== 'paid').slice(0, 8),
              empty: 'كل الوحدات دفعت هذا الشهر'
            })}`
        })}
      </div>
      <div>
        ${sectionCard({
          title: 'الإيرادات والمصروفات — آخر ٦ أشهر',
          body: '<div class="chart-box"><canvas id="dashChart"></canvas></div>'
        })}
        ${sectionCard({
          title: 'آخر عمليات التحصيل',
          body: d.recentPayments.length ? `<div class="mini-list">${d.recentPayments.map((p) => `
            <div class="mini-row"><div class="mi"><i class="bi bi-cash"></i></div>
              <div class="grow"><strong>${esc(p.unitNo)} - ${esc(p.payerName || '')}</strong><br>
                <small class="text-muted">${esc(methodLabel(p.method))} · ${fmtDate(p.date)}</small></div>
              <span class="amt pos">+${fmt(p.amountP, { decimals: 0 })}</span></div>`).join('')}</div>`
            : '<div class="empty-state"><i class="bi bi-cash"></i><h6>لا توجد دفعات بعد</h6></div>'
        })}
        ${sectionCard({
          title: 'آخر المصروفات',
          body: d.recentExpenses.length ? `<div class="mini-list">${d.recentExpenses.map((e) => `
            <div class="mini-row"><div class="mi"><i class="bi bi-receipt"></i></div>
              <div class="grow"><strong>${esc(e.name)}</strong><br><small class="text-muted">${fmtDate(e.date)}</small></div>
              <span class="amt neg">-${fmt(e.amountP, { decimals: 0 })}</span></div>`).join('')}</div>`
            : '<div class="empty-state"><i class="bi bi-receipt"></i><h6>لا توجد مصروفات</h6></div>'
        })}
      </div>
    </div>`;

  renderChart(snap);
}

function renderChart(snap) {
  const canvas = document.getElementById('dashChart');
  if (!canvas || typeof Chart === 'undefined') return;
  destroyCharts();
  const months = [];
  for (let i = 5; i >= 0; i -= 1) months.push(addMonths(state.monthKey, -i));
  const income = months.map((m) => toEGP(snap.transactions.filter((t) => t.monthKey === m && t.type === 'income').reduce((a, t) => a + t.amountP, 0)));
  const expense = months.map((m) => toEGP(snap.transactions.filter((t) => t.monthKey === m && t.type === 'expense').reduce((a, t) => a + t.amountP, 0)));
  const chart = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: months.map((m) => monthLabel(m)),
      datasets: [
        { label: 'إيرادات', data: income, backgroundColor: '#1e7d4f' },
        { label: 'مصروفات', data: expense, backgroundColor: '#b3261e' }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      scales: { y: { beginAtZero: true } }
    }
  });
  state.charts.push(chart);
}

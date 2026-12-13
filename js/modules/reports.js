/* التقرير الشهري */
import { loadSnapshot, computeMonthlyReport } from '../services/query.service.js';
import { getSettings } from '../services/settings.service.js';
import { state } from '../core/state.js';
import { table, sectionCard } from '../core/ui.js';
import { fmt } from '../utils/money.js';
import { esc } from '../utils/dom.js';
import { monthLabel, fmtDate } from '../utils/date.js';
import { statusBadge, categoryLabel, methodLabel } from './shared.js';
import { exportSheets } from '../utils/excel.js';
import { qs } from '../utils/dom.js';

export default async function reportsModule(view) {
  const [snap, settings] = await Promise.all([loadSnapshot(), getSettings()]);
  const r = computeMonthlyReport(state.monthKey, snap);

  view.innerHTML = `
    <div class="card-panel">
      <div class="card-body">
        <div class="report-head">
          <h4>${esc(settings.buildingName)}</h4>
          <div class="sub">${esc(settings.buildingAddress)}</div>
          <div class="sub">تقرير شهري — ${esc(monthLabel(state.monthKey))}</div>
        </div>
        <div class="report-summary">
          <div class="cell"><span>إجمالي الوحدات</span><strong>${r.unitsCount}</strong></div>
          <div class="cell"><span>الملاك</span><strong>${r.owners}</strong></div>
          <div class="cell"><span>المستأجرون</span><strong>${r.tenants}</strong></div>
          <div class="cell"><span>الشقق المغلقة</span><strong>${r.closed}</strong></div>
          <div class="cell"><span>إجمالي المستحقات</span><strong>${fmt(r.dueP, { decimals: 0 })}</strong></div>
          <div class="cell"><span>المدفوعات</span><strong>${fmt(r.collectedP, { decimals: 0 })}</strong></div>
          <div class="cell"><span>الديون</span><strong>${fmt(r.prevDebtP + r.remainingP, { decimals: 0 })}</strong></div>
          <div class="cell"><span>المصروفات</span><strong>${fmt(r.expensesP, { decimals: 0 })}</strong></div>
          <div class="cell"><span>رصيد بداية الشهر</span><strong>${fmt(r.openingP, { decimals: 0 })}</strong></div>
          <div class="cell"><span>رصيد نهاية الشهر</span><strong>${fmt(r.closingP, { decimals: 0 })}</strong></div>
        </div>
        <div class="no-print d-flex gap-2 mb-3">
          <button class="btn btn-sm btn-primary" id="btnPrintReport"><i class="bi bi-printer"></i> طباعة / PDF</button>
          <button class="btn btn-sm btn-outline-primary" id="btnExcelReport"><i class="bi bi-file-earmark-excel"></i> Excel</button>
        </div>
      </div>
    </div>

    ${sectionCard({
      title: 'جدول التحصيل',
      body: table({
        columns: [
          { label: 'الشقة', render: (x) => esc(x.unitNo) },
          { label: 'اسم الساكن', render: (x) => esc(x.residentName || '-') },
          { label: 'الرسوم', className: 'num', render: (x) => fmt(x.feeP, { decimals: 0 }) },
          { label: 'ديون سابقة', className: 'num', render: (x) => fmt(x.previousDebtP, { decimals: 0 }) },
          { label: 'المدفوع', className: 'num', render: (x) => fmt(x.paidP, { decimals: 0 }) },
          { label: 'المتبقي', className: 'num', render: (x) => fmt(x.remainingP, { decimals: 0 }) },
          { label: 'حالة السداد', render: (x) => statusBadge(x.status) }
        ],
        rows: r.rows
      })
    })}

    ${sectionCard({
      title: 'جدول المصروفات',
      body: table({
        columns: [
          { label: 'التاريخ', render: (e) => fmtDate(e.date) },
          { label: 'البيان', render: (e) => esc(e.name) },
          { label: 'التصنيف', render: (e) => esc(categoryLabel(e.category)) },
          { label: 'المبلغ', className: 'num', render: (e) => fmt(e.amountP, { decimals: 0 }) },
          { label: 'طريقة الدفع', render: (e) => esc(methodLabel(e.method)) }
        ],
        rows: r.expenses,
        empty: 'لا توجد مصروفات'
      })
    })}

    ${sectionCard({
      title: 'جدول الصيانة',
      body: table({
        columns: [
          { label: 'المشروع', render: (p) => esc(p.name) },
          { label: 'التكلفة', className: 'num', render: (p) => fmt(p.totalCostP, { decimals: 0 }) },
          { label: 'المستحق', className: 'num', render: (p) => fmt(p.dueP, { decimals: 0 }) },
          { label: 'المحصل', className: 'num', render: (p) => fmt(p.collectedP, { decimals: 0 }) },
          { label: 'المتبقي', className: 'num', render: (p) => fmt(p.remainingP, { decimals: 0 }) }
        ],
        rows: r.projectRows,
        empty: 'لا توجد مشروعات موزعة'
      })
    })}`;

  view.querySelector('#btnPrintReport').addEventListener('click', () => window.print());
  view.querySelector('#btnExcelReport').addEventListener('click', () => exportSheets([
    { name: 'التحصيل', rows: r.rows, columns: [
      { label: 'الشقة', value: (x) => x.unitNo }, { label: 'الساكن', value: (x) => x.residentName },
      { label: 'الرسوم', value: (x) => x.feeP / 100 }, { label: 'ديون سابقة', value: (x) => x.previousDebtP / 100 },
      { label: 'المدفوع', value: (x) => x.paidP / 100 }, { label: 'المتبقي', value: (x) => x.remainingP / 100 },
      { label: 'الحالة', value: (x) => x.status }] },
    { name: 'المصروفات', rows: r.expenses, columns: [
      { label: 'التاريخ', value: (e) => e.date }, { label: 'البيان', value: (e) => e.name },
      { label: 'المبلغ', value: (e) => e.amountP / 100 }] }
  ], `تقرير-${state.monthKey}.xlsx`));
}

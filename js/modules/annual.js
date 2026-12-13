/* التقرير السنوي */
import { loadSnapshot, computeAnnualReport } from '../services/query.service.js';
import { getSettings } from '../services/settings.service.js';
import { state } from '../core/state.js';
import { table, sectionCard } from '../core/ui.js';
import { fmt } from '../utils/money.js';
import { esc, qs } from '../utils/dom.js';
import { monthLabelShort, yearOf } from '../utils/date.js';
import { exportSheets } from '../utils/excel.js';

export default async function annualModule(view) {
  const [snap, settings] = await Promise.all([loadSnapshot(), getSettings()]);
  const year = yearOf(state.monthKey);
  const r = computeAnnualReport(year, snap);

  const unitColumns = [
    { label: 'الشقة', render: (x) => `<strong>${esc(x.unitNo)}</strong>`, className: 'unit-cell' },
    { label: 'اسم الساكن', render: (x) => esc(x.residentName || '-'), className: 'unit-cell' },
    ...r.months.map((m) => ({
      label: monthLabelShort(m),
      className: 'num',
      render: (x) => (x.cells[r.months.indexOf(m)] ? fmt(x.cells[r.months.indexOf(m)], { decimals: 0 }) : '<span class="zero">-</span>')
    })),
    { label: 'الإجمالي', className: 'num', render: (x) => `<strong>${fmt(x.totalP, { decimals: 0 })}</strong>` }
  ];

  view.innerHTML = `
    <div class="card-panel"><div class="card-body">
      <div class="report-head">
        <h4>${esc(settings.buildingName)}</h4>
        <div class="sub">التقرير السنوي ${year} — المبالغ المدفوعة فعلياً</div>
      </div>
      <div class="no-print d-flex gap-2 mb-3">
        <button class="btn btn-sm btn-primary" id="btnPrintAnnual"><i class="bi bi-printer"></i> طباعة / PDF</button>
        <button class="btn btn-sm btn-outline-primary" id="btnExcelAnnual"><i class="bi bi-file-earmark-excel"></i> Excel</button>
      </div>
    </div></div>

    ${sectionCard({
      title: `مدفوعات الوحدات ${year}`,
      body: `<div class="table-wrap annual-table">${table({ columns: unitColumns, rows: r.unitRows })}</div>`
    })}

    ${sectionCard({
      title: 'ملخص الشهور',
      body: table({
        columns: [
          { label: 'الشهر', render: (m) => esc(m.label) },
          { label: 'رصيد البداية', className: 'num', render: (m) => fmt(m.openingP, { decimals: 0 }) },
          { label: 'المستحقات', className: 'num', render: (m) => fmt(m.dueP, { decimals: 0 }) },
          { label: 'الإيرادات المحصلة', className: 'num', render: (m) => fmt(m.collectedP, { decimals: 0 }) },
          { label: 'المصروفات', className: 'num', render: (m) => fmt(m.expensesP, { decimals: 0 }) },
          { label: 'رصيد النهاية', className: 'num', render: (m) => fmt(m.closingP, { decimals: 0 }) }
        ],
        rows: r.monthRows.filter((m) => m.exists),
        empty: 'لا توجد بيانات لهذه السنة'
      })
    })}`;

  view.querySelector('#btnPrintAnnual').addEventListener('click', () => window.print());
  view.querySelector('#btnExcelAnnual').addEventListener('click', () => exportSheets([
    { name: `مدفوعات ${year}`, rows: r.unitRows, columns: [
      { label: 'الشقة', value: (x) => x.unitNo }, { label: 'الساكن', value: (x) => x.residentName },
      ...r.months.map((m, i) => ({ label: monthLabelShort(m), value: (x) => x.cells[i] / 100 })),
      { label: 'الإجمالي', value: (x) => x.totalP / 100 }] },
    { name: 'ملخص الشهور', rows: r.monthRows, columns: [
      { label: 'الشهر', value: (m) => m.label }, { label: 'رصيد البداية', value: (m) => m.openingP / 100 },
      { label: 'المستحقات', value: (m) => m.dueP / 100 }, { label: 'المحصل', value: (m) => m.collectedP / 100 },
      { label: 'المصروفات', value: (m) => m.expensesP / 100 }, { label: 'رصيد النهاية', value: (m) => m.closingP / 100 }] }
  ], `التقرير-السنوي-${year}.xlsx`));
}

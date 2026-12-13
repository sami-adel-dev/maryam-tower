/* قالب الإيصال — مطابق لتصميم المرجع (إطار كحلي، رأس، صفوف منقطة، بيان البنود) */
import { fmt } from '../utils/money.js';
import { esc } from '../utils/dom.js';
import { fmtDate, monthLabel } from '../utils/date.js';
import { PAYMENT_METHODS } from '../config/config.js';

export function buildReceiptHTML({ receipt, items = [], settings, unit, copies = 1 }) {
  const s = settings || {};
  const typeLabel = receipt.status === 'cancelled' ? 'إيصال ملغى' : 'إيصال تحصيل';
  const rows = items.map((it) => `<span class="item">${esc(it.description)} — ${fmt(it.amountP, { decimals: 0 })} ج.م</span>`).join('');
  const unitStatus = unit ? (unit.residentType === 'tenant' ? 'مستأجر' : unit.residentType === 'owner' ? 'مالك' : '—') : '—';
  const elevator = unit ? (unit.elevatorUse === true ? 'يستخدم' : unit.elevatorUse === false ? 'لا يستخدم' : '—') : '—';
  const body = `
    <div class="receipt-print">
      <div class="r-header">
        ${s.logo ? `<img class="r-logo" src="${esc(s.logo)}" alt="" />` : ''}
        <div class="r-building">🏢 ${esc(s.buildingName || '')}</div>
        <div class="r-address">${esc(s.buildingAddress || '')}${s.phone ? ' — ' + esc(s.phone) : ''}</div>
        <div class="r-receipt-type">${esc(typeLabel)}</div>
      </div>
      <div class="r-body">
        <div class="r-row"><span class="r-label">رقم الإيصال:</span><span class="r-value">${esc(receipt.receiptNo)}</span>
          <span class="r-label">التاريخ:</span><span class="r-value">${esc(fmtDate(receipt.date))}</span></div>
        <div class="r-row"><span class="r-label">الشهر:</span><span class="r-value">${esc(monthLabel(receipt.monthKey))}</span>
          <span class="r-label">الدور:</span><span class="r-value">${esc(receipt.floor ?? '-')}</span>
          <span class="r-label">الشقة:</span><span class="r-value">${esc(receipt.unitNo ?? '-')}</span></div>
        <div class="r-row"><span class="r-label">وصلني من السيد:</span><span class="r-value">${esc(receipt.payerName || '')}</span></div>
        <div class="r-row"><span class="r-label">نوع الساكن:</span><span class="r-value">${esc(unitStatus)}</span>
          <span class="r-label">الأسانسير:</span><span class="r-value">${esc(elevator)}</span></div>
        <div class="r-row"><span class="r-label">طريقة الدفع:</span><span class="r-value">${esc(PAYMENT_METHODS[receipt.method] || receipt.method || '—')}</span>
          <span class="r-label">المحصل:</span><span class="r-value">${esc(receipt.collectorName || '—')}</span></div>
        <div class="r-amount">💰 ${fmt(receipt.paidP, { decimals: 0 })} جنيهاً لا غير</div>
        <div class="r-statement">📋 ${esc(receipt.statement || 'إيصال الصيانة الشهرية')}</div>
        <div class="r-statement-items">
          ${rows || '<span class="item">دفعة</span>'}
          ${s.receiptNote ? `<span class="note">${esc(s.receiptNote)}</span>` : ''}
        </div>
        <div class="r-row"><span class="r-label">إجمالي المستحق:</span><span class="r-value">${fmt(receipt.totalDueP, { decimals: 0 })}</span>
          <span class="r-label">المتبقي:</span><span class="r-value">${fmt(receipt.remainingP, { decimals: 0 })}</span></div>
        ${receipt.notes ? `<div class="r-row"><span class="r-label">ملاحظات:</span><span class="r-value">${esc(receipt.notes)}</span></div>` : ''}
        <div class="r-sign"><span>توقيع المحصل: ................</span><span>توقيع الدافع: ................</span></div>
      </div>
      <div class="r-footer">${esc(s.receiptFooter || s.buildingName || '')}</div>
      <div class="r-id">#${esc(receipt.receiptNo)} - ${esc(receipt.unitNo || '')} ${receipt.status === 'cancelled' ? '- ملغى' : ''}</div>
    </div>`;
  return Array.from({ length: copies }, () => body).join('');
}

/** طباعة: تُملأ منطقة الطباعة ثم يُستدعى حوار الطباعة */
export function printReceiptHTML(html, copies = 1) {
  let area = document.getElementById('printArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'printArea';
    document.body.appendChild(area);
  }
  area.innerHTML = `<div class="receipt-grid cols-${copies > 1 ? 2 : 1}">${html}</div>`;
  document.body.classList.add('printing-receipts');
  const done = () => {
    document.body.classList.remove('printing-receipts');
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => { window.print(); }, 60);
}

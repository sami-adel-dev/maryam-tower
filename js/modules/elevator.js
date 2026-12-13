/* صيانة الأسانسير */
import { loadSnapshot } from '../services/query.service.js';
import { createElevatorMaintenance } from '../services/accounting.service.js';
import { listUnits, unitLabel } from '../services/units.service.js';
import { state } from '../core/state.js';
import { sectionCard, table, modal, toast, errorToast, statCard } from '../core/ui.js';
import { fmt, parseAmountInput } from '../utils/money.js';
import { esc, qs } from '../utils/dom.js';
import { ELEVATOR_WORK_TYPES, DISTRIBUTION_METHODS, CLOSED_UNIT_POLICY } from '../config/config.js';
import { fmtDate, todayISO } from '../utils/date.js';
import { can } from '../services/auth.service.js';

export default async function elevatorModule(view) {
  const [snap, units] = await Promise.all([loadSnapshot(), listUnits()]);
  const records = snap.elevatorMaintenance.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const total = records.reduce((a, r) => a + r.totalCostP, 0);
  const allocations = snap.maintAllocs.filter((a) => snap.projects.some((p) => p.id === a.projectId && p.type === 'elevator'));
  const collected = allocations.reduce((a, x) => a + x.paidP, 0);

  view.innerHTML = `
    <div class="stats-grid">
      ${statCard({ label: 'عدد عمليات الصيانة', value: records.length, icon: 'arrow-up-square', tone: 'primary' })}
      ${statCard({ label: 'إجمالي التكاليف', value: fmt(total, { decimals: 0 }), icon: 'cash-stack', tone: 'warning' })}
      ${statCard({ label: 'المحصل من الوحدات', value: fmt(collected, { decimals: 0 }), icon: 'cash-coin', tone: 'success' })}
    </div>
    ${sectionCard({
      title: 'عمليات صيانة الأسانسير',
      actions: can('elevator.edit') ? '<button class="btn btn-sm btn-primary" id="btnNewElev"><i class="bi bi-plus-lg"></i> صيانة جديدة</button>' : '',
      body: table({
        columns: [
          { label: 'التاريخ', render: (r) => fmtDate(r.date) },
          { label: 'الوصف', render: (r) => esc(r.description) },
          { label: 'النوع', render: (r) => esc(ELEVATOR_WORK_TYPES[r.workType] || r.workType) },
          { label: 'التكلفة', className: 'num', render: (r) => fmt(r.totalCostP, { decimals: 0 }) },
          { label: 'الجهة', render: (r) => esc(r.vendor || '-') },
          { label: 'الفني', render: (r) => esc(r.technician || '-') },
          { label: 'الوحدات', className: 'num', render: (r) => (r.beneficiaries || []).length || '-' }
        ],
        rows: records,
        empty: 'لا توجد عمليات مسجلة'
      })
    })}`;

  const b = view.querySelector('#btnNewElev');
  if (b) b.addEventListener('click', () => modal({
    title: 'صيانة أسانسير جديدة', size: 'modal-lg', okText: 'حفظ وتوزيع',
    body: `<div class="form-grid">
      <div class="full"><label class="form-label">وصف الصيانة</label><input class="form-control" id="elvDesc" /></div>
      <div><label class="form-label">النوع</label><select class="form-select" id="elvType">
        ${Object.entries(ELEVATOR_WORK_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="form-label">التكلفة (ج.م)</label><input type="number" step="0.01" class="form-control" id="elvCost" /></div>
      <div><label class="form-label">التاريخ</label><input type="date" class="form-control" id="elvDate" value="${todayISO()}" /></div>
      <div><label class="form-label">الجهة</label><input class="form-control" id="elvVendor" /></div>
      <div><label class="form-label">الفني</label><input class="form-control" id="elvTech" /></div>
      <div><label class="form-label">طريقة التوزيع</label><select class="form-select" id="elvMethod">
        ${Object.entries(DISTRIBUTION_METHODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="form-label">سياسة الوحدة المغلقة</label><select class="form-select" id="elvPolicy">
        ${Object.entries(CLOSED_UNIT_POLICY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    </div>
    <div class="mt-3"><label class="form-label">الوحدات المستفيدة</label>
      <div class="dues-list" id="elvUnits">${units.map((u) => `<label class="due-item"><input type="checkbox" class="form-check-input" value="${u.id}" ${u.status !== 'closed' ? 'checked' : ''}><span class="grow">${esc(unitLabel(u))} — ${esc(u.residentName || '')}</span></label>`).join('')}</div>
    </div>`,
    onOk: async (wrap) => {
      const desc = wrap.querySelector('#elvDesc').value.trim();
      const cost = parseAmountInput(wrap.querySelector('#elvCost').value);
      if (!desc) throw new Error('الوصف مطلوب');
      if (!cost) throw new Error('أدخل تكلفة صحيحة');
      const beneficiaries = Array.from(wrap.querySelectorAll('#elvUnits input:checked')).map((i) => i.value);
      try {
        const r = await createElevatorMaintenance({
          description: desc, workType: wrap.querySelector('#elvType').value, totalCostP: cost,
          date: wrap.querySelector('#elvDate').value, vendor: wrap.querySelector('#elvVendor').value,
          technician: wrap.querySelector('#elvTech').value,
          distributionMethod: wrap.querySelector('#elvMethod').value,
          closedUnitPolicy: wrap.querySelector('#elvPolicy').value,
          beneficiaries, monthKey: state.monthKey, actor: state.user
        });
        toast(`تم التوزيع على ${r.allocations.length} وحدة`);
        elevatorModule(view);
      } catch (e) { errorToast(e); return false; }
    }
  }));
}

/* المشروعات الخاصة */
import { loadSnapshot } from '../services/query.service.js';
import { createProject, distributeProject } from '../services/accounting.service.js';
import { listUnits, unitLabel } from '../services/units.service.js';
import { state } from '../core/state.js';
import { sectionCard, table, modal, toast, errorToast, confirmDialog, statCard } from '../core/ui.js';
import { fmt, parseAmountInput, pct } from '../utils/money.js';
import { esc, qs } from '../utils/dom.js';
import { PROJECT_TYPES, DISTRIBUTION_METHODS, CLOSED_UNIT_POLICY } from '../config/config.js';
import { fmtDate } from '../utils/date.js';
import { can } from '../services/auth.service.js';

export default async function projectsModule(view) {
  const [snap, units] = await Promise.all([loadSnapshot(), listUnits()]);
  const projects = snap.projects.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const totalCost = projects.reduce((a, p) => a + p.totalCostP, 0);

  view.innerHTML = `
    <div class="stats-grid">
      ${statCard({ label: 'عدد المشروعات', value: projects.length, icon: 'tools', tone: 'primary' })}
      ${statCard({ label: 'إجمالي التكاليف', value: fmt(totalCost, { decimals: 0 }), icon: 'cash-stack', tone: 'warning' })}
    </div>
    ${sectionCard({
      title: 'المشروعات',
      actions: can('projects.edit') ? '<button class="btn btn-sm btn-primary" id="btnNewProject"><i class="bi bi-plus-lg"></i> مشروع جديد</button>' : '',
      body: table({
        columns: [
          { label: 'المشروع', render: (p) => `<strong>${esc(p.name)}</strong>` },
          { label: 'النوع', render: (p) => esc(PROJECT_TYPES[p.type] || p.type) },
          { label: 'التكلفة', className: 'num', render: (p) => fmt(p.totalCostP, { decimals: 0 }) },
          { label: 'التوزيع', render: (p) => esc(DISTRIBUTION_METHODS[p.distributionMethod] || '-') },
          { label: 'الوحدات', className: 'num', render: (p) => (p.status === 'distributed' ? (p.beneficiaries || []).length : '-') },
          { label: 'الحالة', render: (p) => (p.status === 'distributed' ? '<span class="badge-pill badge-success">موزّع</span>' : '<span class="badge-pill badge-warning">مسودة</span>') },
          { label: 'التاريخ', render: (p) => fmtDate(p.createdAt) },
          { label: '', render: (p) => `
            <button class="btn-icon" data-view="${p.id}" title="التفاصيل"><i class="bi bi-eye"></i></button>
            ${can('projects.edit') && p.status === 'draft' ? `<button class="btn-icon" data-dist="${p.id}" title="توزيع"><i class="bi bi-diagram-3"></i></button>` : ''}` }
        ],
        rows: projects,
        empty: 'لا توجد مشروعات'
      })
    })}`;

  const b = view.querySelector('#btnNewProject');
  if (b) b.addEventListener('click', () => projectDialog(units, view));

  view.addEventListener('click', async (ev) => {
    const dist = ev.target.closest('[data-dist]');
    const vw = ev.target.closest('[data-view]');
    if (dist) {
      const res = await confirmDialog({ title: 'توزيع التكلفة', message: 'سيتم توزيع التكلفة على الوحدات المستفيدة بحصص مجموعها يساوي التكلفة بالضبط. لا يمكن إعادة التوزيع بعدها دون تسوية.', okText: 'توزيع' });
      if (!res.ok) return;
      try {
        const r = await distributeProject({ projectId: dist.dataset.dist, actor: state.user });
        toast(`تم التوزيع على ${r.allocations.length} وحدة بإجمالي ${fmt(r.totalAllocatedP, { decimals: 0 })}`);
        projectsModule(view);
      } catch (e) { errorToast(e); }
    } else if (vw) {
      const project = projects.find((p) => p.id === vw.dataset.view);
      const allocs = snap.maintAllocs.filter((a) => a.projectId === project.id);
      const due = allocs.filter((a) => a.status !== 'exempt').reduce((a, x) => a + x.amountP, 0);
      const paid = allocs.reduce((a, x) => a + x.paidP, 0);
      modal({
        title: project.name, size: 'modal-lg', footer: false,
        body: `<div class="report-summary">
            <div class="cell"><span>التكلفة</span><strong>${fmt(project.totalCostP, { decimals: 0 })}</strong></div>
            <div class="cell"><span>المستحق</span><strong>${fmt(due, { decimals: 0 })}</strong></div>
            <div class="cell"><span>المحصل</span><strong>${fmt(paid, { decimals: 0 })}</strong></div>
            <div class="cell"><span>المتبقي</span><strong>${fmt(Math.max(0, due - paid), { decimals: 0 })}</strong></div>
          </div>
          ${table({
            columns: [
              { label: 'الشقة', render: (a) => esc(a.unitNo || '-') },
              { label: 'النصيب', className: 'num', render: (a) => fmt(a.amountP, { decimals: 0 }) },
              { label: 'المدفوع', className: 'num', render: (a) => fmt(a.paidP, { decimals: 0 }) },
              { label: 'السياسة', render: (a) => esc(CLOSED_UNIT_POLICY[a.policy] || a.policy) },
              { label: 'الحالة', render: (a) => esc(a.status) }
            ],
            rows: allocs
          })}`
      });
    }
  });
}

function projectDialog(units, view) {
  modal({
    title: 'مشروع جديد', size: 'modal-lg', okText: 'إنشاء',
    body: `<div class="form-grid">
      <div><label class="form-label">اسم المشروع</label><input class="form-control" id="prjName" /></div>
      <div><label class="form-label">النوع</label><select class="form-select" id="prjType">
        ${Object.entries(PROJECT_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="form-label">التكلفة الإجمالية (ج.م)</label><input type="number" step="0.01" class="form-control" id="prjCost" /></div>
      <div><label class="form-label">طريقة التوزيع</label><select class="form-select" id="prjMethod">
        ${Object.entries(DISTRIBUTION_METHODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="form-label">سياسة الوحدة المغلقة</label><select class="form-select" id="prjPolicy">
        ${Object.entries(CLOSED_UNIT_POLICY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="form-label">تاريخ البداية</label><input type="date" class="form-control" id="prjStart" /></div>
      <div class="full"><label class="form-label">الوصف</label><input class="form-control" id="prjDesc" /></div>
    </div>
    <div class="mt-3"><label class="form-label">الوحدات المستفيدة (اتركها فارغة = كل الوحدات غير المغلقة)</label>
      <div class="dues-list" id="prjUnits">${units.map((u) => `<label class="due-item"><input type="checkbox" class="form-check-input" value="${u.id}" ${u.status !== 'closed' ? 'checked' : ''}><span class="grow">${esc(unitLabel(u))} — ${esc(u.residentName || '')}</span></label>`).join('')}</div>
    </div>`,
    onOk: async (wrap) => {
      const name = wrap.querySelector('#prjName').value.trim();
      const cost = parseAmountInput(wrap.querySelector('#prjCost').value);
      if (!name) throw new Error('اسم المشروع مطلوب');
      if (!cost) throw new Error('أدخل تكلفة صحيحة');
      const beneficiaries = Array.from(wrap.querySelectorAll('#prjUnits input:checked')).map((i) => i.value);
      try {
        const p = await createProject({
          name, description: wrap.querySelector('#prjDesc').value,
          type: wrap.querySelector('#prjType').value, totalCostP: cost,
          startDate: wrap.querySelector('#prjStart').value || null,
          distributionMethod: wrap.querySelector('#prjMethod').value,
          closedUnitPolicy: wrap.querySelector('#prjPolicy').value,
          beneficiaries, monthKey: state.monthKey, actor: state.user
        });
        const r = await distributeProject({ projectId: p.id, actor: state.user });
        toast(`تم إنشاء المشروع وتوزيعه على ${r.allocations.length} وحدة`);
        projectsModule(view);
      } catch (e) { errorToast(e); return false; }
    }
  });
}

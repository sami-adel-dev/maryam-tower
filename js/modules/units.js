/* إدارة الشقق والوحدات */
import { listUnits, saveUnit, archiveUnit, importUnits, unitLabel } from '../services/units.service.js';
import { computeUnitFee } from '../services/fee.service.js';
import { getSettings } from '../services/settings.service.js';
import { loadSnapshot, computeUnitStatement } from '../services/query.service.js';
import { state } from '../core/state.js';
import { table, modal, toast, errorToast, confirmDialog, sectionCard, readForm, badge } from '../core/ui.js';
import { fmt, toP } from '../utils/money.js';
import { esc, qs } from '../utils/dom.js';
import { UNIT_STATUS, RESIDENT_TYPE, UNIT_SIDE } from '../config/config.js';
import { unitStatusLabel, residentTypeLabel, statusBadge, missingLabel } from './shared.js';
import { exportRows, downloadUnitTemplate, readSheet } from '../utils/excel.js';
import { can } from '../services/auth.service.js';
import { fmtDate } from '../utils/date.js';

let search = '';

export default async function unitsModule(view) {
  const [units, settings] = await Promise.all([listUnits({ includeArchived: true }), getSettings()]);
  const snap = await loadSnapshot();
  const chargeByUnit = new Map(snap.charges.filter((c) => c.monthKey === state.monthKey).map((c) => [c.unitId, c]));

  const filtered = units.filter((u) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return [u.unitNo, u.ownerName, u.tenantName, u.phone1, u.phone2, String(u.floor)].some((v) => String(v || '').toLowerCase().includes(q));
  });

  const rows = filtered.map((u) => {
    const fee = computeUnitFee(u, settings);
    const charge = chargeByUnit.get(u.id);
    return { ...u, feeP: fee.feeP, feeReason: fee.reason, needsData: fee.needsData, charge };
  });

  view.innerHTML = `
    ${sectionCard({
      title: `الوحدات (${units.filter((u) => !u.archived).length})`,
      actions: `
        ${can('units.edit') ? '<button class="btn btn-sm btn-primary" id="btnAddUnit"><i class="bi bi-plus-lg"></i> وحدة جديدة</button>' : ''}
        ${can('units.edit') ? '<button class="btn btn-sm btn-outline-primary" id="btnImport"><i class="bi bi-upload"></i> استيراد</button>' : ''}
        <button class="btn btn-sm btn-outline-primary" id="btnTemplate"><i class="bi bi-file-earmark-excel"></i> قالب فارغ</button>
        <button class="btn btn-sm btn-outline-primary" id="btnExport"><i class="bi bi-download"></i> تصدير</button>
        <input type="file" id="fileImport" accept=".xlsx,.xls,.csv" hidden />`,
      body: `
        <div class="units-toolbar">
          <input class="form-control search" id="unitSearch" placeholder="بحث برقم الشقة أو الاسم أو الهاتف…" value="${esc(search)}" />
          <span class="text-muted small">${rows.length} نتيجة</span>
        </div>
        ${table({
          columns: [
            { label: 'م', render: (r) => esc(r.serial || '') },
            { label: 'الدور', render: (r) => esc(r.floor) },
            { label: 'الشقة', render: (r) => `<strong>${esc(unitLabel(r))}</strong>` },
            { label: 'المكان', render: (r) => esc(UNIT_SIDE[r.side] || '-') },
            { label: 'المالك', render: (r) => esc(r.ownerName || '-') },
            { label: 'الساكن', render: (r) => esc(r.residentName || '-') },
            { label: 'الهاتف', render: (r) => esc(r.phone1 || '-') },
            { label: 'النوع', render: (r) => esc(residentTypeLabel(r.residentType)) },
            { label: 'الحالة', render: (r) => esc(unitStatusLabel(r.status)) },
            { label: 'الأسانسير', render: (r) => (r.elevatorUse === true ? 'يستخدم' : r.elevatorUse === false ? 'لا يستخدم' : '—') },
            { label: 'الرسوم', className: 'num', render: (r) => (r.needsData ? `<span class="badge-pill badge-warning" title="${esc(r.feeReason)}">${esc(missingLabel(r.feeReason))}</span>` : fmt(r.feeP, { decimals: 0 })) },
            { label: 'حالة السداد', render: (r) => (r.charge ? statusBadge(r.charge.status) : '<span class="text-muted">—</span>') },
            { label: '', render: (r) => `
              <button class="btn-icon" data-statement="${r.id}" title="كشف الحساب"><i class="bi bi-file-text"></i></button>
              ${can('units.edit') ? `<button class="btn-icon" data-edit="${r.id}" title="تعديل"><i class="bi bi-pencil"></i></button>` : ''}
              ${can('units.archive') && !r.archived ? `<button class="btn-icon danger" data-archive="${r.id}" title="أرشفة"><i class="bi bi-archive"></i></button>` : ''}
              ${r.archived ? '<span class="badge-pill badge-muted">مؤرشفة</span>' : ''}` }
          ],
          rows,
          empty: 'لا توجد وحدات — ابدأ بالإعداد أو استيراد الملف'
        })}`
    })}`;

  view.querySelector('#unitSearch').addEventListener('input', (ev) => {
    search = ev.target.value;
    unitsModule(view);
  });
  const btn = (sel) => qs(sel);
  if (btn('#btnAddUnit')) btn('#btnAddUnit').addEventListener('click', () => unitForm(null, settings, () => unitsModule(view)));
  if (btn('#btnImport')) btn('#btnImport').addEventListener('click', () => view.querySelector('#fileImport').click());
  if (btn('#fileImport')) btn('#fileImport').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    try {
      const rowsIn = await readSheet(file);
      const res = await importUnits(rowsIn, state.user);
      toast(`تم الاستيراد: ${res.created} جديد، ${res.updated} محدّث${res.errors.length ? ` — ${res.errors.length} تحذير` : ''}`);
      if (res.errors.length) modal({ title: 'ملاحظات الاستيراد', body: `<ul class="small">${res.errors.slice(0, 30).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`, footer: false });
      unitsModule(view);
    } catch (e) { errorToast(e); }
  });
  btn('#btnTemplate').addEventListener('click', () => downloadUnitTemplate(settings));
  btn('#btnExport').addEventListener('click', () => exportRows(rows, [
    { label: 'مسلسل', value: (r) => r.serial || '' },
    { label: 'الدور', value: (r) => r.floor },
    { label: 'رقم الشقة', value: (r) => unitLabel(r) },
    { label: 'اسم المالك', value: (r) => r.ownerName || '' },
    { label: 'اسم الساكن', value: (r) => r.residentName || '' },
    { label: 'الهاتف', value: (r) => r.phone1 || '' },
    { label: 'الحالة', value: (r) => unitStatusLabel(r.status) },
    { label: 'النوع', value: (r) => residentTypeLabel(r.residentType) },
    { label: 'الرسوم', value: (r) => r.feeP / 100 }
  ], `الوحدات-${state.monthKey}.xlsx`, 'الوحدات'));

  view.addEventListener('click', async (ev) => {
    const edit = ev.target.closest('[data-edit]');
    const stmt = ev.target.closest('[data-statement]');
    const arch = ev.target.closest('[data-archive]');
    if (edit) {
      const unit = units.find((u) => u.id === edit.dataset.edit);
      unitForm(unit, settings, () => unitsModule(view));
    } else if (stmt) {
      const unit = units.find((u) => u.id === stmt.dataset.statement);
      showStatement(unit, snap);
    } else if (arch) {
      const unit = units.find((u) => u.id === arch.dataset.archive);
      const res = await confirmDialog({ title: 'أرشفة الوحدة', message: `أرشفة ${unitLabel(unit)}؟ لن تُحسب في الشهور الجديدة، ويبقى تاريخها المالي.`, okText: 'أرشفة', danger: true });
      if (res.ok) {
        try { await archiveUnit(unit.id, state.user); toast('تمت الأرشفة'); unitsModule(view); }
        catch (e) { errorToast(e); }
      }
    }
  });
}

function unitForm(unit, settings, onDone) {
  const u = unit || { side: 'right', status: 'unset', residentType: 'unset', floor: 1 };
  const fee = computeUnitFee(u, settings);
  modal({
    title: unit ? `تعديل وحدة ${unitLabel(unit)}` : 'إضافة وحدة',
    size: 'modal-lg',
    body: `
      <form id="unitForm">
        <div class="form-grid">
          <div><label class="form-label">مسلسل</label><input type="number" class="form-control" name="serial" value="${esc(u.serial || '')}" /></div>
          <div><label class="form-label">الدور</label><input type="number" class="form-control" name="floor" value="${esc(u.floor)}" required /></div>
          <div><label class="form-label">رقم الشقة</label><input class="form-control" name="unitNo" value="${esc(u.unitNo || '')}" /></div>
          <div><label class="form-label">مكان الشقة</label>
            <select class="form-select" name="side">${Object.entries(UNIT_SIDE).map(([k, v]) => `<option value="${k}" ${u.side === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div><label class="form-label">حالة الشقة</label>
            <select class="form-select" name="status">${Object.entries(UNIT_STATUS).map(([k, v]) => `<option value="${k}" ${u.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div><label class="form-label">نوع الساكن</label>
            <select class="form-select" name="residentType">${Object.entries(RESIDENT_TYPE).map(([k, v]) => `<option value="${k}" ${u.residentType === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div><label class="form-label">اسم المالك</label><input class="form-control" name="ownerName" value="${esc(u.ownerName || '')}" /></div>
          <div><label class="form-label">اسم الساكن</label><input class="form-control" name="tenantName" value="${esc(u.tenantName || '')}" /></div>
          <div><label class="form-label">رقم الهاتف الأساسي</label><input class="form-control" name="phone1" value="${esc(u.phone1 || '')}" /></div>
          <div><label class="form-label">رقم هاتف إضافي</label><input class="form-control" name="phone2" value="${esc(u.phone2 || '')}" /></div>
          <div><label class="form-label">استخدام الأسانسير</label>
            <select class="form-select" name="elevatorUse">
              <option value="" ${u.elevatorUse === null || u.elevatorUse === undefined ? 'selected' : ''}>غير محدد</option>
              <option value="yes" ${u.elevatorUse === true ? 'selected' : ''}>يستخدم</option>
              <option value="no" ${u.elevatorUse === false ? 'selected' : ''}>لا يستخدم</option>
            </select></div>
          <div><label class="form-label">استخدام المياه</label>
            <select class="form-select" name="waterUse">
              <option value="" ${u.waterUse === null || u.waterUse === undefined ? 'selected' : ''}>غير محدد</option>
              <option value="yes" ${u.waterUse === true ? 'selected' : ''}>يستخدم</option>
              <option value="no" ${u.waterUse === false ? 'selected' : ''}>لا يستخدم</option>
            </select></div>
          <div><label class="form-label">المساحة (م²)</label><input type="number" step="0.01" class="form-control" name="area" value="${esc(u.area || '')}" /></div>
          <div><label class="form-label">نسبة الملكية</label><input type="number" step="0.01" class="form-control" name="ownershipShare" value="${esc(u.ownershipShare || '')}" /></div>
          <div><label class="form-label">رسوم مخصصة (اختياري)</label><input type="number" step="0.01" class="form-control" name="feeOverride" value="${u.feeOverrideP ? u.feeOverrideP / 100 : ''}" />
            <div class="help-text">اتركها فارغة لاستخدام رسوم الحالة والنوع من الإعدادات.</div></div>
          <div class="full"><label class="form-label">ملاحظات</label><textarea class="form-control" name="notes" rows="2">${esc(u.notes || '')}</textarea></div>
        </div>
        <div class="hint-box mt-3" id="feePreview">
          الرسوم المحسوبة الآن: <strong>${fee.needsData ? 'بيانات ناقصة' : fmt(fee.feeP, { decimals: 0 }) + ' ج.م'}</strong>
          ${fee.needsData ? ` — ${esc(fee.reason)}` : ''}
        </div>
      </form>`,
    onOk: async (wrap) => {
      const d = readForm(wrap.querySelector('#unitForm'));
      const payload = {
        ...u,
        serial: d.serial, floor: d.floor, unitNo: d.unitNo, side: d.side,
        status: d.status, residentType: d.residentType,
        ownerName: d.ownerName, tenantName: d.tenantName,
        phone1: d.phone1, phone2: d.phone2,
        elevatorUse: d.elevatorUse === 'yes' ? true : d.elevatorUse === 'no' ? false : null,
        waterUse: d.waterUse === 'yes' ? true : d.waterUse === 'no' ? false : null,
        area: d.area, ownershipShare: d.ownershipShare,
        feeOverrideP: d.feeOverride ? toP(d.feeOverride) : null,
        notes: d.notes,
        id: unit ? unit.id : undefined
      };
      try { await saveUnit(payload, state.user); toast(unit ? 'تم تحديث الوحدة' : 'تمت إضافة الوحدة'); onDone(); }
      catch (e) { errorToast(e); return false; }
    }
  });
}

function showStatement(unit, snap) {
  const st = computeUnitStatement(unit.id, snap);
  if (!st) return;
  modal({
    title: `كشف حساب — ${unitLabel(unit)}`,
    size: 'modal-xl',
    footer: false,
    body: `
      <div class="d-flex gap-3 flex-wrap mb-3">
        <div class="unit-card flex-fill"><h6>${esc(unitLabel(unit))}</h6>
          <div class="kv"><span>الدور</span><span>${esc(unit.floor)}</span></div>
          <div class="kv"><span>المالك</span><span>${esc(unit.ownerName || '-')}</span></div>
          <div class="kv"><span>الساكن</span><span>${esc(unit.residentName || '-')}</span></div>
          <div class="kv"><span>الهاتف</span><span>${esc(unit.phone1 || '-')}</span></div></div>
        <div class="unit-card flex-fill"><h6>الإجماليات</h6>
          <div class="kv"><span>إجمالي الرسوم</span><span>${fmt(st.totalFeeP, { decimals: 0 })}</span></div>
          <div class="kv"><span>إجمالي المدفوع</span><span>${fmt(st.totalPaidP, { decimals: 0 })}</span></div>
          <div class="kv"><span>إجمالي المتبقي</span><span class="amount-neg">${fmt(st.totalOutstandingP, { decimals: 0 })}</span></div>
          <div class="kv"><span>ديون مؤجلة</span><span>${fmt(st.deferredP, { decimals: 0 })}</span></div></div>
      </div>
      <h6 class="mt-3">سجل الاشتراكات</h6>
      ${table({
        columns: [
          { label: 'الشهر', render: (r) => esc(r.monthKey) },
          { label: 'الرسوم', className: 'num', render: (r) => fmt(r.feeP, { decimals: 0 }) },
          { label: 'المدفوع', className: 'num', render: (r) => fmt(r.paidP, { decimals: 0 }) },
          { label: 'المتبقي', className: 'num', render: (r) => fmt(r.remainingP, { decimals: 0 }) },
          { label: 'الحالة', render: (r) => statusBadge(r.status) }
        ],
        rows: st.chargeRows.slice().reverse(),
        empty: 'لا توجد مستحقات'
      })}
      <h6 class="mt-3">سجل المدفوعات</h6>
      ${table({
        columns: [
          { label: 'التاريخ', render: (r) => fmtDate(r.date) },
          { label: 'الإيصال', render: (r) => esc(r.receiptNo || '-') },
          { label: 'المبلغ', className: 'num', render: (r) => fmt(r.amountP, { decimals: 0 }) },
          { label: 'الحالة', render: (r) => statusBadge(r.status) }
        ],
        rows: st.payments,
        empty: 'لا توجد مدفوعات'
      })}
      <h6 class="mt-3">مديونيات الصيانة</h6>
      ${table({
        columns: [
          { label: 'المشروع', render: (r) => esc(r.projectName) },
          { label: 'المبلغ', className: 'num', render: (r) => fmt(r.amountP, { decimals: 0 }) },
          { label: 'المدفوع', className: 'num', render: (r) => fmt(r.paidP, { decimals: 0 }) },
          { label: 'الحالة', render: (r) => esc(r.status) }
        ],
        rows: st.maintRows,
        empty: 'لا توجد مديونيات صيانة'
      })}`
  });
}

/* الإعدادات: بيانات العقار، الرسوم، قواعد الترحيل، المستخدمون */
import { getSettings, saveSettings } from '../services/settings.service.js';
import { listUsers, listRoles, updateUserRole, can } from '../services/auth.service.js';
import { state } from '../core/state.js';
import { sectionCard, modal, toast, errorToast, table } from '../core/ui.js';
import { esc, qs } from '../utils/dom.js';
import { readForm } from '../core/ui.js';
import { toP, fmt } from '../utils/money.js';
import { FEE_CATEGORY, PERMISSIONS } from '../config/config.js';

export default async function settingsModule(view) {
  const s = await getSettings({ force: true });
  const [users, roles] = await Promise.all([listUsers(), listRoles()]);

  view.innerHTML = `
    ${sectionCard({
      title: 'بيانات العقار',
      actions: can('settings.edit') ? '<button class="btn btn-sm btn-primary" id="btnSaveProperty"><i class="bi bi-check2"></i> حفظ</button>' : '',
      body: `<form id="propertyForm"><div class="form-grid">
        <div><label class="form-label">اسم العقار</label><input class="form-control" name="buildingName" value="${esc(s.buildingName)}" /></div>
        <div><label class="form-label">العنوان</label><input class="form-control" name="buildingAddress" value="${esc(s.buildingAddress)}" /></div>
        <div><label class="form-label">رقم الهاتف</label><input class="form-control" name="phone" value="${esc(s.phone)}" /></div>
        <div><label class="form-label">رابط الشعار</label><input class="form-control" name="logo" value="${esc(s.logo)}" placeholder="assets/logo.png" /></div>
        <div><label class="form-label">عدد الأدوار</label><input type="number" class="form-control" name="floorsCount" value="${s.floorsCount}" /></div>
        <div><label class="form-label">شقق لكل دور</label><input type="number" class="form-control" name="unitsPerFloor" value="${s.unitsPerFloor}" /></div>
        <div><label class="form-label">مسؤول الإدارة</label><input class="form-control" name="managerName" value="${esc(s.managerName)}" /></div>
        <div><label class="form-label">أمين الصندوق</label><input class="form-control" name="treasurerName" value="${esc(s.treasurerName)}" /></div>
        <div><label class="form-label">بداية السنة المالية (شهر)</label><input type="number" min="1" max="12" class="form-control" name="fiscalYearStart" value="${s.fiscalYearStart}" /></div>
        <div><label class="form-label">بادئة رقم الإيصال</label><input class="form-control" name="receiptPrefix" value="${esc(s.receiptPrefix)}" /></div>
        <div><label class="form-label">تذييل الإيصال</label><input class="form-control" name="receiptFooter" value="${esc(s.receiptFooter)}" /></div>
        <div><label class="form-label">ملاحظة الإيصال</label><input class="form-control" name="receiptNote" value="${esc(s.receiptNote)}" /></div>
      </div></form>`
    })}

    ${sectionCard({
      title: 'رسوم الاشتراك الشهري',
      actions: can('settings.edit') ? '<button class="btn btn-sm btn-primary" id="btnSaveFees"><i class="bi bi-check2"></i> حفظ الرسوم</button>' : '',
      body: `<form id="feesForm"><div class="form-grid">
        ${Object.entries(FEE_CATEGORY).map(([key, label]) => `
          <div><label class="form-label">${esc(label)}</label>
            <input type="number" step="0.01" class="form-control" name="fee_${key}" value="${s.fees[key]}" /></div>`).join('')}
      </div>
      <div class="hint-box mt-3">تغيير الرسوم لا يؤثر على أي شهر تم إنشاؤه. الشهور الجديدة فقط تأخذ القيم الجديدة، وكل شهر يحتفظ بنسخته المجمدة.</div>
      <div class="mt-3"><strong>سياسة الوحدة المغلقة:</strong>
        <select class="form-select mt-1" name="closedUnitFeePayer" style="max-width:320px">
          <option value="owner" ${s.closedUnitFeePayer === 'owner' ? 'selected' : ''}>تُحمَّل على المالك في سجل الوحدة</option>
          <option value="unit" ${s.closedUnitFeePayer === 'unit' ? 'selected' : ''}>تُحمَّل على الوحدة</option>
        </select></div>
      </form>`
    })}

    ${sectionCard({
      title: 'قواعد إضافية (غير محددة في النص الأصلي — قابلة للتعديل)',
      actions: can('settings.edit') ? '<button class="btn btn-sm btn-primary" id="btnSaveRules"><i class="bi bi-check2"></i> حفظ</button>' : '',
      body: `<form id="rulesForm">
        <div class="form-grid">
          <div><label class="form-label">رسوم «تحت التشطيب»</label>
            <select class="form-select" name="rule_finishing">${Object.entries(FEE_CATEGORY).map(([k, v]) => `<option value="${k}" ${s.statusFeeRules.finishing === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div><label class="form-label">رسوم «غير مباعة»</label>
            <select class="form-select" name="rule_unsold">${Object.entries(FEE_CATEGORY).map(([k, v]) => `<option value="${k}" ${s.statusFeeRules.unsold === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        </div>
        <div class="mt-3">
          <label class="form-check"><input class="form-check-input" type="checkbox" name="carry_unpaid" ${s.carryRules.carryUnpaidCharges ? 'checked' : ''}> ترحيل الاشتراكات غير المسددة إلى الشهر التالي</label>
          <label class="form-check"><input class="form-check-input" type="checkbox" name="carry_deferred" ${s.carryRules.carryDeferredDebts ? 'checked' : ''}> إظهار الديون المؤجلة في كشف الوحدة دون تحميلها</label>
          <label class="form-check"><input class="form-check-input" type="checkbox" name="carry_fund" ${s.carryRules.carryFundBalance ? 'checked' : ''}> ترحيل رصيد الصندوق الفعلي</label>
        </div>
        <div class="hint-box mt-2">النص الأصلي لم يحدد رسوم الوحدات «تحت التشطيب» و«غير المباعة»؛ القيمة الافتراضية هنا اختيار قابل للتغيير وليست قاعدة من النص.</div>
      </form>`
    })}

    ${sectionCard({
      title: 'المستخدمون والصلاحيات',
      actions: can('users.manage') ? '<button class="btn btn-sm btn-outline-primary" id="btnRolesInfo"><i class="bi bi-shield-lock"></i> الأدوار</button>' : '',
      body: table({
        columns: [
          { label: 'الاسم', render: (u) => esc(u.name || '-') },
          { label: 'البريد', render: (u) => esc(u.email || '-') },
          { label: 'الدور', render: (u) => `<select class="form-select form-select-sm" data-role="${u.id}" ${can('users.manage') ? '' : 'disabled'}>
              ${roles.map((r) => `<option value="${r.id}" ${u.roleId === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>` },
          { label: 'الحالة', render: (u) => (u.active === false ? 'معطل' : 'نشط') }
        ],
        rows: users,
        empty: 'لا يوجد مستخدمون'
      })
    })}`;

  const save = async (patch, msg) => {
    try { await saveSettings(patch, state.user); toast(msg); state.settings = await getSettings({ force: true }); settingsModule(view); }
    catch (e) { errorToast(e); }
  };
  const bind = (sel, fn) => { const el = qs(sel); if (el) el.addEventListener('click', fn); };
  bind('#btnSaveProperty', () => {
    const d = readForm(view.querySelector('#propertyForm'));
    save({ ...d, floorsCount: Number(d.floorsCount), unitsPerFloor: Number(d.unitsPerFloor), fiscalYearStart: Number(d.fiscalYearStart) }, 'تم حفظ بيانات العقار');
  });
  bind('#btnSaveFees', () => {
    const d = readForm(view.querySelector('#feesForm'));
    save({
      fees: { owner_elevator: d.fee_owner_elevator, owner_no_elevator: d.fee_owner_no_elevator, tenant: d.fee_tenant, closed: d.fee_closed },
      closedUnitFeePayer: d.closedUnitFeePayer
    }, 'تم حفظ الرسوم — تطبق على الشهور الجديدة فقط');
  });
  bind('#btnSaveRules', () => {
    const d = readForm(view.querySelector('#rulesForm'));
    save({
      statusFeeRules: { finishing: d.rule_finishing, unsold: d.rule_unsold },
      carryRules: { carryUnpaidCharges: d.carry_unpaid, carryDeferredDebts: d.carry_deferred, carryFundBalance: d.carry_fund }
    }, 'تم حفظ القواعد');
  });
  bind('#btnRolesInfo', () => {
    modal({
      title: 'الأدوار والصلاحيات', size: 'modal-lg', footer: false,
      body: roles.map((r) => `<h6 class="mt-2">${esc(r.name)}</h6>
        <div class="small text-muted">${r.permissions.map((p) => esc(PERMISSIONS[p] || p)).join(' · ')}</div>`).join('')
    });
  });
  view.addEventListener('change', async (ev) => {
    const sel = ev.target.closest('[data-role]');
    if (!sel || !can('users.manage')) return;
    try { await updateUserRole(sel.dataset.role, { roleId: sel.value }, state.user); toast('تم تحديث الدور'); }
    catch (e) { errorToast(e); }
  });
}

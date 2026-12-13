/* الإعداد الأول: بيانات العقار + الرسوم + توليد الوحدات أو استيرادها */
import { getSettings, saveSettings } from '../services/settings.service.js';
import { generateUnits, listUnits } from '../services/units.service.js';
import { toast, errorToast, readForm } from '../core/ui.js';
import { esc, qs } from '../utils/dom.js';
import { downloadUnitTemplate } from '../utils/excel.js';
import { navigate } from '../core/router.js';

export default async function onboarding(view) {
  const s = await getSettings({ force: true });
  view.innerHTML = `
    <div class="card-panel">
      <div class="card-head"><h6><i class="bi bi-stars"></i> إعداد العقار لأول مرة</h6></div>
      <div class="card-body">
        <p class="text-muted">قاعدة البيانات فارغة. ابدأ ببيانات العقار والرسوم، ثم أنشئ هيكل الوحدات وأكمل بياناته من شاشة الشقق أو من ملف الاستيراد.</p>
        <form id="onboardingForm">
          <div class="form-grid">
            <div><label class="form-label">اسم العقار</label><input class="form-control" name="buildingName" value="${esc(s.buildingName)}" required /></div>
            <div><label class="form-label">العنوان</label><input class="form-control" name="buildingAddress" value="${esc(s.buildingAddress)}" /></div>
            <div><label class="form-label">هاتف الإدارة</label><input class="form-control" name="phone" value="${esc(s.phone)}" /></div>
            <div><label class="form-label">اسم مسؤول الإدارة</label><input class="form-control" name="managerName" value="${esc(s.managerName)}" /></div>
            <div><label class="form-label">اسم أمين الصندوق</label><input class="form-control" name="treasurerName" value="${esc(s.treasurerName)}" /></div>
            <div><label class="form-label">عدد الأدوار</label><input type="number" class="form-control" name="floorsCount" value="${s.floorsCount}" min="1" /></div>
            <div><label class="form-label">شقق لكل دور</label><input type="number" class="form-control" name="unitsPerFloor" value="${s.unitsPerFloor}" min="1" /></div>
            <div><label class="form-label">بادئة رقم الإيصال</label><input class="form-control" name="receiptPrefix" value="${esc(s.receiptPrefix)}" /></div>
          </div>
          <div class="unit-form-section">
            <h6>رسوم الاشتراك الشهرية (بالجنيه)</h6>
            <div class="form-grid">
              <div><label class="form-label">مالك يستخدم الأسانسير</label><input type="number" step="0.01" class="form-control" name="fee_owner_elevator" value="${s.fees.owner_elevator}" /></div>
              <div><label class="form-label">مالك لا يستخدم الأسانسير</label><input type="number" step="0.01" class="form-control" name="fee_owner_no_elevator" value="${s.fees.owner_no_elevator}" /></div>
              <div><label class="form-label">مستأجر</label><input type="number" step="0.01" class="form-control" name="fee_tenant" value="${s.fees.tenant}" /></div>
              <div><label class="form-label">شقة مغلقة</label><input type="number" step="0.01" class="form-control" name="fee_closed" value="${s.fees.closed}" /></div>
            </div>
          </div>
          <div class="d-flex gap-2 mt-3 flex-wrap">
            <button class="btn btn-primary" type="submit"><i class="bi bi-check2"></i> حفظ وبدء الاستخدام</button>
            <button class="btn btn-outline-primary" type="button" id="btnTemplate"><i class="bi bi-file-earmark-excel"></i> تنزيل ملف استيراد الوحدات</button>
          </div>
        </form>
      </div>
    </div>`;

  const form = view.querySelector('#onboardingForm');
  const templateBtn = view.querySelector('#btnTemplate');
  const submitBtn = form.querySelector('button[type=submit]');
  if (templateBtn) templateBtn.addEventListener('click', () => downloadUnitTemplate(s));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (submitBtn.disabled) return;
    submitBtn.disabled = true;
    const original = submitBtn.innerHTML;
    submitBtn.innerHTML = 'جارٍ الحفظ…';
    const d = readForm(form);
    try {
      await saveSettings({
        buildingName: d.buildingName, buildingAddress: d.buildingAddress, phone: d.phone,
        managerName: d.managerName, treasurerName: d.treasurerName,
        floorsCount: d.floorsCount, unitsPerFloor: d.unitsPerFloor,
        totalUnits: d.floorsCount * d.unitsPerFloor,
        receiptPrefix: d.receiptPrefix || 'R',
        fees: {
          owner_elevator: d.fee_owner_elevator, owner_no_elevator: d.fee_owner_no_elevator,
          tenant: d.fee_tenant, closed: d.fee_closed
        }
      }, { id: 'setup', name: 'الإعداد الأول' });
      // لا تُنشئ الوحدات مرتين إذا كانت موجودة بالفعل
      const existing = await listUnits({ includeArchived: true });
      if (existing.length === 0) {
        const res = await generateUnits({ floorsCount: d.floorsCount, unitsPerFloor: d.unitsPerFloor, actor: { id: 'setup', name: 'الإعداد الأول' } });
        toast(`تم إنشاء ${res.created} وحدة — أكمل بياناتها من شاشة الشقق`);
      } else {
        toast(`تم حفظ الإعدادات. توجد ${existing.length} وحدة بالفعل ولم تُنشأ وحدات جديدة.`);
      }
      navigate('units');
    } catch (e) {
      errorToast(e);
      // لا نُبقي المستخدم عالقاً: إذا كانت الوحدات موجودة ننتقل مباشرة إلى شاشتها
      const after = await listUnits({ includeArchived: true }).catch(() => []);
      if (after.length > 0) {
        toast('الإعدادات محفوظة والوحدات موجودة — تم الانتقال إلى شاشة الشقق', 'info');
        navigate('units');
        return;
      }
      submitBtn.disabled = false;
      submitBtn.innerHTML = original;
    }
  });
}

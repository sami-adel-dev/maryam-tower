/* النسخ الاحتياطي والاستعادة */
import { exportBackup, restoreBackup, validateBackup, backupFileName, lastBackupInfo } from '../services/backup.service.js';
import { state } from '../core/state.js';
import { sectionCard, modal, toast, errorToast, confirmDialog } from '../core/ui.js';
import { esc, qs, download } from '../utils/dom.js';
import { fmtDateTime } from '../utils/date.js';
import { can } from '../services/auth.service.js';

export default async function backupModule(view) {
  let last = null;
  try { last = await lastBackupInfo(); } catch (e) { /* ignore */ }

  view.innerHTML = `
    ${sectionCard({
      title: 'النسخ الاحتياطي',
      body: `
        <p class="text-muted">نسخة JSON كاملة لكل المجموعات (الوحدات، الشهور، المستحقات، الدفعات، الإيصالات، المصروفات، الصندوق، المشروعات، الديون، الإعدادات، سجل العمليات).</p>
        <div class="d-flex gap-2 flex-wrap">
          ${can('backup.export') ? '<button class="btn btn-primary" id="btnExportBackup"><i class="bi bi-download"></i> تصدير نسخة الآن</button>' : ''}
          ${can('backup.restore') ? '<button class="btn btn-outline-primary" id="btnImportBackup"><i class="bi bi-upload"></i> استعادة من ملف</button>' : ''}
          <input type="file" id="fileBackup" accept=".json" hidden />
        </div>
        <div class="mt-3 text-muted small">آخر نسخة: ${last ? esc(fmtDateTime(last.ts)) : 'لا توجد نسخة مسجلة'}</div>`
    })}
    ${sectionCard({
      title: 'ملاحظات مهمة',
      body: `<ul class="mb-0 small">
        <li>الاستعادة الافتراضية «إضافة الناقص فقط» ولا تحذف شيئاً.</li>
        <li>خيار «استبدال كامل» يحذف البيانات الحالية بعد تأكيد صريح، ويأخذ نسخة أمان قبلها.</li>
        <li>الملف يُتحقق من صحته قبل أي كتابة، وأي خطأ يوقف العملية بالكامل.</li>
      </ul>`
    })}`;

  view.querySelector('#btnExportBackup').addEventListener('click', async () => {
    try {
      const payload = await exportBackup();
      download(backupFileName(), JSON.stringify(payload, null, 2));
      toast('تم تصدير النسخة');
    } catch (e) { errorToast(e); }
  });

  view.querySelector('#btnImportBackup').addEventListener('click', () => view.querySelector('#fileBackup').click());
  view.querySelector('#fileBackup').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const check = validateBackup(payload);
      if (!check.ok) {
        modal({ title: 'ملف غير صالح', footer: false, body: `<ul class="small text-danger">${check.errors.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` });
        return;
      }
      const counts = Object.entries(payload.collections).map(([k, v]) => `${k}: ${v.length}`).join(' · ');
      const choice = await confirmDialog({
        title: 'استعادة نسخة',
        message: `الملف صالح (${counts}). اضغط «استعادة» لإضافة الناقص فقط.`,
        okText: 'استعادة (إضافة الناقص)'
      });
      if (!choice.ok) return;
      const res = await restoreBackup(payload, { mode: 'merge', actor: state.user });
      toast(`تمت الاستعادة: ${res.added} سجل مضاف، ${res.skipped} موجود مسبقاً`);
    } catch (e) { errorToast(e); }
  });
}

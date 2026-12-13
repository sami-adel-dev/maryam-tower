/* سجل العمليات */
import { listAudit } from '../services/audit.service.js';
import { sectionCard, table } from '../core/ui.js';
import { esc } from '../utils/dom.js';
import { fmtDateTime } from '../utils/date.js';
import { exportRows } from '../utils/excel.js';

const ACTION_LABELS = {
  'month.create': 'إنشاء شهر', 'month.close': 'إغلاق شهر', 'month.reopen': 'إعادة فتح شهر',
  'month.recalc': 'إعادة حساب شهر', 'payment.create': 'تسجيل دفعة', 'payment.cancel': 'إلغاء دفعة',
  'expense.create': 'تسجيل مصروف', 'expense.cancel': 'إلغاء مصروف', 'charge.exempt': 'إعفاء مستحق',
  'charge.defer': 'تأجيل مستحق', 'debt.activate': 'تنشيط دين', 'project.create': 'إنشاء مشروع',
  'project.distribute': 'توزيع تكلفة', 'receipt.reprint': 'إعادة طباعة إيصال',
  'settings.update': 'تعديل الإعدادات', 'unit.create': 'إضافة وحدة', 'unit.update': 'تعديل وحدة',
  'unit.archive': 'أرشفة وحدة', 'units.generate': 'توليد وحدات', 'units.import': 'استيراد وحدات',
  'backup.restore': 'استعادة نسخة', 'auth.login': 'تسجيل دخول', 'auth.logout': 'خروج',
  'user.update': 'تعديل مستخدم'
};

export default async function auditModule(view) {
  const rows = await listAudit({ limit: 400 });
  view.innerHTML = sectionCard({
    title: `سجل العمليات (${rows.length})`,
    actions: '<button class="btn btn-sm btn-outline-primary" id="btnExportAudit"><i class="bi bi-download"></i> تصدير</button>',
    body: table({
      columns: [
        { label: 'الوقت', render: (r) => esc(fmtDateTime(r.ts)) },
        { label: 'العملية', render: (r) => esc(ACTION_LABELS[r.action] || r.action) },
        { label: 'الوصف', render: (r) => esc(r.description || '') },
        { label: 'المستخدم', render: (r) => esc(r.userName || '-') },
        { label: 'السبب', render: (r) => esc(r.reason || '') }
      ],
      rows,
      empty: 'لا توجد عمليات مسجلة'
    })
  });
  document.querySelector('#btnExportAudit').addEventListener('click', () => exportRows(rows, [
    { label: 'الوقت', value: (r) => r.ts }, { label: 'العملية', value: (r) => ACTION_LABELS[r.action] || r.action },
    { label: 'الوصف', value: (r) => r.description }, { label: 'المستخدم', value: (r) => r.userName }
  ], 'سجل-العمليات.xlsx', 'السجل'));
}

/* =========================================================================
 *  Excel: تصدير الجداول + قالب استيراد الوحدات + قراءة الملفات (SheetJS)
 * ========================================================================= */
import { UNIT_IMPORT_HEADERS } from '../services/units.service.js';
import { download } from './dom.js';

function XLSX() {
  const lib = globalThis.XLSX;
  if (!lib) throw new Error('مكتبة Excel غير محمّلة');
  return lib;
}

export function exportRows(rows, columns, filename, sheetName = 'بيانات') {
  const lib = XLSX();
  const data = [columns.map((c) => c.label), ...rows.map((row) => columns.map((c) => (c.value ? c.value(row) : row[c.key] ?? '')))];
  const ws = lib.utils.aoa_to_sheet(data);
  ws['!cols'] = columns.map(() => ({ wch: 16 }));
  const wb = lib.utils.book_new();
  lib.utils.book_append_sheet(wb, ws, sheetName);
  lib.writeFile(wb, filename);
}

export function exportSheets(sheets, filename) {
  const lib = XLSX();
  const wb = lib.utils.book_new();
  sheets.forEach(({ name, rows, columns }) => {
    const data = [columns.map((c) => c.label), ...rows.map((row) => columns.map((c) => (c.value ? c.value(row) : row[c.key] ?? '')))];
    const ws = lib.utils.aoa_to_sheet(data);
    ws['!cols'] = columns.map(() => ({ wch: 16 }));
    lib.utils.book_append_sheet(wb, ws, name);
  });
  lib.writeFile(wb, filename);
}

/** قالب استيراد فارغ: 26 صفاً حسب إعدادات العقار، بلا أي بيانات مخترعة */
export function downloadUnitTemplate(settings) {
  const lib = XLSX();
  const floors = Number(settings && settings.floorsCount) || 13;
  const perFloor = Number(settings && settings.unitsPerFloor) || 2;
  const total = floors * perFloor;

  const header = [...UNIT_IMPORT_HEADERS];
  const rows = [header];
  for (let i = 1; i <= total; i += 1) {
    const floor = Math.ceil(i / perFloor);
    const idx = (i - 1) % perFloor;
    rows.push([i, floor, '', idx === 0 ? 'يمين السلم' : 'يسار السلم', '', '', '', '', '', '', '', '', '', '', '']);
  }

  const ws = lib.utils.aoa_to_sheet(rows);
  ws['!cols'] = header.map((h) => ({ wch: Math.max(12, h.length + 4) }));

  const guide = [
    ['تعليمات ملء القالب'],
    [''],
    ['• لا تغيّر أسماء الأعمدة في الصف الأول.'],
    ['• رقم الشقة هو المفتاح: عند الاستيراد يُطابق الموجود ويُحدّثه، وإلا يُنشئ وحدة جديدة.'],
    ['• حالة الشقة: ساكنة | مغلقة | تحت التشطيب | غير مباعة'],
    ['• نوع الساكن: مالك | مستأجر | مغلقة'],
    ['• استخدام الأسانسير والمياه: اكتب «يستخدم» أو «لا يستخدم» (وتُقبل أيضاً «يستخدم الأسانسير» و«لا يستخدم الأسانسير» و«نعم»/«لا»).'],
    ['• الأعمدة الاختيارية: المساحة، نسبة الملكية، ملاحظات.'],
    ['• احفظ الملف بصيغة xlsx ثم استورده من شاشة «إدارة الشقق».'],
    [`• عدد الصفوف في هذا القالب: ${total} وحدة (${floors} دور × ${perFloor} شقة).`]
  ];
  const ws2 = lib.utils.aoa_to_sheet(guide);
  ws2['!cols'] = [{ wch: 90 }];

  const wb = lib.utils.book_new();
  lib.utils.book_append_sheet(wb, ws, 'الوحدات');
  lib.utils.book_append_sheet(wb, ws2, 'تعليمات');
  lib.writeFile(wb, 'قالب-استيراد-الوحدات.xlsx');
}

/** قراءة ملف Excel/CSV وإرجاع صفوف كائنات */
export async function readSheet(file) {
  const lib = XLSX();
  const buf = await file.arrayBuffer();
  const wb = lib.read(buf, { type: 'array' });
  const first = wb.SheetNames[0];
  const ws = wb.Sheets[first];
  return lib.utils.sheet_to_json(ws, { defval: '' });
}

export function exportCsv(filename, rows, columns) {
  const lib = XLSX();
  const data = [columns.map((c) => c.label), ...rows.map((row) => columns.map((c) => (c.value ? c.value(row) : row[c.key] ?? '')))];
  const ws = lib.utils.aoa_to_sheet(data);
  const csv = lib.utils.sheet_to_csv(ws);
  download(filename, '\uFEFF' + csv, 'text/csv;charset=utf-8');
}

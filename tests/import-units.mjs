/* اختبار استيراد الوحدات: صيغ «يستخدم/لا يستخدم الأسانسير» وحساب الرسوم */
import { createFakeStore } from './fake-store.mjs';
import { setStore } from '../js/database/store.js';
import { setProfile } from '../js/services/auth.service.js';
import { parseBool, mapImportRow, importUnits } from '../js/services/units.service.js';
import { computeUnitFee } from '../js/services/fee.service.js';
import { DEFAULT_SETTINGS } from '../js/config/config.js';

setStore(createFakeStore());
setProfile({ id: 't', name: 'مدير', roleId: 'admin', permissions: [], active: true, hasProfile: true });

let pass = 0; let fail = 0;
const ok = (n, c, d = '') => { if (c) { pass += 1; console.log(`  ✓ ${n}`); } else { fail += 1; console.log(`  ✗ ${n} ${d}`); } };

ok('«لا يستخدم الأسانسير» → false', parseBool('لا يستخدم الأسانسير') === false);
ok('«يستخدم الأسانسير» → true', parseBool('يستخدم الأسانسير') === true);
ok('مسافات زائدة', parseBool('  لا  يستخدم  الأسانسير ') === false);
ok('قيمة فارغة → null', parseBool('') === null);

const row = {
  'مسلسل': 5, 'الدور': 3, 'رقم الشقة': '301', 'مكان الشقة': 'يمين السلم',
  'اسم المالك': 'مالك تجريبي', 'اسم الساكن': '', 'رقم الهاتف الأساسي': '0100',
  'رقم هاتف إضافي': '', 'حالة الشقة': 'ساكنة', 'نوع الساكن': 'مالك',
  'استخدام الأسانسير': 'لا يستخدم الأسانسير', 'استخدام المياه': 'يستخدم', 'المساحة': '', 'نسبة الملكية': '', 'ملاحظات': ''
};
const mapped = mapImportRow(row);
ok('الخريطة: elevatorUse=false', mapped.elevatorUse === false, String(mapped.elevatorUse));
ok('الخريطة: waterUse=true', mapped.waterUse === true);
const settings = { ...DEFAULT_SETTINGS, fees: { owner_elevator: 170, owner_no_elevator: 150, tenant: 220, closed: 75 } };
const fee = computeUnitFee({ ...mapped, status: 'occupied', residentType: 'owner' }, settings);
ok('رسوم المالك بدون أسانسير = 150', fee.feeP === 15000 && fee.category === 'owner_no_elevator', `${fee.feeP} ${fee.category}`);

const res = await importUnits([row, { ...row, 'رقم الشقة': '302', 'استخدام الأسانسير': 'يستخدم الأسانسير', 'مسلسل': 6 }], { id: 't', name: 'مدير' });
ok('استيراد صفين', res.created === 2 && res.errors.length === 0, JSON.stringify(res));
const saved = await createFakeStore().list; // noop to keep reference
const store = (await import('../js/database/store.js')).getStore();
const units = await store.list('units');
ok('حُفظت قيم الأسانسير', units.length === 2 && units.some((u) => u.elevatorUse === false) && units.some((u) => u.elevatorUse === true));
ok('رسوم الوحدة 301 = 150', computeUnitFee(units.find((u) => u.unitNo === '301'), settings).feeP === 15000);

console.log(`\nالنتيجة: ${pass} ناجح، ${fail} فاشل`);
process.exit(fail ? 1 : 0);

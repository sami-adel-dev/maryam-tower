/* =========================================================================
 *  ثوابت النظام: أسماء الجداول، الحالات، التصنيفات، الصلاحيات، القوائم
 * ========================================================================= */

export const COLLECTIONS = {
  settings: 'settings',
  units: 'units',
  residents: 'residents',
  owners: 'owners',
  tenants: 'tenants',
  months: 'months',
  monthlyCharges: 'monthlyCharges',
  payments: 'payments',
  paymentAllocations: 'paymentAllocations',
  expenses: 'expenses',
  fundTransactions: 'fundTransactions',
  receipts: 'receipts',
  receiptItems: 'receiptItems',
  maintenanceProjects: 'maintenanceProjects',
  maintenanceAllocations: 'maintenanceAllocations',
  deferredDebts: 'deferredDebts',
  elevatorMaintenance: 'elevatorMaintenance',
  auditLog: 'auditLog',
  users: 'users',
  roles: 'roles',
  permissions: 'permissions',
  counters: 'counters'
};

/* ------------------------------ حالات الوحدة ------------------------------ */
export const UNIT_STATUS = {
  occupied: 'ساكنة',
  closed: 'مغلقة',
  finishing: 'تحت التشطيب',
  unsold: 'غير مباعة',
  unset: 'غير محددة'
};

export const RESIDENT_TYPE = {
  owner: 'مالك',
  tenant: 'مستأجر',
  closed: 'مغلقة',
  unset: 'غير محدد'
};

export const UNIT_SIDE = {
  right: 'يمين السلم',
  left: 'يسار السلم'
};

/* --------------------------- أنواع فئات الرسوم --------------------------- */
export const FEE_CATEGORY = {
  owner_elevator: 'مالك يستخدم الأسانسير',
  owner_no_elevator: 'مالك لا يستخدم الأسانسير',
  tenant: 'مستأجر',
  closed: 'شقة مغلقة'
};

/* ---------------------------- حالات السداد ------------------------------ */
export const CHARGE_STATUS = {
  unpaid: 'لم يدفع',
  partial: 'دفع جزئي',
  paid: 'تم الدفع',
  exempt: 'إعفاء',
  deferred: 'مؤجل'
};

export const PAYMENT_METHODS = {
  cash: 'نقدي',
  bank: 'تحويل بنكي',
  online: 'Online',
  instapay: 'InstaPay',
  vodafone: 'Vodafone Cash',
  other: 'أخرى'
};

export const EXPENSE_CATEGORIES = {
  electricity: 'كهرباء',
  water: 'مياه',
  elevator: 'أسانسير',
  cleaning: 'نظافة',
  security: 'حراسة',
  plumbing: 'سباكة',
  maintenance: 'صيانة',
  purchases: 'مشتريات',
  repairs: 'إصلاحات',
  other: 'أخرى'
};

export const PROJECT_TYPES = {
  elevator: 'صيانة الأسانسير',
  water: 'إصلاح المياه',
  water_motor: 'تغيير موتور المياه',
  electricity: 'إصلاح الكهرباء',
  paint: 'الدهانات',
  roof: 'إصلاح السطح',
  cameras: 'الكاميرات',
  gate: 'البوابة',
  sewage: 'الصرف الصحي',
  other: 'أخرى'
};

export const DISTRIBUTION_METHODS = {
  equal: 'بالتساوي',
  beneficiaries: 'حسب الوحدات المستفيدة',
  area: 'حسب المساحة',
  share: 'حسب نسبة الملكية',
  manual: 'توزيع يدوي'
};

export const CLOSED_UNIT_POLICY = {
  due: 'مستحق حاليًا',
  deferred: 'دين مؤجل عند إعادة السكن',
  exempt: 'إعفاء بقرار إداري'
};

export const PROJECT_STATUS = {
  draft: 'مسودة',
  distributed: 'تم التوزيع',
  closed: 'مغلق'
};

export const ELEVATOR_WORK_TYPES = {
  periodic: 'صيانة دورية',
  fault: 'إصلاح عطل',
  parts: 'تغيير قطع غيار',
  motor: 'تغيير الموتور',
  emergency: 'مصروف طارئ'
};

export const DEBT_STATUS = {
  due: 'مستحق',
  deferred: 'مؤجل',
  paid: 'مسدد',
  exempt: 'معفى'
};

export const MONTH_STATUS = { open: 'مفتوح', closed: 'مغلق' };

export const PAYMENT_STATUS = { active: 'سارية', cancelled: 'ملغاة' };
export const RECEIPT_STATUS = { active: 'سارية', cancelled: 'ملغاة' };

/* ------------------------------ الصلاحيات ------------------------------- */
export const PERMISSIONS = {
  'dashboard.view': 'عرض لوحة التحكم',
  'units.view': 'عرض الوحدات',
  'units.edit': 'إضافة وتعديل الوحدات',
  'units.archive': 'أرشفة الوحدات',
  'months.view': 'عرض الحسابات الشهرية',
  'months.create': 'إنشاء شهر جديد',
  'months.close': 'إغلاق واعتماد الشهر',
  'months.edit_closed': 'التعديل على شهر مغلق',
  'payments.view': 'عرض التحصيل',
  'payments.create': 'تسجيل دفعة',
  'payments.cancel': 'إلغاء دفعة',
  'expenses.view': 'عرض المصروفات',
  'expenses.create': 'تسجيل مصروف',
  'expenses.cancel': 'إلغاء مصروف',
  'fund.view': 'عرض الصندوق',
  'elevator.view': 'عرض صيانة الأسانسير',
  'elevator.edit': 'إدارة صيانة الأسانسير',
  'projects.view': 'عرض المشروعات',
  'projects.edit': 'إدارة المشروعات وتوزيع التكاليف',
  'debts.view': 'عرض المديونيات',
  'debts.edit': 'تعديل المديونيات والإعفاء والتأجيل',
  'receipts.view': 'عرض الإيصالات',
  'receipts.print': 'طباعة الإيصالات',
  'receipts.cancel': 'إلغاء الإيصالات',
  'reports.view': 'عرض التقارير',
  'settings.view': 'عرض الإعدادات',
  'settings.edit': 'تعديل الإعدادات والرسوم',
  'backup.export': 'تصدير نسخة احتياطية',
  'backup.restore': 'استعادة نسخة احتياطية',
  'audit.view': 'عرض سجل العمليات',
  'users.manage': 'إدارة المستخدمين والصلاحيات'
};

export const DEFAULT_ROLES = [
  {
    id: 'admin',
    name: 'مدير النظام',
    permissions: Object.keys(PERMISSIONS)
  },
  {
    id: 'board',
    name: 'رئيس اتحاد الملاك',
    permissions: [
      'dashboard.view', 'units.view', 'months.view', 'payments.view', 'expenses.view',
      'fund.view', 'elevator.view', 'projects.view', 'debts.view', 'receipts.view',
      'reports.view', 'settings.view', 'audit.view', 'backup.export',
      'months.close', 'debts.edit'
    ]
  },
  {
    id: 'treasurer',
    name: 'أمين الصندوق',
    permissions: [
      'dashboard.view', 'units.view', 'months.view', 'payments.view', 'payments.create',
      'payments.cancel', 'expenses.view', 'expenses.create', 'fund.view', 'debts.view',
      'debts.edit', 'receipts.view', 'receipts.print', 'reports.view', 'settings.view',
      'elevator.view', 'projects.view', 'backup.export'
    ]
  },
  {
    id: 'viewer',
    name: 'عرض فقط',
    permissions: [
      'dashboard.view', 'units.view', 'months.view', 'payments.view', 'expenses.view',
      'fund.view', 'elevator.view', 'projects.view', 'debts.view', 'receipts.view',
      'reports.view'
    ]
  }
];

/* --------------------------- الإعدادات الافتراضية ------------------------ */
export const DEFAULT_SETTINGS = {
  buildingName: 'عقار جديد',
  buildingAddress: '',
  phone: '',
  logo: '',
  floorsCount: 13,
  unitsPerFloor: 2,
  totalUnits: 26,
  currency: 'EGP',
  fiscalYearStart: 1,
  managerName: '',
  treasurerName: '',
  receiptFooter: 'إدارة العقار',
  receiptNote: 'ملاحظة: يرجى السداد قبل نهاية الشهر',
  receiptPrefix: 'R',
  /* الرسوم بالجنيه — تُحفظ داخلياً بالقروش */
  fees: {
    owner_elevator: 170,
    owner_no_elevator: 150,
    tenant: 220,
    closed: 75
  },
  /* حالات لا يحددها النص الأصلي: تُترك قابلة للتعديل من الإعدادات
     والقيمة الافتراضية هنا ليست قاعدة من النص بل اختيار قابل للتغيير. */
  statusFeeRules: {
    finishing: 'closed',
    unsold: 'closed'
  },
  /* قواعد الترحيل — كما في النص، وما سكت عنه النص يبقى قابلاً للتعديل */
  carryRules: {
    carryUnpaidCharges: true,      // ترحيل الديون غير المسددة
    carryDeferredDebts: true,      // إظهار الديون المؤجلة دون تحميلها
    carryFundBalance: true         // ترحيل رصيد الصندوق الفعلي
  },
  rounding: 'largest_remainder',
  feeChangeAppliesTo: 'future_months',
  closedUnitFeePayer: 'owner',
  openingBalance: 0,
  updatedAt: null,
  updatedBy: null
};

/* ----------------------------- قائمة التنقل ----------------------------- */
export const NAV_ITEMS = [
  { id: 'dashboard', label: 'الرئيسية', icon: 'speedometer2', permission: 'dashboard.view' },
  { id: 'units', label: 'إدارة الشقق', icon: 'building', permission: 'units.view' },
  { id: 'months', label: 'الحسابات الشهرية', icon: 'calendar3', permission: 'months.view' },
  { id: 'payments', label: 'التحصيل', icon: 'cash-coin', permission: 'payments.view' },
  { id: 'expenses', label: 'المصروفات', icon: 'receipt-cutoff', permission: 'expenses.view' },
  { id: 'fund', label: 'الصندوق', icon: 'wallet2', permission: 'fund.view' },
  { id: 'elevator', label: 'صيانة الأسانسير', icon: 'arrow-up-square', permission: 'elevator.view' },
  { id: 'projects', label: 'المشروعات الخاصة', icon: 'tools', permission: 'projects.view' },
  { id: 'debts', label: 'المديونيات', icon: 'exclamation-circle', permission: 'debts.view' },
  { id: 'receipts', label: 'مركز طباعة الإيصالات', icon: 'printer', permission: 'receipts.view' },
  { id: 'reports', label: 'التقارير الشهرية', icon: 'bar-chart-line', permission: 'reports.view' },
  { id: 'annual', label: 'التقارير السنوية', icon: 'graph-up', permission: 'reports.view' },
  { id: 'settings', label: 'الإعدادات', icon: 'gear', permission: 'settings.view' },
  { id: 'backup', label: 'النسخ الاحتياطي', icon: 'cloud-arrow-down', permission: 'backup.export' },
  { id: 'audit', label: 'سجل العمليات', icon: 'journal-text', permission: 'audit.view' }
];

export const MONTH_NAMES_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export const APP_VERSION = '1.0.0';

/* =========================================================================
 *  نقطة الإقلاع: Firebase + المصادقة + التنقل + الشاشات
 * ========================================================================= */
import { initFirebase, getPersistenceMode } from './database/firebase.js';
import { getAuthInstance, onAuthStateChanged, getAuthApi } from './database/firebase.js';
import { getStore } from './database/store.js';
import {
  bindAuth, loadProfile, signIn, signUp, signOut, sendPasswordReset,
  createFirstAdmin, tryBootstrapAdmin, getCurrentUser, can, ensureRoles
} from './services/auth.service.js';
import { getSettings, saveSettings, clearSettingsCache } from './services/settings.service.js';
import { APP_VERSION, NAV_ITEMS, MONTH_NAMES_AR } from './config/config.js';
import { state, setMonth } from './core/state.js';
import { register, startRouter, navigate, render } from './core/router.js';
import { retryOnPermission, warmAuthToken, isPermissionError } from './core/retry.js';
import { toast, errorToast, modal, readForm } from './core/ui.js';
import { qs, qsa, esc, setHTML, setBusy } from './utils/dom.js';
import { currentMonthKey, monthKey, monthLabel, fmtDateTime } from './utils/date.js';

import dashboardModule from './modules/dashboard.js';
import unitsModule from './modules/units.js';
import monthsModule from './modules/months.js';
import paymentsModule from './modules/payments.js';
import expensesModule from './modules/expenses.js';
import fundModule from './modules/fund.js';
import elevatorModule from './modules/elevator.js';
import projectsModule from './modules/projects.js';
import debtsModule from './modules/debts.js';
import receiptsModule from './modules/receipts.js';
import reportsModule from './modules/reports.js';
import annualModule from './modules/annual.js';
import settingsModule from './modules/settings.js';
import backupModule from './modules/backup.js';
import auditModule from './modules/audit.js';
import onboardingModule from './modules/onboarding.js';

const MODULES = {
  onboarding: onboardingModule,
  dashboard: dashboardModule, units: unitsModule, months: monthsModule, payments: paymentsModule,
  expenses: expensesModule, fund: fundModule, elevator: elevatorModule, projects: projectsModule,
  debts: debtsModule, receipts: receiptsModule, reports: reportsModule, annual: annualModule,
  settings: settingsModule, backup: backupModule, audit: auditModule
};

/* ------------------------------- الإقلاع -------------------------------- */

async function boot() {
  try {
    const { auth } = await initFirebase();
    bindAuth(auth, getAuthApi());
    ensureServiceWorker();
    bindOnlineBadge();
    onAuthStateChanged(auth, handleAuthChange);
  } catch (e) {
    showBootError(e);
  }
}

function showBootError(e) {
  const status = qs('#bootStatus');
  status.className = 'boot-status error';
  status.textContent = `تعذّر الاتصال بقاعدة البيانات: ${e.message || e}`;
}

async function handleAuthChange(user) {
  if (!user) {
    showAuthGate('login');
    return;
  }
  let profile = null;
  try {
    // انتظار جاهزية رمز المصادقة ثم قراءة الصلاحيات مع إعادة محاولة محدودة
    await warmAuthToken(user);
    profile = await retryOnPermission(() => loadProfile(user.uid, user.email));
  } catch (e) {
    showAuthGate('profile-error', { message: e.message, uid: user.uid, email: user.email });
    return;
  }

  // إصلاح ذاتي: حساب Auth بلا مستند صلاحيات + بريد مطابق لبريد المدير الأول
  if (!profile || !profile.hasProfile) {
    const healed = await tryBootstrapAdmin(user);
    if (healed.profile && healed.profile.hasProfile) {
      profile = healed.profile;
    } else {
      showAuthGate('no-role', { email: user.email, uid: user.uid, reason: healed.reason });
      return;
    }
  }
  if (!profile.active) {
    showAuthGate('no-role', { email: user.email, uid: user.uid, reason: 'INACTIVE' });
    return;
  }
  state.user = profile;
  await enterApp();
}

/* --------------------------- بوابة الدخول ------------------------------- */

function showAuthGate(mode, ctx = {}) {
  qs('#bootScreen').hidden = true;
  qs('#appShell').hidden = true;
  const gate = qs('#authGate');
  gate.hidden = false;
  const card = qs('#authCard');

  if (mode === 'login') {
    card.innerHTML = `
      <h2>تسجيل الدخول</h2>
      <p class="sub">نظام إدارة العقار — الحسابات والتحصيل والصيانة</p>
      <form id="loginForm">
        <div class="mb-2"><label class="form-label">البريد الإلكتروني</label>
          <input type="email" class="form-control" name="email" required autocomplete="username" /></div>
        <div class="mb-2"><label class="form-label">كلمة المرور</label>
          <input type="password" class="form-control" name="password" required autocomplete="current-password" /></div>
        <button class="btn btn-primary w-100 mt-2" type="submit">دخول</button>
      </form>
      <div class="d-flex justify-content-between mt-3">
        <button class="btn btn-link btn-sm p-0" id="btnForgot">نسيت كلمة المرور</button>
        <button class="btn btn-link btn-sm p-0" id="btnShowSetup">إعداد أول مرة</button>
      </div>
      <div class="mt-3 hint-box" id="loginHint"></div>`;
    qs('#loginForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const data = readForm(ev.target);
      const btn = ev.currentTarget.querySelector('button[type=submit]');
      setBusy(btn, true, 'جارٍ الدخول…');
      try {
        await signIn(data.email, data.password);
      } catch (e) {
        setHTML('#loginHint', `<span class="text-danger">${esc(friendlyAuthError(e))}</span>`);
      } finally { setBusy(btn, false, '', 'دخول'); }
    });
    qs('#btnForgot').addEventListener('click', async () => {
      const email = qs('input[name=email]').value.trim();
      if (!email) { toast('أدخل البريد أولاً', 'error'); return; }
      try { await sendPasswordReset(email); toast('تم إرسال رابط إعادة التعيين'); }
      catch (e) { errorToast(e); }
    });
    qs('#btnShowSetup').addEventListener('click', () => showAuthGate('setup'));
    return;
  }

  if (mode === 'setup') {
    card.innerHTML = `
      <h2>إعداد أول مرة</h2>
      <p class="sub">أنشئ حساب المدير الأول. لن يعمل النظام قبل وجود مستخدم بدور «مدير النظام».</p>
      <div class="warn-box mb-3">
        قبل هذه الخطوة: في Firebase Console أضف مستند <code>config/bootstrap</code> بالحقل
        <code>adminEmail</code> = بريدك، وأنشئ المستخدم من Authentication.
        راجع README (قسم الإعداد من الصفر).
      </div>
      <form id="setupForm">
        <div class="mb-2"><label class="form-label">الاسم</label>
          <input class="form-control" name="name" required /></div>
        <div class="mb-2"><label class="form-label">البريد الإلكتروني</label>
          <input type="email" class="form-control" name="email" required /></div>
        <div class="mb-2"><label class="form-label">كلمة المرور</label>
          <input type="password" class="form-control" name="password" required minlength="6" /></div>
        <div class="d-flex gap-2 mt-2">
          <button class="btn btn-primary flex-fill" type="submit">إنشاء الحساب وملف المدير</button>
          <button class="btn btn-light" type="button" id="btnBackLogin">رجوع</button>
        </div>
      </form>
      <div class="mt-3 hint-box" id="setupHint"></div>`;
    qs('#btnBackLogin').addEventListener('click', () => showAuthGate('login'));
    qs('#setupForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const data = readForm(ev.target);
      const btn = ev.currentTarget.querySelector('button[type=submit]');
      setBusy(btn, true, 'جارٍ الإنشاء…');
      try {
        const user = await signUp(data.email, data.password, data.name);
        await createFirstAdmin(user.uid, data.email, data.name);
        await ensureRoles();
        toast('تم إنشاء حساب المدير');
      } catch (e) {
        setHTML('#setupHint', `<span class="text-danger">${esc(friendlyAuthError(e))}</span>
          <div class="mt-1">إن كان الحساب موجوداً بالفعل، سجّل الدخول ثم اضغط «تعيين دور المدير».</div>`);
      } finally { setBusy(btn, false); }
    });
    return;
  }

  if (mode === 'no-role') {
    const hints = {
      NO_BOOTSTRAP: 'لا يوجد مستند <code>config/bootstrap</code> بالحقل <code>adminEmail</code> في Firestore. أنشئه ببريدك ثم أعد المحاولة.',
      EMAIL_MISMATCH: 'بريد هذا الحساب لا يطابق <code>config/bootstrap.adminEmail</code>. صحّح البريد في المستند أو استخدم الحساب المطابق.',
      RULES_BLOCK_READ: 'قواعد Firestore تمنع قراءة <code>config/bootstrap</code>. انشر ملف <code>firestore.rules</code> من المشروع.',
      RULES_BLOCK_WRITE: 'قواعد Firestore رفضت إنشاء مستند الصلاحيات. تأكد من نشر <code>firestore.rules</code> ومن تطابق البريد.',
      INACTIVE: 'هذا الحساب معطّل. فعّله من مجموعة <code>users</code>.',
      FAILED: 'تعذّر إنشاء مستند الصلاحيات. راجع قواعد Firestore.'
    };
    card.innerHTML = `
      <h2>الحساب بدون دور</h2>
      <p class="sub">${esc(ctx.email || '')}</p>
      <p>تم تسجيل الدخول، لكن لا يوجد مستند صلاحيات لهذا الحساب في مجموعة <code>users</code>.</p>
      ${ctx.reason ? `<div class="warn-box mb-3">${hints[ctx.reason] || esc(ctx.reason)}</div>` : ''}
      <div class="hint-box mb-3">UID: <code>${esc(ctx.uid || '')}</code></div>
      <button class="btn btn-primary w-100" id="btnBecomeAdmin">تعيين دور «مدير النظام» لهذا الحساب</button>
      <p class="help-text mt-2">يعمل فقط إذا كان بريدك مطابقاً لـ <code>config/bootstrap.adminEmail</code> وكانت القواعد منشورة.</p>
      <button class="btn btn-link btn-sm w-100 mt-2" id="btnLogout2">خروج</button>`;
    qs('#btnLogout2').addEventListener('click', () => signOut());
    qs('#btnBecomeAdmin').addEventListener('click', async () => {
      try {
        await createFirstAdmin(ctx.uid, ctx.email, ctx.email);
        await ensureRoles();
        toast('تم تعيين الدور');
      } catch (e) { errorToast(e); }
    });
    return;
  }

  if (mode === 'read-error') {
    card.innerHTML = `<h2>تعذّرت قراءة البيانات</h2>
      <p class="sub">لم نتمكن من الوصول إلى قاعدة البيانات، ولم نعتبرها فارغة.</p>
      <div class="warn-box mb-3">${esc(ctx.message || '')}</div>
      <ul class="small text-muted mb-3">
        <li>تأكد من الاتصال بالإنترنت.</li>
        <li>تأكد من نشر قواعد <code>firestore.rules</code> في المشروع.</li>
      </ul>
      <button class="btn btn-primary w-100" id="btnRetryRead">إعادة المحاولة</button>
      <button class="btn btn-link btn-sm w-100 mt-2" id="btnLogoutRead">خروج</button>`;
    qs('#btnRetryRead').addEventListener('click', () => location.reload());
    qs('#btnLogoutRead').addEventListener('click', () => signOut());
    return;
  }

  if (mode === 'profile-error') {
    card.innerHTML = `<h2>تعذّر تحميل الصلاحيات</h2>
      <p class="sub">${esc(ctx.message || '')}</p>
      <div class="warn-box mb-3">أشهر سببين: قواعد Firestore غير منشورة بعد، أو حسابك بلا مستند في <code>users</code>.
        <br>UID: <code>${esc(ctx.uid || '')}</code></div>
      <button class="btn btn-primary w-100" id="btnRetry">إعادة المحاولة</button>
      <button class="btn btn-link btn-sm w-100 mt-2" id="btnLogout3">خروج</button>`;
    qs('#btnLogout3').addEventListener('click', () => signOut());
    qs('#btnRetry').addEventListener('click', () => location.reload());
  }
}

function friendlyAuthError(e) {
  const code = (e && e.code) || '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) return 'البريد أو كلمة المرور غير صحيحة';
  if (code.includes('email-already-in-use')) return 'البريد مستخدم بالفعل — سجّل الدخول بدلاً من الإنشاء';
  if (code.includes('weak-password')) return 'كلمة المرور قصيرة (6 أحرف على الأقل)';
  if (code.includes('permission-denied')) return 'قواعد Firestore رفضت العملية — راجع خطوة config/bootstrap';
  if (code.includes('network')) return 'لا يوجد اتصال بالإنترنت';
  return (e && e.message) || 'خطأ غير معروف';
}

/* ---------------------------- الدخول للتطبيق ---------------------------- */

async function enterApp() {
  qs('#authGate').hidden = true;
  qs('#authCard').innerHTML = '';   // إزالة نماذج الدخول حتى لا تتكرر المعرّفات في الصفحة
  qs('#bootScreen').hidden = true;
  qs('#appShell').hidden = false;

  state.settings = await getSettings({ force: true });
  applyBranding();
  buildNav();
  buildMonthPicker();
  bindTopbar();

  // حالة الإقلاع: لا يُعامَل خطأ القراءة كقاعدة فارغة
  const { readBootState } = await import('./core/boot.js');
  const boot = await readBootState(getStore());
  if (boot.state === 'error') {
    showAuthGate('read-error', { message: boot.error });
    return;
  }
  if (boot.state === 'offline-cache') {
    toast('تعذّر الوصول إلى الخادم — تُعرض البيانات المحفوظة محلياً', 'info', 6000);
  }
  const isEmpty = boot.state === 'empty';

  Object.entries(MODULES).forEach(([id, mod]) => register(id, mod));
  state.ready = true;

  // الشاشة الأولى: الإعداد إن كانت القاعدة فارغة، وإلا لوحة التحكم.
  // الموجّه يعمل في الحالتين حتى يستطيع الإعداد الانتقال إلى شاشة الشقق بعد الحفظ.
  if (isEmpty && !location.hash.startsWith('#/onboarding')) {
    history.replaceState(null, '', '#/onboarding');
  }
  startRouter();
}

function applyBranding() {
  qs('#brandName').textContent = state.settings.buildingName || 'العقار';
  qs('#brandAddress').textContent = state.settings.buildingAddress || '';
  qs('#appVersion').textContent = `الإصدار ${APP_VERSION}`;
  qs('#userChip').innerHTML = `${esc(state.user.name)} · <span class="text-muted">${esc(state.user.roleName)}</span>`;
  document.title = `${state.settings.buildingName || 'نظام إدارة العقار'} — إدارة العقار`;
}

function buildNav() {
  const nav = qs('#sidebarNav');
  nav.innerHTML = NAV_ITEMS.filter((item) => can(item.permission)).map((item) => `
    <a class="nav-link-custom" href="#/${item.id}" data-route="${item.id}">
      <i class="bi bi-${item.icon}"></i><span>${esc(item.label)}</span>
    </a>`).join('');
  nav.addEventListener('click', () => qs('#sidebar').classList.remove('open'));
}

function buildMonthPicker() {
  const mSel = qs('#globalMonth');
  const ySel = qs('#globalYear');
  const now = new Date();
  const years = [];
  for (let y = now.getFullYear() - 3; y <= now.getFullYear() + 2; y += 1) years.push(y);
  mSel.innerHTML = MONTH_NAMES_AR.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  ySel.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join('');
  const key = state.monthKey;
  mSel.value = String(Number(key.split('-')[1]));
  ySel.value = key.split('-')[0];
  const onChange = () => {
    setMonth(monthKey(Number(ySel.value), Number(mSel.value)));
    const title = qs('#pageTitle').textContent;
    toast(`تم التطبيق على ${monthLabel(state.monthKey)}`, 'info', 1600);
    if (state.ready) render();
  };
  mSel.addEventListener('change', onChange);
  ySel.addEventListener('change', onChange);
}

function bindTopbar() {
  qs('#btnTheme').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    localStorage.setItem('bmas.theme', document.body.classList.contains('dark') ? 'dark' : 'light');
  });
  if (localStorage.getItem('bmas.theme') === 'dark') document.body.classList.add('dark');
  qs('#btnLogout').addEventListener('click', async () => {
    if (confirm('تسجيل الخروج؟')) { await signOut(); location.reload(); }
  });
  qs('#btnMenu').addEventListener('click', () => qs('#sidebar').classList.toggle('open'));
  window.addEventListener('hashchange', () => {
    const id = (location.hash || '').replace('#/', '');
    const item = NAV_ITEMS.find((n) => n.id === id);
    if (item) qs('#pageTitle').textContent = item.label;
  });
}

function bindOnlineBadge() {
  const badge = qs('#syncBadge');
  const update = () => {
    const online = navigator.onLine;
    state.online = online;
    badge.className = `sync-badge ${online ? '' : 'offline'}`;
    badge.innerHTML = online
      ? '<i class="bi bi-cloud-check"></i> متصل'
      : '<i class="bi bi-cloud-slash"></i> بدون إنترنت — الحفظ محلي وسيزامن';
  };
  window.addEventListener('online', () => { update(); toast('عاد الاتصال — جارٍ المزامنة', 'info'); });
  window.addEventListener('offline', update);
  update();
}

function ensureServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      // updateViaCache: none يضمن جلب ملف الـ SW نفسه من الشبكة دائماً
      const reg = await navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' });
      await reg.update().catch(() => {});
      // عند توفّر إصدار جديد: تفعيله فوراً وإعادة تحميل الصفحة مرة واحدة
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            sw.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });
    } catch (e) { console.warn('SW:', e.message); }
  });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  });
}

/* إتاحة أدوات مشتركة للوحدات */
export { navigate, modal, toast };

boot();

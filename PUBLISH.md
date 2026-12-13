# نشر الموقع على GitHub Pages

المشروع كامل في جذر المستودع (index.html في الأعلى) وكل المسارات نسبية، لذلك يعمل من مسار فرعي مثل
`https://<user>.github.io/maryam-tower/` بدون أي تعديل.

## 1) إنشاء المستودع ورفع الملفات

```bash
git init
git add .
git commit -m "نظام إدارة العقار — الإصدار الأول"
git branch -M main
git remote add origin https://github.com/sami-adel-dev/maryam-tower.git
git push -u origin main
```

## 2) تشغيل Pages

1. افتح المستودع → **Settings** → **Pages**.
2. تحت **Build and deployment** اختر **Source: Deploy from a branch**.
3. **Branch: main** و **Folder: / (root)** ثم **Save**.
4. انتظر دقيقة، وسيظهر الرابط: `https://sami-adel-dev.github.io/maryam-tower/`.

## 3) بعد النشر — خطوات Firebase (مرة واحدة)

1. Firebase Console → Authentication → Sign-in method → **Email/Password** (مفعّل بالفعل).
2. Authentication → Users → **Add user**: بريدك وكلمة مرور.
3. Firestore → أنشئ مستند `config/bootstrap` بالحقل `adminEmail` = نفس البريد.
4. افتح الموقع → **إعداد أول مرة** → أنشئ الحساب بنفس البريد → سيُعيَّن «مدير النظام».
5. Firestore → Rules → الصق محتوى `firestore.rules` → **Publish**.
6. Authentication → Settings → Authorized domains → أضف `sami-adel-dev.github.io`.

## 4) تحديث الموقع لاحقاً

```bash
git add .
git commit -m "تحديث"
git push
```
ثم من التطبيق: سجّل خروجاً ودخولاً أو أعد تحميل الصفحة لتحديث الـ Service Worker.

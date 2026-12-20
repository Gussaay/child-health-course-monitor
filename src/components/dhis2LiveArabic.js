// src/components/dhis2LiveArabic.js
//
// Arabic text for the DHIS2 Live page. Kept out of locales/ar.json so it loads
// with the page instead of with the app's first download (the first-load
// budget in .github/workflows/preview.yml). English is the t() defaults.
// Same pattern as components/guidelines/arabic.js.

import i18n from '../i18n';

const AR = { dhis2_live: {
    "subtitle": "بيانات منصة eSurv للسودان، تُقرأ مباشرة من DHIS2 في كل مرة تحمّلها. لا يُنسخ شيء إلى التطبيق.",
    "not_set_up": "لم يُضبط الاتصال بـ DHIS2 بعد. يستطيع المستخدم الخارق إضافة رمز الدخول في هذه الصفحة.",
    "no_access": "حسابك لا يملك صلاحية الاطلاع على بيانات DHIS2.",
    "failed": "تعذّرت قراءة DHIS2.",
    "unavailable": "DHIS2 غير متاح",
    "status": "متصل بـ {{name}} (DHIS2 {{version}}).",
    "program": "البرنامج",
    "pick_program": "اختر برنامجاً",
    "stage": "المرحلة",
    "all_stages": "كل المراحل",
    "state": "الولاية",
    "all_sudan": "كل {{name}}",
    "from": "من",
    "to": "إلى",
    "load": "تحميل البيانات المباشرة",
    "summary": "{{shown}} من {{total}} سجلاً، قُرئت من DHIS2 الساعة {{time}}.",
    "download": "تنزيل CSV",
    "empty": "لا توجد سجلات لهذا البرنامج والمكان والفترة.",
    "count_by": "العدّ حسب",
    "blank": "(فارغ)",
    "more": "تحميل المزيد",
    "col_date": "التاريخ",
    "col_org_unit": "المرفق",
    "col_stage": "المرحلة",
    "col_status": "الحالة",
    "hidden": "مخفي لحماية خصوصية المرضى: {{fields}}.",
    "kpi_partial": "تعتمد هذه المؤشرات على {{shown}} سجلاً محمّلاً حتى الآن من أصل {{total}}. اضغط «تحميل الكل» للصورة الكاملة.",
    "kpi_share": "{{share}}% من الجراثيم المعزولة",
    "trend_week": "الحالات والوفيات حسب الأسبوع",
    "trend_month": "الحالات والوفيات حسب الشهر",
    "trend_legend": "الأزرق: الحالات. الأحمر: الوفيات.",
    "by_facility": "المرافق",
    "cfr_short": "معدل الوفيات",
    "more_facilities": "{{count}} مرفقاً آخر في الجدول أدناه.",
    "organisms": "الجراثيم المعزولة",
    "outcomes": "المآلات",
    "causes": "أسباب الوفاة",
    "completeness": "اكتمال البيانات حسب الحقل",
    "completeness_hint": "الأقل اكتمالاً أولاً. ما دون 80% يظهر بالأحمر.",
    "kpi_fields": "الحقول المستخدمة: {{fields}}. المؤشر الذي لا يوجد حقله في هذا البرنامج لا يظهر.",
    "kpi_no_fields": "لم يُتعرّف على أي حقل",
    "load_all": "تحميل الكل (حتى {{max}})",
    "kpi": {
        "cases": "الحالات",
        "facilities": "المرافق المبلّغة",
        "deaths": "الوفيات",
        "cfr": "معدل إماتة الحالات",
        "culture_done": "إجراء مزرعة الدم",
        "culture_positive": "المزارع الموجبة",
        "top_organism": "الجرثومة الأكثر شيوعاً",
        "lbw": "نقص الوزن عند الولادة",
        "vlbw": "نقص الوزن الشديد",
        "median_weight": "وسيط وزن الولادة",
        "preterm": "الخدّج",
        "early_onset": "البداية المبكرة",
        "male": "الذكور",
        "completeness": "اكتمال البيانات"
    },
    "kpi_hint": {
        "cases": "السجلات في هذا الاختيار",
        "facilities": "بسجل واحد على الأقل",
        "deaths": "المآل مسجّل وفاة",
        "cfr": "الوفيات من السجلات ذات المآل",
        "culture_done": "من كل السجلات",
        "culture_positive": "من المزارع ذات النتيجة",
        "lbw": "أقل من 2,500 جم",
        "vlbw": "أقل من 1,500 جم",
        "median_weight": "بالجرام",
        "preterm": "أقل من 37 أسبوعاً",
        "early_onset": "البداية خلال أول 72 ساعة",
        "male": "من السجلات المحدد فيها الجنس",
        "completeness": "المتوسط عبر الحقول"
    },
    "ask_super_user": "لم يُضبط الاتصال بـ DHIS2 بعد. يستطيع المستخدم الخارق إضافة رمز الدخول في هذه الصفحة.",
    "save_failed": "تعذّر حفظ رمز الدخول.",
    "saved_by": "متصل باستخدام {{kind}} حفظه {{who}} بتاريخ {{when}}.",
    "kind_token": "رمز دخول",
    "kind_password": "اسم مستخدم وكلمة مرور",
    "someone": "مستخدم خارق",
    "saved_cloud": "متصل باستخدام بيانات دخول محفوظة في Google Secret Manager.",
    "connection": "الاتصال بـ DHIS2",
    "not_connected": "غير متصل بعد. الصق رمز دخول DHIS2 للبدء.",
    "replace": "استبدال رمز الدخول",
    "mode_token": "رمز دخول شخصي (token)",
    "mode_password": "اسم المستخدم وكلمة المرور",
    "username": "اسم مستخدم DHIS2",
    "password": "كلمة مرور DHIS2",
    "save_hint": "استخدم حساب DHIS2 للقراءة فقط. يتحقق التطبيق منه مع eSurv قبل الحفظ، ويحفظه على الخادم، ولا يعرضه مرة أخرى.",
    "check_save": "تحقّق واحفظ",
    "cancel": "إلغاء"
} };

const add = () => i18n.addResourceBundle('ar', 'translation', AR, true, true);
const ensure = () => {
    if (String(i18n.language || '').startsWith('ar')) i18n.loadLanguages('ar').then(add, () => {});
};
ensure();
i18n.on('languageChanged', ensure);

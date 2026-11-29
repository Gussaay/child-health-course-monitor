// Arabic for the interactive protocol, added only when the screen is Arabic
// and only once this module is opened, so the app's first download (which
// holds the whole Arabic file) does not grow.
import i18n from '../../i18n';

const AR = {
    guidelines: {
        live: {
            this_child: 'هذا الطفل',
            this_child_hint: 'تُحسب الجرعات والتصنيفات في الجدول من هذه القياسات.',
            sex: 'الجنس', boy: 'ذكر', girl: 'أنثى',
            age_months: 'العمر (بالأشهر)', age_days: 'العمر (بالأيام)',
            weight: 'الوزن (كجم)', length: 'الطول (سم)', temp: 'الحرارة (°م)', muac: 'محيط منتصف الذراع (سم)',
            z: 'الانحراف المعياري للوزن/الطول',
            clear: 'طفل جديد',
            fill_form: 'املأ استمارة التسجيل لهذا الجدول',
            tap_hint: 'اضغط على العلامات الموجودة لدى الطفل: تُحاط بدائرة ويظهر التصنيف.',
            classified: 'هذا الطفل',
            growth: 'منحنى النمو لهذا الطفل',
            growth_hint: 'أدخل وزن الطفل وطوله وعمره لترى الانحراف المعياري وموقع الطفل على منحنى النمو.',
            enter_measures: 'أدخل الوزن والطول',
            enter_weight: 'أدخل الوزن أو العمر',
            measure_title: 'قياسات الطفل',
            dose_title: 'الوزن أو العمر لحساب الجرعة',
            danger_title: 'أي علامة من علامات الخطر العامة؟',
            done: 'تم',
            sign_present: 'العلامة موجودة: أُحيطت بدائرة في الجدول.',
            sign_absent: 'العلامة غير موجودة.',
            form_child: 'استمارة التسجيل: الطفل المريض من شهرين حتى 5 سنوات',
            form_infant: 'استمارة التسجيل: الرضيع الصغير حتى شهرين',
            pick_facility: 'اختر مؤسستك الصحية مرة واحدة، وسيتم حفظها على هذا الجهاز.',
            new_visit: 'زيارة جديدة', follow_up: 'زيارة متابعة',
            ask_measures: 'الوزن والطول (لحساب الانحراف المعياري)',
            ask_weight: 'الوزن، أو العمر إذا لم يتوفر ميزان (لحساب الجرعات)',
            open_form: 'افتح الاستمارة',
            need_measures: 'أدخل الوزن والطول والعمر أولاً.',
            need_weight: 'أدخل الوزن (أو العمر إذا لم يتوفر ميزان) أولاً.',
            need_age: 'أدخل العمر: التنفس السريع 50 مرة أو أكثر لمن هم دون 12 شهراً، و40 مرة أو أكثر من 12 شهراً.',
            value: { breathRate: 'عدد مرات التنفس في الدقيقة', diarrheaDays: 'منذ كم يوماً؟', earDischargeDays: 'الإفرازات منذ كم يوماً؟', breastfeedTimes: 'عدد الرضعات في 24 ساعة' },
            unit: { breathRate: 'نفس / دقيقة', diarrheaDays: 'أيام', earDischargeDays: 'أيام', breastfeedTimes: 'مرات' },
        },
        pdf: { download: 'تنزيل PDF', open: 'فتح PDF' },
    },
    clinical_ui: { protocol: { topics: { __counsel: 'نصح الأم', __followup: 'رعاية المتابعة' } } },
};

const add = () => i18n.addResourceBundle('ar', 'translation', AR, true, true);
const ensure = () => {
    if (String(i18n.language || '').startsWith('ar')) i18n.loadLanguages('ar').then(add, () => {});
};
ensure();
i18n.on('languageChanged', ensure);

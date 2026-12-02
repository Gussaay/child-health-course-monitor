// Arabic for the interactive protocol, added only when the screen is Arabic
// and only once this module is opened, so the app's first download (which
// holds the whole Arabic file) does not grow.
import i18n from '../../i18n';

const AR = {
    guidelines: {
        live: {
            fill_form: 'املأ استمارة التسجيل لهذا الجدول',
            form_hint: 'املأ استمارة التسجيل لهذا الجدول: تُحاط العلامات التي تحدد التصنيف بدائرة حمراء ويظهر تصنيف الطفل.',
            classified: 'هذا الطفل',
            growth: 'منحنى النمو لهذا الطفل',
            form_child: 'استمارة التسجيل: الطفل المريض من شهرين حتى 5 سنوات',
            form_infant: 'استمارة التسجيل: الرضيع الصغير حتى شهرين',
            pick_facility: 'اختر مؤسستك الصحية مرة واحدة لحفظ السجل، وسيتم تذكرها على هذا الجهاز.',
            summary: 'التصنيف والعلاج لهذا الطفل',
            summary_empty: 'أجب عن أسئلة الاستمارة ليظهر التصنيف هنا.',
            counsel: 'نصح الأم لهذا الطفل',
            followup: 'جدول المتابعة',
            followup_hint: 'زيارة متابعة: استخدم مربع المتابعة الخاص بتصنيف الطفل السابق.',
            facility_for_save: 'المؤسسة الصحية (لحفظ السجل)',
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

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
            summary: 'التصنيف والعلاج لهذا الطفل',
            summary_empty: 'أجب عن أسئلة الاستمارة ليظهر التصنيف هنا.',
            counsel: 'نصح الأم لهذا الطفل',
            followup: 'جدول المتابعة',
            followup_hint: 'زيارة متابعة: استخدم مربع المتابعة الخاص بتصنيف الطفل السابق.',
            clear_form: 'امسح الاستمارة',
        },
        pdf: { download: 'تنزيل PDF', open: 'فتح PDF' },
        // The national neonatal guidelines (English book; only the screen's labels are Arabic).
        neonatal: {
            tab_text: 'نص الدليل',
            tab_charts: 'الجداول والمخططات',
            tab_forms: 'الاستمارات',
            search: 'ابحث في الدليل كله: حالة، دواء، معدات، كوادر...',
            no_results: 'لم يُعثر على شيء في الأقسام المضافة حتى الآن. جرّب كلمة أخرى.',
            soon: 'قريباً',
            print: 'اطبع هذا القسم',
            pages: 'الصفحات المطبوعة',
            none: 'لم يُضف أي قسم بعد.',
            no_charts: 'لا توجد جداول في الأقسام المضافة حتى الآن.',
            no_forms: 'الأقسام المضافة حتى الآن لا تحتوي على استمارات.',
            forms_later: 'تظهر كل استمارة من الدليل هنا، جاهزة للتعبئة والطباعة، عند إضافة قسمها.',
            ticked: 'تم تحديد {{done}} من {{total}}',
            print_form: 'طباعة',
            clear_form: 'امسح الاستمارة',
            form_note: 'أداة عمل: ما تحدده يبقى على هذا الجهاز فقط. اطبعه للاحتفاظ به.',
            open_in_book: 'افتح في الدليل',
            events: 'عدد الأحداث المسجلة: {{count}}',
            event: 'الحدث',
            add_row: 'أضف صفاً',
            one_form: 'استمارة واحدة',
            one_chart: 'جدول أو مخطط واحد',
            n_forms: '{{count}} استمارات',
            n_charts: '{{count}} جداول ومخططات',
            no_forms_chapter: 'لا توجد استمارات في هذا الفصل',
            no_charts_chapter: 'لا توجد جداول في هذا الفصل',
            go_to_page: 'اذهب إلى صفحة',
            go: 'اذهب',
            expand_all: 'افتح الكل',
            collapse_all: 'أغلق الكل',
            n_in_app: '{{built}} من {{total}} في التطبيق',
            soon_part: 'ليس في التطبيق بعد',
            show_parts: 'اعرض محتويات هذا القسم',
            no_page: 'لا توجد صفحة {{page}} في الكتاب.',
            page_soon: 'الصفحة {{page}} في {{section}}، وهو ليس في التطبيق بعد.',
            charts_note: 'كل الجداول والمخططات في الدليل كما طُبعت. كلٌّ منها موجود أيضاً في مكانه داخل الدليل.',
            forms_note: 'كل استمارات الدليل للتعبئة والطباعة. كلٌّ منها موجود أيضاً في مكانه داخل الدليل.',
        },
    },
    clinical_ui: { protocol: { topics: { __counsel: 'نصح الأم', __followup: 'رعاية المتابعة' } } },
};

const add = () => i18n.addResourceBundle('ar', 'translation', AR, true, true);
const ensure = () => {
    if (String(i18n.language || '').startsWith('ar')) i18n.loadLanguages('ar').then(add, () => {});
};
ensure();
i18n.on('languageChanged', ensure);

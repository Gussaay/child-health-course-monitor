"""Forms the guideline prints, made fillable. Typed from the page image;
Arabic read from the image (the PDF holds it only as a picture).

kind 'checklist': items in the printed order (two columns, row by row),
each with its photo (public/neonatal-guideline/), English and Arabic."""

FORMS = {
    'kmc-positioning-checklist': {
        'id': 'kmc-positioning-checklist', 'section': '1.4', 'page': 46, 'kind': 'checklist',
        'title': 'KMC positioning checklist', 'tag': 'JOB AID F',
        'brand': 'رعاية الكنغر للأطفال حديثي الولادة',
        'brandImage': 'neonatal-guideline/kmc-brand.webp',
        'columns': 2,
        'items': [
            {'id': 'chest', 'photo': 'chest-to-chest', 'en': 'Chest-to-chest with mother (naked and nappy)', 'ar': 'ملامسة صدر الرضيع لصدر الأم (الرضيع عارٍ ما عدا الحفاض)'},
            {'id': 'mouth', 'photo': 'mouth-nose-uncovered', 'en': 'Mouth and nose not covered', 'ar': 'الفم والأنف غير مغطّيين'},
            {'id': 'legs', 'photo': 'legs-hips-flexed', 'en': 'Legs and hips flexed (foetal position)', 'ar': 'الساقان والوركان مثنيان (وضعية الجنين)'},
            {'id': 'head', 'photo': 'head-turned', 'en': 'Head turned to left or right side', 'ar': 'الرأس مائل إلى الجانب الأيسر أو الأيمن'},
            {'id': 'face', 'photo': 'face-seen', 'en': 'Face should be seen by mother', 'ar': 'يجب أن ترى الأم وجه طفلها'},
            {'id': 'neck', 'photo': 'neck-straight', 'en': 'Neck straight, not bent forward in flexion', 'ar': 'الرقبة مستقيمة، غير منحنية إلى الأمام'},
            {'id': 'sniffing', 'photo': 'head-sniffing', 'en': 'Head in ‘sniffing’ position', 'ar': 'الرأس في وضعية "الشم" (إمالة الرأس قليلاً إلى الخلف لفتح مجرى الهواء)'},
            {'id': 'hands', 'photo': 'hands-flexed', 'en': 'Hands flexed upwards next to face', 'ar': 'اليدان مثنيتان إلى الأعلى بجانب الوجه'},
            {'id': 'hanging', 'photo': 'legs-not-hanging', 'wrong': True, 'en': 'Legs not hanging out below the binder/wrap', 'ar': 'يجب أن لا تتدلى ساقا الطفل أسفل الرباط/اللفافة'},
            {'id': 'back', 'photo': 'back-covered', 'en': 'Back of baby covered with another blanket', 'ar': 'يُغطّى ظهر الطفل ببطانية أخرى'},
            {'id': 'binder-ear', 'photo': 'binder-top-ear', 'en': 'Top of the binder is at the baby’s ear', 'ar': 'يجب أن يكون أعلى الرباط عند مستوى أذن الطفل'},
            {'id': 'cap', 'photo': 'cap-on', 'en': 'Baby has cap / hat on, especially in wintertime', 'ar': 'الطفل يرتدي قبعة، خاصة في فصل الشتاء'},
            {'id': 'binder-loose', 'photo': 'binder-loose-abdomen', 'en': 'Binder loose across abdomen – baby must have freedom to breathe', 'ar': 'يكون الرباط مرتخياً عند البطن – يجب أن يتمكّن الطفل من التنفّس بحرية'},
            {'id': 'socks', 'photo': 'socks-on-hands', 'en': 'Rather place socks on hands like mittens to keep hands warm', 'ar': 'من الأفضل وضع جوارب على اليدين مثل القفازات لإبقاء اليدين دافئتين'},
            {'id': 'binder-tight', 'photo': 'binder-tight-head', 'en': 'Binder tight across head and shoulders', 'ar': 'يكون الرباط مشدوداً عند الرأس والكتفين'},
        ],
        'logosImage': 'neonatal-guideline/kmc-logos.webp',
        'logos': 'وزارة الصحة الاتحادية · CH البرنامج القومي لصحة الطفل · unicef for every child',
    },
    'apnoea-record': {
        'id': 'apnoea-record', 'section': '2.6', 'page': 95, 'kind': 'record',
        'title': 'Apnoea of Prematurity Record of Events', 'tag': 'Appendix 2',
        'rules': {'title': 'GENERAL RULES', 'lines': [
            'Rule out mechanical obstruction as the first step in all cases of AOP.',
            'Consider increasing the Caffeine dose in babies who have ≥ 6 desaturations in any 12 hours period.',
            'Consider increasing or starting **LFNC**, **CPAP** or **HFNC** in babies with frequent desaturations.',
            'Arrange blood gas analysis in babies with frequent apnoeas or desaturations.',
            'Consider Ventilation for babies who require ≥ 2 PPV in any 12 hours period.',
        ]},
        # the column headings are printed sideways on the page
        'columns': [
            {'id': 'date', 'label': 'Date', 'type': 'date'},
            {'id': 'time', 'label': 'Time', 'type': 'time'},
            {'id': 'duration', 'label': 'Apnoea Duration in seconds', 'type': 'number'},
            {'id': 'spo2', 'label': 'Lowest O2 Saturation', 'type': 'number'},
            {'id': 'hr', 'label': 'Lowest recorded Heart Rate', 'type': 'number'},
            {'id': 'description', 'label': 'Description of Events', 'type': 'text'},
            {'id': 'feed', 'label': 'Relation to feed', 'type': 'text'},
            {'id': 'action', 'label': '*Action, Comments and Name of Observant', 'type': 'text'},
        ],
        'rows': 9,
        'footnote': '***Action Comment Glossary**: **TS**: Tactile Stimulation, **P**: Positioning, **S**: Suction, **FFO**: Free Flow Oxygen, **IO**: Increased O2',
    },
}

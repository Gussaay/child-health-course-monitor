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
    # p.447, 7.4: printed as a picture; typed from the image
    'wat-1': {
        'id': 'wat-1', 'section': '7.4', 'page': 447, 'kind': 'score',
        'title': 'Withdrawal Assessment Tool – 1 (WAT – 1)',
        'tag': '© 2007 L.S. Franck and M.A.Q. Curley. All Rights reserved. Reproduced by permission of Authors.',
        'columns': 12,   # assessments side by side (Date / Time)
        'groups': [
            {'title': 'Information from patient record, previous 12 hours', 'items': [
                {'id': 'stools', 'label': 'Any loose /watery stools', 'options': [['No', 0], ['Yes', 1]]},
                {'id': 'vomit', 'label': 'Any vomiting/wretching/gagging', 'options': [['No', 0], ['Yes', 1]]},
                {'id': 'temp', 'label': 'Temperature > 37.8°C', 'options': [['No', 0], ['Yes', 1]]},
            ]},
            {'title': '2 minute pre-stimulus observation', 'items': [
                {'id': 'state', 'label': 'State', 'options': [['SBS¹ ≤ 0 or asleep/awake/calm', 0], ['SBS¹ ≥ +1 or awake/distressed', 1]]},
                {'id': 'tremor', 'label': 'Tremor', 'options': [['None/mild', 0], ['Moderate/severe', 1]]},
                {'id': 'sweat', 'label': 'Any sweating', 'options': [['No', 0], ['Yes', 1]]},
                {'id': 'movement', 'label': 'Uncoordinated/repetitive movement', 'options': [['None/mild', 0], ['Moderate/severe', 1]]},
                {'id': 'yawn', 'label': 'Yawning or sneezing', 'options': [['None or 1', 0], ['≥2', 1]]},
            ]},
            {'title': '1 minute stimulus observation', 'items': [
                {'id': 'startle', 'label': 'Startle to touch', 'options': [['None/mild', 0], ['Moderate/severe', 1]]},
                {'id': 'tone', 'label': 'Muscle tone', 'options': [['Normal', 0], ['Increased', 1]]},
            ]},
            {'title': 'Post-stimulus recovery', 'items': [
                {'id': 'calm', 'label': 'Time to gain calm state (SBS¹ ≤ 0)', 'options': [['< 2min', 0], ['2 - 5min', 1], ['> 5 min', 2]]},
            ]},
        ],
        'total': 'Total Score (0-12)',
        'instructions': [
            '# Withdrawal Assessment Tool (WAT – 1) Instructions',
            '- Start WAT-1 scoring from the **first day of weaning** in patients who have received opioids +/or benzodiazepines by infusion or regular dosing for prolonged periods (e.g., > 5 days). Continue twice daily scoring until 72 hours after the last dose.',
            '- The Withdrawal Assessment Tool (WAT-1) should be completed along with the SBS¹ at least once per 12 hour shift (e.g., at 08:00 and 20:00 ± 2 hours). The progressive stimulus used in the SBS¹ assessment provides a standard stimulus for observing signs of withdrawal.',
            '**Obtain information from patient record (this can be done before or after the stimulus):**',
            '- ✓ **Loose/watery stools**: Score 1 if any loose or watery stools were documented in the past 12 hours; score 0 if none were noted.',
            '- ✓ **Vomiting/wretching/gagging**: Score 1 if any vomiting or spontaneous wretching or gagging were documented in the past 12 hours; score 0 if none were noted',
            '- ✓ **Temperature > 37.8°C**: Score 1 if the modal (most frequently occurring) temperature documented was greater than 37.8 °C in the past 12 hours; score 0 if this was not the case.',
            '**2 minute pre-stimulus observation:**',
            '- ✓ **State**: Score 1 if awake and distress (SBS¹: ≥ +1) observed during the 2 minutes prior to the stimulus; score 0 if asleep or awake and calm/cooperative (SBS¹ ≤ 0).',
            '- ✓ **Tremor**: Score 1 if moderate to severe tremor observed during the 2 minutes prior to the stimulus; score 0 if no tremor (or only minor, intermittent tremor).',
            '- ✓ **Sweating**: Score 1 if any sweating during the 2 minutes prior to the stimulus; score 0 if no sweating noted.',
            '- ✓ **Uncoordinated/repetitive movements**: Score 1 if moderate to severe uncoordinated or repetitive movements such as head turning, leg or arm flailing or torso arching observed during the 2 minutes prior to the stimulus; score 0 if no (or only mild) uncoordinated or repetitive movements.',
            '- ✓ **Yawning or sneezing** > 1: Score 1 if more than 1 yawn or sneeze observed during the 2 minutes prior to the stimulus; score 0 if 0 to 1 yawn or sneeze.',
            '**1 minute stimulus observation:**',
            '- ✓ **Startle to touch**: Score 1 if moderate to severe startle occurs when touched during the stimulus; score 0 if none (or mild).',
            '- ✓ **Muscle tone**: Score 1 if tone increased during the stimulus; score 0 if normal.',
            '**Post-stimulus recovery:**',
            '- ✓ **Time to gain calm state** (SBS¹ ≤ 0): Score 2 if it takes greater than 5 minutes following stimulus; score 1 if achieved within 2 to 5 minutes; score 0 if achieved in less than 2 minutes.',
            '**Sum the 11 numbers in the column for the total WAT-1 score (0-12).**',
            '~ ¹Curley et al. State behavioral scale: A sedation assessment instrument for infants and young children supported on mechanical ventilation. Pediatr Crit Care Med 2006;7(2):107-114.',
        ],
    },
}

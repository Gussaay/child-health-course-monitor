"""Charts and flowcharts the PDF prints as pictures, typed in from the page
image word for word (the picture itself is never used as the content).

kind 'tiers': a header, column titles, and one coloured row per level, each
with the level's name, its sub-title and a numbered list under a heading."""

CHARTS = {
    'levels-of-care': {
        'id': 'levels-of-care', 'section': '1.1', 'page': 17, 'kind': 'tiers',
        'title': 'Standard Interventions According to Level of Care',
        'columns': ['LEVEL', 'STANDARDS OF CARE & EVIDENCE-BASED INTERVENTIONS'],
        'rows': [
            {'color': 'red', 'level': ['Tertiary', 'Level 3'], 'sub': 'Intensive Newborn Care',
             'heading': 'Intensive Newborn Care — Evidence-Based Interventions',
             'items': [
                 'Advanced feeding support (e.g. Parenteral Nutrition)',
                 'Mechanical / Assisted Ventilation including intubation',
                 'Surfactant treatment',
                 'Screening and treatment for Retinopathy of Prematurity',
                 'Investigation and management of birth defects',
                 'Paediatric surgery',
                 'Genetic services',
             ]},
            {'color': 'orange', 'level': ['Secondary', 'Level 2'], 'sub': 'Special Newborn Care',
             'heading': 'Special Newborn Care — Evidence-Based Interventions',
             'items': [
                 'Thermal care',
                 'Kangaroo Mother Care',
                 'Comfort and pain management',
                 'Assisted feeding for optimal nutrition (cup feeding and nasogastric feeding)',
                 'Safe administration of oxygen',
                 'Prevention of apnoea',
                 'Detection and management of neonatal infection',
                 'Detection and management of hypoglycaemia',
                 'Detection and management of jaundice',
                 'Detection and management of anaemia',
                 'Detection and management of neonatal encephalopathy',
                 'Detection and management of seizures',
                 'Safe administration of intravenous fluids',
                 'Detection and referral management of birth defects',
                 'Continuous Positive Airway Pressure (CPAP)',
                 'Exchange transfusion',
                 'Detection and management of Necrotising Enterocolitis (NEC)',
                 'Specialised follow-up of infants at high risk (including preterm infants)',
             ]},
            {'color': 'green', 'level': ['Primary', 'Level 1'], 'sub': 'Essential Newborn Care',
             'heading': 'Essential Newborn Care — Evidence-Based Interventions',
             'items': [
                 'Immediate newborn care: thorough drying, skin-to-skin contact, delayed cord clamping, hygienic cord care',
                 'Neonatal resuscitation (for those who need it)',
                 'Early initiation and support for exclusive breastfeeding',
                 'Routine care: Vitamin K, eye care, vaccinations, weighing and clinical examination',
                 'Prevention of mother-to-child transmission of HIV',
                 'Assessment, management and referral of bacterial infections',
                 'Assessment, management and referral of jaundice',
                 'Assessment, management and referral of diarrhoea',
                 'Assessment, management and referral of feeding problems',
                 'Assessment, management and referral of birth defects and other problems',
                 'Pre-discharge advice on mother and baby care and follow-up',
             ]},
        ],
        'source': 'Source: Sudan National Neonatal Guideline',
    },
}

# ---- 1.3 Neonatal Resuscitation -------------------------------------------
# kind 'figure': a drawing kept as a picture (public/neonatal-guideline/),
#   with its printed labels as text.
# kind 'sum': boxes added up to a total.
# kind 'tree': one box branching into conditions, each leading to a box.
# kind 'flow': a flowchart. `nodes` by id; `main` the column read top to
#   bottom; `edges` every printed arrow with its printed label; `aside`
#   boxes beside the chart; `bracket` a timing bracket along the side.
#   Lines are typed exactly as printed, misprints included.
CHARTS.update({
    'thumb-position': {
        'id': 'thumb-position', 'section': '1.3', 'page': 30, 'kind': 'figure',
        'title': 'Positioning of Thumbs or Fingers',
        'image': 'neonatal-guideline/thumb-position.webp',
        'labels': ['Sternum', 'Nipple line', 'Compression area', 'Xyphoid'],
    },
    'epinephrine-indications': {
        'id': 'epinephrine-indications', 'section': '1.3', 'page': 30, 'kind': 'sum',
        'title': 'EPINEPHRINE INDICATIONS', 'subtitle': 'DURING RESUSCITATION',
        'parts': ['30 SEC ASSISTED VENTILATION', '60 SEC COORDINATED COMPRESSIONS AND VENTILATION'],
        'total': 'TOTAL = 90 SEC',
    },
    'resuscitation-effectiveness': {
        'id': 'resuscitation-effectiveness', 'section': '1.3', 'page': 32, 'kind': 'tree',
        'title': 'RESUSCITATION EFFECTIVENESS ASSESSMENT',
        'root': {'lines': [
            {'text': '1. Recheck Effectiveness of Resuscitation', 'bold': True},
            {'text': 'Ventilation', 'bullet': True},
            {'text': 'Chest compressions', 'bullet': True},
            {'text': 'Endotracheal intubation', 'bullet': True},
            {'text': 'Epinephrine delivery', 'bullet': True},
            {'text': 'Assess for possible:', 'bold': True},
            {'text': 'Hypovolemia', 'bullet': True},
        ]},
        'branches': [
            {'when': 'If HR < 60 bpm OR persistent cyanosis OR ineffective ventilation', 'then': [
                {'text': 'Evaluate for underlying causes:', 'bold': True},
                {'text': 'Airway malformations', 'bullet': True},
                {'text': 'Lung pathology:', 'bullet': True},
                {'text': 'Pneumothorax', 'bullet': True, 'level': 2},
                {'text': 'Diaphragmatic hernia', 'bullet': True, 'level': 2},
                {'text': 'Congenital heart disease', 'bullet': True},
            ]},
            {'when': 'If Heart Rate absent', 'then': [
                {'text': 'Consider discontinuing resuscitation', 'bold': True},
                {'text': '(According to clinical condition, duration of resuscitation, and local/WHO guidelines)'},
            ]},
        ],
    },
    'sudan-resuscitation-flowchart': {
        'id': 'sudan-resuscitation-flowchart', 'section': '1.3', 'page': 33, 'kind': 'flow',
        'title': 'SUDAN NEONATAL RESUSCITATION FLOWCHART', 'subtitle': 'January 2026',
        'nodes': {
            'questions': {'shape': 'box', 'lines': ['Questions before delivery:', '1.Gestational age 2.Amniotic fluid/meconium 3.Risk factors', '4.Cord management plan']},
            'birth': {'shape': 'bar', 'lines': ['Birth']},
            'cord': {'shape': 'bar', 'lines': ['Initiate cord management']},
            'term': {'shape': 'box', 'lines': ['Term gestation', 'Breathing or crying', 'Good tone']},
            'routine': {'shape': 'box', 'lines': ['Routine care', 'Keep warm by skin to skin contact', 'Ongoing evaluation']},
            'initial': {'shape': 'box', 'lines': ['Maintain normal temperature', 'Dry, remove wet liven, Position, Stimulate and Clear airway if obstructed or meconium']},
            'gasping': {'shape': 'decision', 'lines': ['Gesping or apnona', 'Heart rate below 100/min?']},
            'labored': {'shape': 'box', 'lines': ['Labored breathing or', 'Persistent cyanosis']},
            'spo2': {'shape': 'box', 'lines': ['SpO2 and O2 if needed', 'Consider CPAP']},
            'bmv': {'shape': 'oval', 'lines': ['Start Bag-mask ventilation(21-90% O2) and SpO2 monitoring,Observe chest movement(15-30 sec)']},
            'nochest': {'shape': 'decision', 'lines': ['No chest movement Or', 'Heart rate below 100/min?']},
            'post': {'shape': 'oval', 'lines': ['Post-resuscitation care', 'Maintain normothermia and normoglyceamia', 'Monitor Spo2, HR.Temp,glucose', 'NICU admission']},
            'corrective': {'shape': 'box', 'lines': ['Ventilation corrective steps', 'Consider intubation or larnygeal mask.', 'Check HR after 50ses of effective vent']},
            'hr60a': {'shape': 'decision', 'lines': ['Heart rate below 60/min?']},
            'compressions': {'shape': 'box', 'lines': ['3:1 coordinated chest compressions/PPV+100%O2', 'intubation or laryngeal mask', 'UVE or I/O', 'Check HR after 60 sec of effective ventitation and chest compression']},
            'hr60b': {'shape': 'decision', 'lines': ['Heart rate below 60/min?']},
            'adrenaline': {'shape': 'box', 'lines': ['IV adrenaline 1:10000 (0.1- 0.3 ml/kg) follow with a 3nd flush NK every 3-5min', 'If HR remains±60/min, consider volume expansion(10ml/kg NS)', 'Consider pneumothorax']},
        },
        'main': ['questions', 'birth', 'cord', 'term', 'initial', 'gasping', 'bmv', 'nochest', 'corrective', 'hr60a', 'compressions', 'hr60b', 'adrenaline'],
        'edges': [
            {'from': 'questions', 'to': 'birth'},
            {'from': 'birth', 'to': 'cord'},
            {'from': 'cord', 'to': 'term'},
            {'from': 'term', 'to': 'routine', 'label': 'YES'},
            {'from': 'term', 'to': 'initial', 'label': 'NO'},
            {'from': 'initial', 'to': 'routine', 'label': 'Crying/Breathing normal HR-100/min'},
            {'from': 'initial', 'to': 'gasping'},
            {'from': 'gasping', 'to': 'labored', 'label': 'NO'},
            {'from': 'labored', 'to': 'routine', 'label': 'NO'},
            {'from': 'labored', 'to': 'spo2', 'label': 'YES'},
            {'from': 'spo2', 'to': 'post'},
            {'from': 'gasping', 'to': 'bmv', 'label': 'YES'},
            {'from': 'bmv', 'to': 'nochest'},
            {'from': 'nochest', 'to': 'post', 'label': 'Good Response'},
            {'from': 'nochest', 'to': 'corrective', 'label': 'YES'},
            {'from': 'corrective', 'to': 'hr60a'},
            {'from': 'hr60a', 'to': 'compressions', 'label': 'YES'},
            {'from': 'compressions', 'to': 'hr60b'},
            {'from': 'hr60b', 'to': 'adrenaline', 'label': 'YES'},
        ],
        'bracket': {'from': 'birth', 'to': 'bmv', 'label': '1 min'},
        'aside': [{'title': 'Targeted preductal SpO2', 'rows': [['2min', '65%-70%'], ['3min', '70%-75%'], ['4min', '75%-80%'], ['5min', '80%-85%'], ['10min', '85%-85%']]}],
        # Shown under the chart: the guideline's own wording where the printed chart is unclear.
        'check': ['As printed on the chart. Section 1.3.5 of this guideline reads: “UVC / IV (or Intraosseous) dose 0.1- 0.3 ml/kg (0.2ml/kg) follow with a 3ml flush NS” and “Epinephrine is indicated when heart rate remains <60”.'],
    },
})

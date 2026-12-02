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

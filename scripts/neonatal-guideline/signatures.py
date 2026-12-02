"""Signatures and stamps of the front matter, kept as pictures
(public/neonatal-guideline/) with the names, titles and stamp wording they
carry typed from the image, so they can be read and searched."""

SIGNATURES = {
    'signatures-preface': {
        'id': 'signatures-preface', 'page': 'iii', 'layout': 'picture',
        'image': 'neonatal-guideline/sig-preface.webp',
        'people': [
            {'name': 'Dr. Mousab Siddig Elhag Ali', 'title': ['Director General of PHC']},
            {'name': 'Dr. Haider Mohamed Abd alnabi', 'title': ['Director General of Curative Medicine']},
            {'name': 'Dr. Ali Babiker Sayed Ahmed', 'title': ['Undersecretary of Ministry of Health']},
        ],
    },
    'signatures-forward': {
        'id': 'signatures-forward', 'page': 'iv', 'layout': 'people',
        'people': [
            {'image': 'neonatal-guideline/sig-eisa.webp', 'name': 'Prof Eisa Osman Elamin Abdalla',
             'title': ['Head of the Sudanese neonatal society', 'Head of the national advisory committee for neonatal health']},
        ],
    },
    'signatures-acknowledgement': {
        'id': 'signatures-acknowledgement', 'page': 'v', 'layout': 'people',
        'people': [
            {'image': 'neonatal-guideline/sig-qusay.webp', 'name': 'Dr Qusay Mohamed Osman', 'title': ['National Child Health Program Manager']},
            {'image': 'neonatal-guideline/stamp-child-health.webp', 'stamp': ['وزارة الصحة الاتحادية', 'البرنامج القومي لصحة الطفل', 'CH', 'National Child Health Program', 'Federal Ministry Of Health']},
            {'image': 'neonatal-guideline/sig-esmehan.webp', 'name': 'Dr Esmehan Elkheir babiker', 'title': ['Maternal and Child Health Director']},
        ],
    },
}

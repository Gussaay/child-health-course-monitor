// The webinar series the Webinars module starts with. Each series here shows
// even before anything is saved to the database; once an editor saves it in
// the app, the saved copy (same id, `webinarSeries/<id>`) is shown instead.
//
// Neonatal Guidelines in Action: the National Child Health Program's weekly
// Friday case-based webinars on the Sudan national guidelines for sick and
// small newborns. Sessions, dates and topics were read from the programme's
// Zoom cloud recordings (Aug 14 to Dec 4, 2026); the topic is what each
// session covered, which for Aug 28 differs from its Zoom title
// ("Breastfeeding": that lecture was given on Sep 11).
// Recording links are the public videos on the programme's YouTube channel
// (child health sudan, UCQaNBuyVKWsjOJ3iWSgUZoQ), each published the morning
// after its Friday session (channel feed, checked 14 Dec 2026). Sep 18 and
// Sep 25 do have videos on the channel. Aug 14, Oct 16 and Dec 4 have no
// public video yet: their links are added once those uploads are published.
// `duration` is each video's length in seconds as YouTube shows it.

export const NGIA_SERIES_ID = 'neonatal-guidelines-in-action';

export const SEED_SERIES = [
    {
        id: NGIA_SERIES_ID,
        order: 1,
        area: 'newborn',
        title: 'Neonatal Guidelines in Action',
        subtitle: 'Interactive Orientation and Case Based Scenarios for the Sudan National Neonatal Guidelines',
        description: 'A weekly virtual session that works through real newborn cases using the Sudan national guidelines for the management of sick and small newborns.',
        organiser: 'National Child Health Program',
        schedule: 'Every Friday, 7:00 PM Sudan time',
        platform: 'Zoom',
        audience: 'Neonatologists, paediatricians, registrars, nurses and newborn care providers',
        registrationUrl: 'https://us06web.zoom.us/meeting/register/AwYPyUl0RoWc9CEv2E3LwA',
        format: [
            'Clinical scenario',
            'Clinical reasoning',
            'Guideline insights',
            'Management across levels of care',
            'Take-home messages',
        ],
        status: 'active',
        sessions: [
            { id: 's2026-08-14', date: '2026-08-14', topic: 'Perinatal care: the determinant of a safe start of life', speaker: 'Prof Eisa Osman', note: 'Opening session: orientation to the Sudan national newborn guidelines.', recording: 'recorded', recordingUrl: '' },
            { id: 's2026-08-28', date: '2026-08-28', topic: 'Respiratory distress syndrome and CPAP', speaker: 'Dr Mutaz Arabi', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=zaJ4CtBsB2k', duration: 11004 },
            { id: 's2026-09-04', date: '2026-09-04', topic: 'Neonatal X-ray interpretation in the NICU', speaker: 'Dr Mutaz Arabi', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=-tn9wfH9Lgc', duration: 6875 },
            { id: 's2026-09-11', date: '2026-09-11', topic: 'Breastfeeding', speaker: '', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=XuTU5UB66T0', duration: 10272 },
            { id: 's2026-09-18', date: '2026-09-18', topic: 'Neonatal resuscitation: from guideline to practice at the bedside', speaker: '', note: 'The YouTube recording is 24 minutes long.', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=iXAG3noqJNg', duration: 1461 },
            { id: 's2026-09-25', date: '2026-09-25', topic: 'Congenital malaria', speaker: '', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=BrbDVbL0zDU', duration: 37041 },
            { id: 's2026-10-02', date: '2026-10-02', topic: 'Early-onset neonatal sepsis', speaker: 'Dr Abdul Hadi', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=MDGT_K3OoSM', duration: 7231 },
            { id: 's2026-10-09', date: '2026-10-09', topic: 'The floppy infant (neonatal hypotonia)', speaker: 'Dr Maha Elseed', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=2Mh6xlpLa4I', duration: 5505 },
            { id: 's2026-10-16', date: '2026-10-16', topic: 'Hepatitis B in newborns (HBIG and immunoprophylaxis)', speaker: 'Prof Satti', note: '', recording: 'recorded', recordingUrl: '' },
            { id: 's2026-10-23', date: '2026-10-23', topic: 'High index of suspicion in the nursery, session 1: the systematic newborn examination', speaker: 'Dr Mutaz Arabi', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=jhKQpm2tJyk', duration: 8223 },
            { id: 's2026-10-30', date: '2026-10-30', topic: 'High index of suspicion in the nursery, session 2', speaker: 'Dr Mutaz Arabi', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=VdijZHBpUho', duration: 6922 },
            { id: 's2026-11-06', date: '2026-11-06', topic: 'Hypoglycemia', speaker: '', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=rOaxN5vHLZk', duration: 7964 },
            { id: 's2026-11-27', date: '2026-11-27', topic: 'Complications of prematurity', speaker: '', note: 'Streamed live on the child health sudan YouTube channel.', recording: 'recorded', recordingUrl: 'https://www.youtube.com/live/rplJJXQCsGU', duration: 7050 },
            { id: 's2026-12-04', date: '2026-12-04', topic: 'Newborn eye screening and retinopathy of prematurity (ROP)', speaker: 'Dr Nesrin Abdalla', note: '', recording: 'recorded', recordingUrl: '' },
            { id: 's2026-12-11', date: '2026-12-11', topic: 'Neonatal kidney injury', speaker: '', note: '', recording: 'recorded', recordingUrl: 'https://www.youtube.com/watch?v=fsxZFpD1dSE', duration: 13393 },
        ],
    },
];

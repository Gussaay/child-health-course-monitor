// src/components/ReportsView.jsx
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { askedIn, groupsToReport, questionSet, standardGroups } from '../utils/courseForms.js';
import { monitoringList } from '../utils/monitoringLists.js';
import { withCourseForms } from '../hooks/useCourseForms';
import { subCourseLabel } from '../utils/subCourseKinds.js';
import { useSubCourseDocs } from '../hooks/useSubCourses';
import { isOperationalGuideCourse } from './ExerciseMonitoring.jsx';
import { ExerciseParticipantReport } from './OperationalGuideReports.jsx';
import { isOnline } from '../firebase';
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable"; 
import html2canvas from '../utils/html2canvasLight';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import {
    Card, PageHeader, Button, FormGroup, Select, Table, EmptyState, Spinner, PdfIcon, PageSkeleton } from "./CommonComponents";
import {
    pctBgClass, fmtPct, calcPct, formatAsPercentageAndCount, formatAsPercentageAndScore,
    SKILLS_EMONC_NEONATAL, EMONC_DOMAIN_LABEL_NEONATAL,
    SKILLS_EMONC_MATERNAL, EMONC_DOMAIN_LABEL_MATERNAL,
    hasMentorshipForm, getCourseMentorshipService, getMentorshipSubType
} from './constants.js';
import { getMentorshipSkillMaps, getMothersSkillMaps } from './MonitoringView';


import {
    listAllDataForCourse,
    listParticipantTestsForCourse 
} from "../data.js";
import {
    ICCM_TEST_QUESTIONS, CPCM_TEST_QUESTIONS,
    EMONC_TEST_MODULES, MODULE_SHORT_LABELS,
    getTestSections, computeSectionScores, findParticipantTest, alignSectionScores
} from './CourseTestForm'; 
import { notify } from './dialogs';
import { useTranslation } from 'react-i18next';
import { courseLocationText } from './constants';

// EmONC test parts: colours used in the report (Part 1 EENC / Part 2 Newborn or Maternal)
const REPORT_SECTION_STYLES = {
    eenc: { row: 'bg-emerald-600 text-white', chip: 'bg-emerald-50 border-emerald-300 text-emerald-800', subtotal: 'bg-emerald-50' },
    newborn: { row: 'bg-sky-600 text-white', chip: 'bg-sky-50 border-sky-300 text-sky-800', subtotal: 'bg-sky-50' },
    maternal: { row: 'bg-rose-600 text-white', chip: 'bg-rose-50 border-rose-300 text-rose-800', subtotal: 'bg-rose-50' }
};
const getReportSectionStyle = (key) => REPORT_SECTION_STYLES[key] || { row: 'bg-gray-600 text-white', chip: 'bg-gray-50 border-gray-300 text-gray-800', subtotal: 'bg-gray-50' };
const getEmoncModuleLabel = (module) => module === 'Emergency Maternal Care' ? 'Emergency Maternal Care (Obstetric)' : module;

// Part scores of a stored test: use the saved breakdown, otherwise rebuild it from the answers.
const getTestPartScores = (test, sections) => {
    if (!test || !sections) return null;
    // Stored results may list the parts in the old order (EENC first), so match them by key.
    const aligned = alignSectionScores(sections, test.sectionScores);
    if (aligned) return aligned;
    if (!test.answers) return null;
    return computeSectionScores(sections, test.answers, test.manualScores);
};

const PrintIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm7-8V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
    </svg>
);


const saveJsPdfDoc = async (doc, fileName, onSuccess, onError, t) => {
    try {
        if (Capacitor.isNativePlatform()) {
            const base64Data = doc.output('datauristring').split('base64,')[1];
            const writeResult = await Filesystem.writeFile({
                path: fileName,
                data: base64Data,
                directory: Directory.Downloads,
            });
            await FileOpener.open({
                filePath: writeResult.uri,
                contentType: 'application/pdf',
            });
            onSuccess(t('reports_views.reports.pdf_saved_to', 'PDF saved to Downloads folder: {{fileName}}', { fileName }));
        } else {
            doc.save(fileName);
            onSuccess(t('reports_views.reports.pdf_download_started', 'PDF download initiated.'));
        }
    } catch (e) {
        console.error("Error saving PDF:", e);
        onError(t('reports_views.reports.pdf_save_failed', 'Failed to save PDF: {{error}}', { error: e.message || t('reports_views.reports.unknown_error', 'Unknown error') }));
    }
};

const qualityProfiles = {
    print: { scale: 3, imageType: 'image/jpeg', imageQuality: 0.95, imageFormat: 'JPEG', compression: 'MEDIUM', fileSuffix: '_Print_Quality' },
    screen: { scale: 2, imageType: 'image/jpeg', imageQuality: 0.9, imageFormat: 'JPEG', compression: 'FAST', fileSuffix: '_Screen_Quality' }
};

// --- PDF GENERATION HELPER ---
const addCanvasToPdfOnePage = (doc, headerCanvas, groupCanvas, profile, margin, kpiCanvas = null) => {
    const A4_WIDTH = 210;
    const A4_HEIGHT = 297;
    const contentWidth = A4_WIDTH - (margin * 2); 
    const contentHeight = A4_HEIGHT - (margin * 2);
    const PADDING = 5; 

    if (!headerCanvas.width || !headerCanvas.height) throw new Error("Failed to capture report header.");
    
    // 1. Draw Header
    const headerImgData = headerCanvas.toDataURL(profile.imageType, profile.imageQuality);
    const headerImgHeight = (headerCanvas.height * contentWidth) / headerCanvas.width;
    doc.addImage(headerImgData, profile.imageFormat, margin, margin, contentWidth, headerImgHeight, undefined, profile.compression);

    let currentY = margin + headerImgHeight + PADDING;

    // 2. Draw KPI (if provided and space allows)
    if (kpiCanvas && kpiCanvas.width > 0 && kpiCanvas.height > 0) {
        const kpiImgData = kpiCanvas.toDataURL(profile.imageType, profile.imageQuality);
        const kpiImgHeight = (kpiCanvas.height * contentWidth) / kpiCanvas.width;
        
        if (currentY + kpiImgHeight < A4_HEIGHT - margin) {
            doc.addImage(kpiImgData, profile.imageFormat, margin, currentY, contentWidth, kpiImgHeight, undefined, profile.compression);
            currentY += kpiImgHeight + PADDING;
        }
    }

    // 3. Draw Group Content (scaled to remaining space)
    const availableHeight = (A4_HEIGHT - margin) - currentY;
    if (availableHeight <= 0) return;
    
    if (!groupCanvas.width || !groupCanvas.height) return;

    const groupImgData = groupCanvas.toDataURL(profile.imageType, profile.imageQuality);
    const groupImgRatio = groupCanvas.width / groupCanvas.height;
    const availableRatio = contentWidth / availableHeight;

    let finalWidth, finalHeight;
    if (groupImgRatio > availableRatio) {
        finalWidth = contentWidth;
        finalHeight = contentWidth / groupImgRatio;
    } else {
        finalHeight = availableHeight;
        finalWidth = availableHeight * groupImgRatio;
    }
    
    const xOffset = margin + ((contentWidth - finalWidth) / 2);
    doc.addImage(groupImgData, profile.imageFormat, xOffset, currentY, finalWidth, finalHeight, undefined, profile.compression);
};

export const ReportsView = withCourseForms(ReportsViewBody);

function ReportsViewBody({ course, participants, allObs: propAllObs, allCases: propAllCases, allTests: propAllTests, hideHeader }) {
    const { t } = useTranslation();
    const [allObs, setAllObs] = useState([]);
    const [allCases, setAllCases] = useState([]);
    const [allTests, setAllTests] = useState([]); 
    const [loading, setLoading] = useState(true);
    const [reportType, setReportType] = useState('standard'); 
    useSubCourseDocs();

    useEffect(() => {
        // If props are provided, use them directly (inherits App.jsx central cache & soft delete logic)
        if (propAllObs && propAllCases) {
            setAllObs(propAllObs.filter(o => o.isDeleted !== true && o.isDeleted !== "true"));
            setAllCases(propAllCases.filter(c => c.isDeleted !== true && c.isDeleted !== "true"));
            setAllTests((propAllTests || []).filter(t => t.isDeleted !== true && t.isDeleted !== "true"));
            setLoading(false);
            return;
        }

        let cancelled = false;
        const fetchData = async () => {
            if (!course?.id) return;
            setLoading(true);
            const needsTests = course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives' || course.course_type === 'EENC' || course.course_type === 'EmONC';
            const apply = (courseData, testData) => {
                if (cancelled) return;
                setAllObs((courseData.allObs || []).filter(o => o.isDeleted !== true && o.isDeleted !== "true"));
                setAllCases((courseData.allCases || []).filter(c => c.isDeleted !== true && c.isDeleted !== "true"));
                setAllTests((testData || []).filter(t => t.isDeleted !== true && t.isDeleted !== "true"));
            };
            try {
                // 1. The device cache first, for instant rendering.
                const cached = await listAllDataForCourse(course.id, { source: 'cache' }).catch(() => ({allObs: [], allCases: []}));
                const cachedTests = needsTests ? await listParticipantTestsForCourse(course.id, { source: 'cache' }).catch(() => []) : [];
                const hasData = (cached.allObs && cached.allObs.length > 0) || (cached.allCases && cached.allCases.length > 0);
                if (hasData) { apply(cached, cachedTests); setLoading(false); }

                // 2. Always read the server too. The cache only holds what this
                // device has already downloaded, so results other facilitators
                // entered on their own phones (later days, other exercises) were
                // never shown when the report trusted a non-empty cache.
                if (!hasData || isOnline()) {
                    const [fresh, freshTests] = await Promise.all([
                        listAllDataForCourse(course.id, { source: 'server' }).catch(() => null),
                        needsTests ? listParticipantTestsForCourse(course.id, { source: 'server' }).catch(() => null) : Promise.resolve([]),
                    ]);
                    if (fresh) apply(fresh, freshTests ?? cachedTests);
                    else if (!hasData) apply(cached, cachedTests);
                }
            } catch (error) {
                console.error("Error fetching report data:", error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        fetchData();
        return () => { cancelled = true; };
    }, [course?.id, course?.course_type, propAllObs, propAllCases, propAllTests]);

    if (loading) { return <PageSkeleton />; }

    // A mentorship sub-course reports on its own skill set, not the course type's.
    const StandardReportComponent = isOperationalGuideCourse(course)
        ? ExerciseParticipantReport
        : hasMentorshipForm(course)
        ? MentorshipReports
        : { 'IMNCI': ImnciReports, 'ETAT': EtatReports, 'EENC': EencReports, 'EmONC': EencReports, 'ICCM': IccmReports, 'Comprehensive Package For Community Midwives': IccmReports }[course.course_type];
    const hasTestReports = (course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives' || course.course_type === 'EENC' || course.course_type === 'EmONC');

    return (
        <Card>
            <style type="text/css">
            {`
                .report-header { display: none; flex-wrap: wrap; align-items: baseline; gap: 0 1rem; padding: 1rem; }
                .report-header h2, .report-header h3, .report-header h4 { margin: 0 !important; line-height: 1.5; }
                @media print {
                    @page { size: A4 portrait; margin: 0.5in; }
                    body * { visibility: hidden; }
                    .printable-area, .printable-area * { visibility: visible; }
                    .printable-area { position: absolute; left: 0; top: 0; width: 100%; }
                    .pdf-hide, .print-hide { display: none !important; }
                    .report-header { display: flex !important; }
                    .report-group-wrapper { break-before: page; page-break-before: always; break-inside: avoid; page-break-inside: avoid; }
                    .report-header { break-after: avoid; page-break-after: avoid; }
                    .no-scroll-wrapper { overflow: visible !important; }
                }
            `}
            </style>

            {!hideHeader && <PageHeader title={t('reports_views.reports.title', 'Individual Participant Report')} subtitle={`${course.course_type} - ${courseLocationText(course, ' / ')}`} className="print-hide" />}
            
            {hasTestReports && (
                <div className="flex gap-2 mb-6 print-hide">
                    <Button 
                        variant={reportType === 'standard' ? 'primary' : 'secondary'} 
                        onClick={() => setReportType('standard')}
                    >
                        {t('reports_views.reports.tabs.standard', 'Standard Reports')}
                    </Button>
                    <Button 
                        variant={reportType === 'test' ? 'primary' : 'secondary'} 
                        onClick={() => setReportType('test')}
                    >
                        {t('reports_views.reports.tabs.test', 'Test Score Reports')}
                    </Button>
                </div>
            )}

            {reportType === 'standard' && StandardReportComponent && (
                <StandardReportComponent course={course} participants={participants} allObs={allObs} allCases={allCases} />
            )}

            {reportType === 'test' && hasTestReports && (
                <CourseTestReports course={course} participants={participants} allTests={allTests} />
            )}
            
            {reportType === 'standard' && !StandardReportComponent && <p>{t('reports_views.reports.no_standard', 'No standard report available for this course type.')}</p>}
        </Card>
    );
}

function CourseTestReports({ course, participants, allTests }) {
    const { t } = useTranslation();
    const [tab, setTab] = useState('matrix'); 
    const [groupFilter, setGroupFilter] = useState('All');
    const [testTypeFilter, setTestTypeFilter] = useState('pre-test'); 
    const [isPdfGenerating, setIsPdfGenerating] = useState(false);

    // EmONC has two separate tests (Newborn / Maternal), each = Part 1 EENC + Part 2 module questions.
    const isEmonc = course.course_type === 'EENC' || course.course_type === 'EmONC';

    // A participant belongs to a module's report only if they have a result for that module's test.
    const hasResultInModule = (participant, module) => (
        !!(findParticipantTest(allTests, participant.id, 'pre-test', module, course.course_type)
            || findParticipantTest(allTests, participant.id, 'post-test', module, course.course_type))
    );

    const moduleCounts = useMemo(() => {
        const counts = {};
        EMONC_TEST_MODULES.forEach(m => { counts[m] = isEmonc ? participants.filter(p => hasResultInModule(p, m)).length : 0; });
        return counts;
    }, [isEmonc, participants, allTests, course.course_type]);

    const [moduleFilter, setModuleFilter] = useState(EMONC_TEST_MODULES[0]);

    // Open on the module with the most results (once the tests have loaded).
    const moduleAutoPicked = useRef(false);
    useEffect(() => {
        if (!isEmonc || moduleAutoPicked.current) return;
        const best = [...EMONC_TEST_MODULES].sort((a, b) => (moduleCounts[b] || 0) - (moduleCounts[a] || 0))[0];
        if ((moduleCounts[best] || 0) > 0) {
            moduleAutoPicked.current = true;
            if (best !== moduleFilter) setModuleFilter(best);
        }
    }, [isEmonc, moduleCounts]); // eslint-disable-line react-hooks/exhaustive-deps
    const activeModule = isEmonc ? moduleFilter : null;

    const sections = useMemo(
        () => (isEmonc ? getTestSections(course.course_type, moduleFilter) : null),
        [isEmonc, course.course_type, moduleFilter]
    );

    const questions = useMemo(() => {
        return sections ? sections.flatMap(section => section.allQuestions)
            : course.course_type === 'ICCM' ? questionSet('test_ICCM', ICCM_TEST_QUESTIONS).all
            : questionSet('test_CPCM', CPCM_TEST_QUESTIONS).all;
    }, [sections, course.course_type]);

    // Module-aware lookup ('pre-test' vs 'pre-test-maternal', plus older records without a module).
    const getTest = (participantId, type) => findParticipantTest(allTests, participantId, type, activeModule, course.course_type);

    const filteredParticipants = useMemo(() => 
        participants
            .filter(p => groupFilter === 'All' || p.group === groupFilter)
            // EmONC: only participants who sat the selected module's test
            .filter(p => !isEmonc || hasResultInModule(p, moduleFilter)), 
    [participants, groupFilter, isEmonc, allTests, moduleFilter, course.course_type]);

    // --- KPI Calculation ---
    const kpiStats = useMemo(() => {
        if (!allTests || allTests.length === 0 || questions.length === 0) return null;

        let totalCorrect = 0;
        let totalPossible = 0;
        const questionCounts = {}; 
        
        const askedCounts = {};
        questions.forEach(q => { questionCounts[q.id] = 0; askedCounts[q.id] = 0; });

        const relevantTests = filteredParticipants
            .map(p => findParticipantTest(allTests, p.id, testTypeFilter, activeModule, course.course_type))
            .filter(Boolean);

        if (relevantTests.length === 0) return null;

        relevantTests.forEach(test => {
            questions.filter(q => askedIn(q, test.answers)).forEach(q => {
                askedCounts[q.id]++;
                if (test.answers && test.answers[q.id] === q.correctAnswer) {
                    questionCounts[q.id]++;
                    totalCorrect++;
                }
                totalPossible++;
            });
        });

        if (totalPossible === 0) return null;

        const overallPct = (totalCorrect / totalPossible) * 100;

        let bestQ = null;
        let worstQ = null;

        // Compared by share, as a question added later was asked to fewer people.
        const shareOf = q => questionCounts[q.id] / askedCounts[q.id];
        questions.filter(q => askedCounts[q.id] > 0).forEach(q => {
            if (!bestQ || shareOf(q) > shareOf(bestQ)) bestQ = q;
            if (!worstQ || shareOf(q) < shareOf(worstQ)) worstQ = q;
        });

        // Correctness per part (EmONC only)
        const partStats = sections ? sections.map(section => {
            let correct = 0;
            let possible = 0;
            relevantTests.forEach(test => {
                section.allQuestions.filter(q => askedIn(q, test.answers)).forEach(q => {
                    if (test.answers && test.answers[q.id] === q.correctAnswer) correct++;
                    possible++;
                });
            });
            return { key: section.key, part: section.part, title: section.title, pct: possible > 0 ? (correct / possible) * 100 : null };
        }) : null;

        return {
            overall: overallPct,
            best: bestQ ? { text: bestQ.text, count: questionCounts[bestQ.id], pct: shareOf(bestQ) * 100 } : null,
            worst: worstQ ? { text: worstQ.text, count: questionCounts[worstQ.id], pct: shareOf(worstQ) * 100 } : null,
            testCount: relevantTests.length,
            partStats
        };
    }, [allTests, questions, sections, filteredParticipants, testTypeFilter, activeModule, course.course_type]);


    const summaryData = useMemo(() => {
        const data = {};
        filteredParticipants.forEach(p => {
            if (!data[p.group]) data[p.group] = [];
            
            const preTest = findParticipantTest(allTests, p.id, 'pre-test', activeModule, course.course_type);
            const postTest = findParticipantTest(allTests, p.id, 'post-test', activeModule, course.course_type);
            
            data[p.group].push({
                id: p.id,
                name: p.name,
                preScore: preTest ? preTest.score : null,
                preTotal: preTest ? preTest.total : 0,
                prePct: preTest ? preTest.percentage : null,
                postScore: postTest ? postTest.score : null,
                postTotal: postTest ? postTest.total : 0,
                postPct: postTest ? postTest.percentage : null,
                improvement: (postTest && preTest) ? (postTest.percentage - preTest.percentage) : null,
                preParts: getTestPartScores(preTest, sections),
                postParts: getTestPartScores(postTest, sections)
            });
        });
        return data;
    }, [filteredParticipants, allTests, activeModule, sections, course.course_type]);

    const handleExportPdf = async (quality = 'print') => {
        setIsPdfGenerating(true);
        const profile = qualityProfiles[quality] || qualityProfiles.print;
        const doc = new jsPDF('portrait', 'mm', 'a4');
        const reportPrefix = course.course_type === 'Comprehensive Package For Community Midwives' ? 'CPCM' : course.course_type;
        const reportName = `${reportPrefix}_Test_${tab}_Report${profile.fileSuffix}.pdf`;
        const margin = 15;
        const canvasOptions = { scale: profile.scale, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' };
        const headerEl = document.getElementById('test-report-header');
        
        const kpiEl = document.getElementById('test-report-kpi');

        try {
            if (!headerEl) throw new Error("Report header not found");
            
            headerEl.style.display = 'flex';
            const headerCanvas = await html2canvas(headerEl, canvasOptions);
            headerEl.style.display = 'none';

            let kpiCanvas = null;
            if (kpiEl && tab === 'matrix') { 
                kpiCanvas = await html2canvas(kpiEl, canvasOptions);
            }

            const groupElements = [];
            groupsToRender.forEach(g => {
                const id = `test-group-${tab}-${g.replace(/\s+/g, '-')}`;
                const el = document.getElementById(id);
                if (el) groupElements.push(el);
            });

            if (groupElements.length === 0) { notify(t('reports_views.reports.no_data_export', 'No data to export.'), "error"); return; }

            for (let i = 0; i < groupElements.length; i++) {
                const el = groupElements[i];
                if (i > 0) doc.addPage();
                
                const scrollWrappers = el.getElementsByClassName('no-scroll-wrapper');
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = 'visible'; scrollWrappers[j].style.maxHeight = 'none'; }
                
                const groupCanvas = await html2canvas(el, canvasOptions);
                
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = ''; scrollWrappers[j].style.maxHeight = ''; }
                
                addCanvasToPdfOnePage(doc, headerCanvas, groupCanvas, profile, margin, (i === 0 ? kpiCanvas : null));
            }

            await saveJsPdfDoc(doc, reportName, (msg) => notify(msg, 'success'), (msg) => notify(msg, 'error'), t);
        } catch (e) {
            console.error(e);
            notify(t('reports_views.reports.pdf_save_failed', 'Failed to save PDF: {{error}}', { error: e.message }), 'error');
        } finally {
            if (headerEl) headerEl.style.display = 'none';
            const allScrollWrappers = document.getElementsByClassName('no-scroll-wrapper');
            for (let j = 0; j < allScrollWrappers.length; j++) { allScrollWrappers[j].style.overflow = ''; allScrollWrappers[j].style.maxHeight = ''; }
            setIsPdfGenerating(false);
        }
    };

    const handlePrint = () => window.print();
    const groupsToRender = groupFilter === 'All' ? ['Group A', 'Group B', 'Group C', 'Group D'] : [groupFilter];

    return (
        <div className="mt-6 printable-area" id="test-report-container">
            <div className="report-header mb-4 p-4" id="test-report-header">
                <h2 className="text-2xl font-bold">{t('reports_views.reports.test.title', 'Individual Participant Report (Test Scores)')}</h2>
                <h3 className="text-lg text-gray-700">{courseLocationText(course, ' / ')}</h3>
                <h4 className="text-md text-gray-600">{t('reports_views.reports.test.report_type', 'Report Type: {{type}}', { type: tab === 'summary' ? t('reports_views.reports.tabs.score_summary', 'Score Summary') : t('reports_views.reports.test.detailed_matrix_type', 'Detailed Matrix ({{testType}})', { testType: testTypeFilter === 'pre-test' ? t('reports_views.reports.pre_test', 'Pre-Test') : t('reports_views.reports.post_test', 'Post-Test') }) })}</h4>
                {isEmonc && <h4 className="text-md font-semibold text-gray-700">{t('reports_views.reports.test.module', 'Module: {{module}}', { module: getEmoncModuleLabel(moduleFilter) })}</h4>}
            </div>

            <div className="flex flex-wrap gap-3 mb-4 print-hide">
                <Button variant={tab === 'summary' ? 'primary' : 'secondary'} onClick={() => setTab('summary')}>{t('reports_views.reports.tabs.score_summary', 'Score Summary')}</Button>
                <Button variant={tab === 'matrix' ? 'primary' : 'secondary'} onClick={() => setTab('matrix')}>{t('reports_views.reports.tabs.detailed_matrix', 'Detailed Matrix')}</Button>
            </div>

            <div className="flex flex-wrap gap-4 items-center justify-between p-4 bg-gray-50 rounded-md mb-6 pdf-hide print-hide">
                <div className="flex gap-4 items-center">
                    {isEmonc && (
                        <FormGroup label={t('reports_views.reports.test.emonc_module', 'EmONC Module')}>
                            <Select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)}>
                                {EMONC_TEST_MODULES.map(m => <option key={m} value={m}>{t('reports_views.reports.test.module_option', '{{module}} ({{count}} with results)', { module: getEmoncModuleLabel(m), count: moduleCounts[m] || 0 })}</option>)}
                            </Select>
                        </FormGroup>
                    )}
                    {tab === 'matrix' && (
                        <FormGroup label={t('reports_views.reports.test.test_type', 'Test Type')}>
                            <Select value={testTypeFilter} onChange={(e) => setTestTypeFilter(e.target.value)}>
                                <option value="pre-test">{t('reports_views.reports.pre_test', 'Pre-Test')}</option>
                                <option value="post-test">{t('reports_views.reports.post_test', 'Post-Test')}</option>
                            </Select>
                        </FormGroup>
                    )}
                    <FormGroup label={t('reports_views.reports.filters.group', 'Group')}>
                        <Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
                            <option value="All">{t('reports_views.reports.filters.all_groups', 'All Groups')}</option>
                            <option value="Group A">{t('reports_views.reports.groups.a', 'Group A')}</option><option value="Group B">{t('reports_views.reports.groups.b', 'Group B')}</option><option value="Group C">{t('reports_views.reports.groups.c', 'Group C')}</option><option value="Group D">{t('reports_views.reports.groups.d', 'Group D')}</option>
                        </Select>
                    </FormGroup>
                </div>
                <div className="flex items-center gap-2">
                    {isPdfGenerating && <Spinner />}
                    <Button onClick={handlePrint} variant="secondary" disabled={isPdfGenerating}><PrintIcon /> {t('reports_views.reports.buttons.print', 'Print')}</Button>
                    <Button onClick={() => handleExportPdf('print')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_print', 'Export for Print')}</Button>
                    <Button onClick={() => handleExportPdf('screen')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_share', 'Export for Sharing')}</Button>
                </div>
            </div>

            {/* --- SUMMARY REPORT --- */}
            {tab === 'summary' && groupsToRender.map(g => {
                const groupData = summaryData[g];
                if (!groupData || groupData.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`test-group-summary-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{g}{isEmonc ? ` - ${getEmoncModuleLabel(moduleFilter)}` : ''}</h3>
                        <div className="overflow-x-auto no-scroll-wrapper">
                            <table className="min-w-full text-sm text-start">
                                <thead className="bg-gray-50 border-b">
                                    <tr>
                                        <th className="py-2 px-3 border">{t('reports_views.reports.table.participant', 'Participant')}</th>
                                        <th className="py-2 px-3 border text-center">{t('reports_views.reports.test.pre_score', 'Pre-Test Score')}</th>
                                        <th className="py-2 px-3 border text-center">{t('reports_views.reports.test.pre_pct', 'Pre-Test %')}</th>
                                        <th className="py-2 px-3 border text-center">{t('reports_views.reports.test.post_score', 'Post-Test Score')}</th>
                                        <th className="py-2 px-3 border text-center">{t('reports_views.reports.test.post_pct', 'Post-Test %')}</th>
                                        <th className="py-2 px-3 border text-center">{t('reports_views.reports.test.improvement', 'Improvement')}</th>
                                        {sections && sections.map(section => (
                                            <th key={section.key} className={`py-2 px-3 border text-center ${getReportSectionStyle(section.key).chip}`}>
                                                <div className="text-xs font-bold ">{t('reports_views.reports.test.part', 'Part {{part}}', { part: section.part })}</div>
                                                <div>{t('reports_views.reports.test.pre_post', '{{title}} (Pre → Post)', { title: section.shortTitle })}</div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {groupData.map(p => (
                                        <tr key={p.id} className="border-b hover:bg-gray-50">
                                            <td className="py-2 px-3 border font-medium">{p.name}</td>
                                            <td className="py-2 px-3 border text-center">{p.preScore !== null ? `${p.preScore}/${p.preTotal}` : '-'}</td>
                                            <td className={`py-2 px-3 border text-center ${pctBgClass(p.prePct)}`}>{fmtPct(p.prePct)}</td>
                                            <td className="py-2 px-3 border text-center">{p.postScore !== null ? `${p.postScore}/${p.postTotal}` : '-'}</td>
                                            <td className={`py-2 px-3 border text-center ${pctBgClass(p.postPct)}`}>{fmtPct(p.postPct)}</td>
                                            <td className={`py-2 px-3 border text-center font-semibold ${p.improvement > 0 ? 'text-green-600' : p.improvement < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                                                {p.improvement !== null ? `${p.improvement > 0 ? '+' : ''}${fmtPct(p.improvement)}` : '-'}
                                            </td>
                                            {sections && sections.map((section, idx) => {
                                                const pre = p.preParts?.[idx];
                                                const post = p.postParts?.[idx];
                                                return (
                                                    <td key={section.key} className="py-2 px-3 border text-center whitespace-nowrap">
                                                        <span className={pre ? `px-1 rounded ${pctBgClass(pre.percentage)}` : 'text-gray-400'}>{pre ? `${pre.score}/${pre.total}` : '-'}</span>
                                                        <span className="mx-1 text-gray-400">&rarr;</span>
                                                        <span className={post ? `px-1 rounded ${pctBgClass(post.percentage)}` : 'text-gray-400'}>{post ? `${post.score}/${post.total}` : '-'}</span>
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}

            {/* --- DETAILED MATRIX REPORT --- */}
            {tab === 'matrix' && (
                <>
                    {/* --- KPI DASHBOARD --- */}
                    {kpiStats && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6" id="test-report-kpi">
                            <div className="p-4 bg-white rounded-lg border shadow-sm">
                                <div className="text-sm text-gray-500 mb-1">{t('reports_views.reports.test.overall_correctness', 'Overall Correctness')}</div>
                                <div className={`text-2xl font-bold ${pctBgClass(kpiStats.overall).replace('bg-', 'text-').replace('-100', '-600')}`}>
                                    {fmtPct(kpiStats.overall)}
                                </div>
                                <div className="text-xs text-gray-400 mt-1">{t('reports_views.reports.test.across_n', 'Across {{count}} participants', { count: kpiStats.testCount })}</div>
                            </div>
                            <div className="p-4 bg-green-50 rounded-lg border border-green-100 shadow-sm">
                                <div className="text-sm text-green-700 mb-1">{t('reports_views.reports.test.most_correct', 'Most Correct Question')}</div>
                                <div className="font-semibold text-gray-800 whitespace-normal leading-relaxed" title={kpiStats.best?.text}>
                                    {kpiStats.best?.text.replace(/^\d+\.\s*/, '') || t('reports_views.reports.na', 'N/A')}
                                </div>
                                <div className="text-xs text-green-600 mt-1">
                                    {kpiStats.best ? t('reports_views.reports.test.n_correct', '{{count}} correct ({{pct}})', { count: kpiStats.best.count, pct: fmtPct(kpiStats.best.pct) }) : ''}
                                </div>
                            </div>
                            <div className="p-4 bg-red-50 rounded-lg border border-red-100 shadow-sm">
                                <div className="text-sm text-red-700 mb-1">{t('reports_views.reports.test.least_correct', 'Least Correct Question')}</div>
                                <div className="font-semibold text-gray-800 whitespace-normal leading-relaxed" title={kpiStats.worst?.text}>
                                    {kpiStats.worst?.text.replace(/^\d+\.\s*/, '') || t('reports_views.reports.na', 'N/A')}
                                </div>
                                <div className="text-xs text-red-600 mt-1">
                                    {kpiStats.worst ? t('reports_views.reports.test.n_correct', '{{count}} correct ({{pct}})', { count: kpiStats.worst.count, pct: fmtPct(kpiStats.worst.pct) }) : ''}
                                </div>
                            </div>
                            {kpiStats.partStats && kpiStats.partStats.map(part => (
                                <div key={part.key} className={`p-4 rounded-lg border-2 shadow-sm md:col-span-1 ${getReportSectionStyle(part.key).chip}`}>
                                    <div className="text-xs font-bold opacity-80">{t('reports_views.reports.test.part_correctness', 'Part {{part}} Correctness', { part: part.part })}</div>
                                    <div className="font-semibold">{part.title}</div>
                                    <div className="text-2xl font-bold mt-1">{fmtPct(part.pct)}</div>
                                </div>
                            ))}
                        </div>
                    )}

                    {groupsToRender.map(g => {
                        const parts = filteredParticipants.filter(p => p.group === g).sort((a, b) => a.name.localeCompare(b.name));
                        if (parts.length === 0) return null;

                        return (
                            <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`test-group-matrix-${g.replace(/\s+/g, '-')}`}>
                                <h3 className="text-xl font-semibold">{g} - {t('reports_views.reports.test.detail', '{{testType}} Detail', { testType: testTypeFilter === 'pre-test' ? t('reports_views.reports.pre_test', 'Pre-Test') : t('reports_views.reports.post_test', 'Post-Test') })}{isEmonc ? ` (${getEmoncModuleLabel(moduleFilter)})` : ''}</h3>
                                <div className="overflow-x-auto no-scroll-wrapper">
                                    <table className="w-full text-xs border-collapse border">
                                        <thead>
                                            <tr className="bg-gray-100 border-b">
                                                <th className="py-2 px-2 border text-start w-1/3">{t('reports_views.reports.test.question', 'Question')}</th>
                                                {parts.map(p => (
                                                    <th key={p.id} className="py-2 px-1 border text-center align-bottom" style={{ minWidth: '80px' }}>
                                                        <div className="whitespace-normal text-xs break-words">{p.name}</div>
                                                    </th>
                                                ))}
                                                <th className="py-2 px-2 border text-center w-16">{t('reports_views.reports.test.total_correct', 'Total Correct')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(sections || [{ key: 'all', questions }]).map(section => {
                                                const style = sections ? getReportSectionStyle(section.key) : null;
                                                // What is asked now, plus removed questions these participants were asked.
                                                const rows = (section.allQuestions || section.questions).filter(q => (
                                                    !q.hidden || parts.some(p => getTest(p.id, testTypeFilter)?.answers?.[q.id] !== undefined)
                                                ));
                                                const renderQuestionRow = (q) => {
                                                    let correctCountForQ = 0;
                                                    const rowCells = parts.map(p => {
                                                        const saved = getTest(p.id, testTypeFilter);
                                                        const test = saved && askedIn(q, saved.answers) ? saved : null;
                                                        const isCorrect = test?.answers?.[q.id] === q.correctAnswer;
                                                        if (isCorrect) correctCountForQ++;
                                                        
                                                        const cellClass = isCorrect ? 'bg-green-100 text-green-800' : (test ? 'bg-red-50 text-red-800' : 'bg-gray-50 text-gray-400');
                                                        const cellContent = test ? (isCorrect ? '✔' : '✘') : '-';
                                                        
                                                        return (
                                                            <td key={p.id} className={`py-1 px-1 border text-center ${cellClass}`}>
                                                                {cellContent}
                                                            </td>
                                                        );
                                                    });

                                                    return (
                                                        <tr key={q.id} className="border-b hover:bg-gray-50">
                                                            <td className="py-2 px-2 border">
                                                                {sections ? q.text : q.text.replace(/^\d+\.\s*/, '')}
                                                            </td>
                                                            {rowCells}
                                                            <td className="py-2 px-2 border text-center font-semibold">
                                                                {correctCountForQ}/{parts.length}
                                                            </td>
                                                        </tr>
                                                    );
                                                };

                                                if (!sections) return <React.Fragment key={section.key}>{rows.map(renderQuestionRow)}</React.Fragment>;

                                                return (
                                                    <React.Fragment key={section.key}>
                                                        <tr className={style.row}>
                                                            <td colSpan={parts.length + 2} className="py-2 px-3 border font-bold text-sm">
                                                                {t('reports_views.reports.test.part_header', 'PART {{part}} · {{title}} · Questions {{from}}–{{to}}', { part: section.part, title: section.title, from: section.from, to: section.to })}
                                                            </td>
                                                        </tr>
                                                        {rows.map(renderQuestionRow)}
                                                        <tr className={`${style.subtotal} border-b-2 border-gray-300`}>
                                                            <td className="py-2 px-2 border font-semibold text-right">{t('reports_views.reports.test.part_subtotal', 'Part {{part}} Subtotal ({{title}})', { part: section.part, title: section.shortTitle })}</td>
                                                            {parts.map(p => {
                                                                const test = getTest(p.id, testTypeFilter);
                                                                const sec = getTestPartScores(test, sections)?.[section.part - 1];
                                                                return (
                                                                    <td key={p.id} className={`py-2 px-1 border text-center font-semibold ${sec ? pctBgClass(sec.percentage) : ''}`}>
                                                                        {sec ? `${sec.score}/${sec.total}` : '-'}
                                                                    </td>
                                                                );
                                                            })}
                                                            <td className="border"></td>
                                                        </tr>
                                                    </React.Fragment>
                                                );
                                            })}
                                            
                                            <tr className="bg-gray-100 border-t-2 border-gray-300">
                                                <td className="py-2 px-2 border font-bold text-right">{t('reports_views.reports.test.total_per_participant', 'Total Correct (Per Participant)')}</td>
                                                {parts.map(p => {
                                                    const test = getTest(p.id, testTypeFilter);
                                                    const score = test ? test.score : '-';
                                                    const pct = test ? test.percentage : null;
                                                    return (
                                                        <td key={p.id} className={`py-2 px-1 border text-center font-bold ${pctBgClass(pct)}`}>
                                                            {score !== '-' ? `${score} (${fmtPct(pct)})` : '-'}
                                                        </td>
                                                    );
                                                })}
                                                <td className="bg-gray-200 border"></td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        );
                    })}
                </>
            )}
        </div>
    );
}

function ImnciReports({ course, participants, allObs, allCases }) {
    const { t } = useTranslation();
    const [age, setAge] = useState('GE2M_LE5Y');
    const [settingFilter, setSettingFilter] = useState('All');
    const [dayFilter, setDayFilter] = useState('All');
    const [groupFilter, setGroupFilter] = useState('All');
    const [tab, setTab] = useState('matrix');
    const [isPdfGenerating, setIsPdfGenerating] = useState(false);

    const filteredParticipants = useMemo(() => participants.filter(p => groupFilter === 'All' || p.group === groupFilter), [participants, groupFilter]);

    const filteredObs = useMemo(() => allObs.filter(o => {
        const participant = filteredParticipants.find(p => p.id === o.participant_id);
        return participant && o.courseId === course.id && o.age_group === age && (settingFilter === 'All' || o.setting === settingFilter) && (dayFilter === 'All' || o.day_of_course === Number(dayFilter));
    }), [allObs, course.id, age, settingFilter, dayFilter, filteredParticipants]);

    const filteredCases = useMemo(() => allCases.filter(c => {
        const participant = filteredParticipants.find(p => p.id === c.participant_id);
        return participant && c.courseId === course.id && c.age_group === age && (settingFilter === 'All' || c.setting === settingFilter) && (dayFilter === 'All' || c.day_of_course === Number(dayFilter));
    }), [allCases, course.id, age, settingFilter, dayFilter, filteredParticipants]);


    const caseSummaryByGroup = useMemo(() => {
        const g = {}; const pmap = new Map(); participants.forEach(p => pmap.set(p.id, p));
        for (const c of filteredCases) { const p = pmap.get(c.participant_id || ''); if (!p) continue; const k = p.group; g[k] ??= {}; g[k][p.id] ??= { name: p.name, inp_seen: 0, inp_correct: 0, op_seen: 0, op_correct: 0 }; const t = g[k][p.id]; if (c.setting === 'IPD') { t.inp_seen++; if (c.allCorrect) t.inp_correct++; } else { t.op_seen++; if (c.allCorrect) t.op_correct++; } }
        return g;
    }, [filteredCases, participants]);

    const classSummaryByGroup = useMemo(() => {
        const g = {}; const pmap = new Map(); participants.forEach(p => pmap.set(p.id, p));
        for (const o of filteredObs) { const p = pmap.get(o.participant_id || ''); if (!p) continue; const k = p.group; g[k] ??= {}; g[k][p.id] ??= { name: p.name, inp_total: 0, inp_correct: 0, op_total: 0, op_correct: 0 }; const t = g[k][p.id]; if (o.setting === 'IPD') { t.inp_total++; if (o.item_correct === 1) t.inp_correct++; } else { t.op_total++; if (o.item_correct === 1) t.op_correct++; } }
        return g;
    }, [filteredObs, participants]);

    const handleExportPdf = async (quality = 'print') => {
        setIsPdfGenerating(true);
        const profile = qualityProfiles[quality] || qualityProfiles.print;
        const doc = new jsPDF('portrait', 'mm', 'a4');
        const reportName = `IMCI_${tab}_Report${profile.fileSuffix}.pdf`;
        const margin = 15; 
        const canvasOptions = { scale: profile.scale, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' };
        const headerEl = document.getElementById('imnci-report-header'); 

        try {
            if (!headerEl) throw new Error("Report header not found");
            headerEl.style.display = 'flex'; 
            const headerCanvas = await html2canvas(headerEl, canvasOptions);
            headerEl.style.display = 'none';

            const groupElements = [];
            groupsToRender.forEach(g => {
                const id = `group-${tab}-${g.replace(/\s+/g, '-')}`;
                const el = document.getElementById(id);
                if (el) groupElements.push(el);
            });
            
            if (groupElements.length === 0) { notify(t('reports_views.reports.no_data_export', 'No data to export.'), "error"); setIsPdfGenerating(false); return; }

            for (let i = 0; i < groupElements.length; i++) {
                const el = groupElements[i];
                if (i > 0) doc.addPage();
                
                const scrollWrappers = el.getElementsByClassName('no-scroll-wrapper');
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = 'visible'; scrollWrappers[j].style.maxHeight = 'none'; }

                const groupCanvas = await html2canvas(el, canvasOptions);

                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = ''; scrollWrappers[j].style.maxHeight = ''; }
                
                addCanvasToPdfOnePage(doc, headerCanvas, groupCanvas, profile, margin);
            }

            await saveJsPdfDoc(doc, reportName, (msg) => notify(msg, 'success'), (msg) => notify(msg, 'error'), t);

        } catch (e) {
            console.error("Error generating PDF:", e);
            notify(t('reports_views.reports.pdf_save_failed', 'Failed to save PDF: {{error}}', { error: e.message || t('reports_views.reports.unknown_error', 'Unknown error') }), 'error');
        } finally {
            if (headerEl) headerEl.style.display = 'none';
            const allScrollWrappers = document.getElementsByClassName('no-scroll-wrapper');
            for (let j = 0; j < allScrollWrappers.length; j++) { allScrollWrappers[j].style.overflow = ''; allScrollWrappers[j].style.maxHeight = ''; }
            setIsPdfGenerating(false);
        }
    };

    const handlePrint = () => { window.print(); };
    const groupsToRender = groupFilter === 'All' ? ['Group A', 'Group B', 'Group C', 'Group D'] : [groupFilter];

    return (
        <div className="mt-6 printable-area" id="imnci-report-container">
            <div className="report-header mb-4 px-1" id="imnci-report-header">
                <h2 className="text-2xl font-bold">{t('reports_views.reports.title', 'Individual Participant Report')}</h2>
                <h3 className="text-lg text-gray-700">{courseLocationText(course, ' / ')}</h3>
                <h4 className="text-md text-gray-600">{t('reports_views.reports.imnci.age_group_label', 'Age Group: {{age}}', { age: age === 'LT2M' ? t('reports_views.reports.imnci.age_0_2', '0-2 months') : t('reports_views.reports.imnci.age_2_59', '2-59 months') })}</h4>
            </div>

            <div className="flex flex-wrap gap-3 mb-4 print-hide"><Button variant={tab === 'case' ? 'primary' : 'secondary'} onClick={() => setTab('case')}>{t('reports_views.reports.tabs.case_summary', 'Case Summary')}</Button><Button variant={tab === 'class' ? 'primary' : 'secondary'} onClick={() => setTab('class')}>{t('reports_views.reports.tabs.class_summary', 'Classification Summary')}</Button><Button variant={tab === 'matrix' ? 'primary' : 'secondary'} onClick={() => setTab('matrix')}>{t('reports_views.reports.tabs.detailed_report', 'Detailed Report')}</Button></div>
            <div className="flex flex-wrap gap-4 items-center justify-between p-4 bg-gray-50 rounded-md mb-6 pdf-hide print-hide">
                <div className="flex flex-wrap gap-4 items-center">
                    <FormGroup label={t('reports_views.reports.filters.age_group', 'Age group')}><Select value={age} onChange={(e) => setAge(e.target.value)}><option value="LT2M">{t('reports_views.reports.imnci.age_0_2', '0-2 months')}</option><option value="GE2M_LE5Y">{t('reports_views.reports.imnci.age_2_59', '2-59 months')}</option></Select></FormGroup>
                    <FormGroup label={t('reports_views.reports.filters.setting', 'Setting')}><Select value={settingFilter} onChange={(e) => setSettingFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all', 'All')}</option><option value="OPD">{t('reports_views.reports.filters.opd', 'Out-patient')}</option><option value="IPD">{t('reports_views.reports.filters.ipd', 'In-patient')}</option></Select></FormGroup>
                    <FormGroup label={t('reports_views.reports.filters.day_of_training', 'Day of Training')}><Select value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_days', 'All Days')}</option>{[1, 2, 3, 4, 5, 6, 7].map(d => <option key={d} value={d}>{t('reports_views.reports.filters.day', 'Day {{day}}', { day: d })}</option>)}</Select></FormGroup>
                    <FormGroup label={t('reports_views.reports.filters.group', 'Group')}><Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_groups', 'All Groups')}</option><option value="Group A">{t('reports_views.reports.groups.a', 'Group A')}</option><option value="Group B">{t('reports_views.reports.groups.b', 'Group B')}</option><option value="Group C">{t('reports_views.reports.groups.c', 'Group C')}</option><option value="Group D">{t('reports_views.reports.groups.d', 'Group D')}</option></Select></FormGroup>
                </div>
                <div className="flex items-center gap-2">
                    {isPdfGenerating && <Spinner />}
                    <Button onClick={handlePrint} variant="secondary" disabled={isPdfGenerating}><PrintIcon /> {t('reports_views.reports.buttons.print', 'Print')}</Button>
                    <Button onClick={() => handleExportPdf('print')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_print', 'Export for Print')}</Button>
                    <Button onClick={() => handleExportPdf('screen')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_share', 'Export for Sharing')}</Button>
                </div>
            </div>

            {tab !== 'matrix' && groupsToRender.map(g => {
                const data = (tab === 'case' ? caseSummaryByGroup : classSummaryByGroup)[g] || {};
                const ids = Object.keys(data); if (ids.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="overflow-x-auto no-scroll-wrapper"><table className="min-w-full text-sm"><thead>{tab === 'case' ? (<tr className="text-start border-b"><th className="py-2 pr-4">{t('reports_views.reports.table.participant', 'Participant')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.ipd_cases', 'IPD Cases')}</th><th className="py-2 pr-4">% IPD</th><th className="py-2 pr-4">{t('reports_views.reports.table.opd_cases', 'OPD Cases')}</th><th className="py-2 pr-4">% OPD</th><th className="py-2 pr-4">{t('reports_views.reports.table.total', 'Total')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.pct_overall', '% Overall')}</th></tr>) : (<tr className="text-start border-b"><th className="py-2 pr-4">{t('reports_views.reports.table.participant', 'Participant')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.ipd_class', 'IPD Class.')}</th><th className="py-2 pr-4">% IPD</th><th className="py-2 pr-4">{t('reports_views.reports.table.opd_class', 'OPD Class.')}</th><th className="py-2 pr-4">% OPD</th><th className="py-2 pr-4">{t('reports_views.reports.table.total', 'Total')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.pct_overall', '% Overall')}</th></tr>)}</thead><tbody>{ids.map(id => { const r = data[id]; const inSeen = tab === 'case' ? r.inp_seen : r.inp_total; const inCor = r.inp_correct; const outSeen = tab === 'case' ? r.op_seen : r.op_total; const outCor = r.op_correct; const pctIn = calcPct(inCor, inSeen), pctOut = calcPct(outCor, outSeen), pctAll = calcPct(inCor + outCor, inSeen + outSeen); return (<tr key={id} className="border-b"><td className="py-2 pr-4">{r.name}</td><td className="py-2 pr-4">{inSeen}</td><td className={`py-2 pr-4 ${pctBgClass(pctIn)}`}>{fmtPct(pctIn)}</td><td className="py-2 pr-4">{outSeen}</td><td className={`py-2 pr-4 ${pctBgClass(pctOut)}`}>{fmtPct(pctOut)}</td><td className="py-2 pr-4">{inSeen + outSeen}</td><td className={`py-2 pr-4 ${pctBgClass(pctAll)}`}>{fmtPct(pctAll)}</td></tr>); })}</tbody></table></div>
                    </div>
                );
            })}

            {tab === 'matrix' && groupsToRender.map(g => {
                const parts = participants.filter(p => p.group === g).sort((a, b) => a.name.localeCompare(b.name));
                if (parts.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="no-scroll-wrapper">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="text-start border-b bg-gray-50 sticky top-0">
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.classification', 'Classification')}</th>
                                        {parts.map(p => <th key={p.id} className="py-2 px-1 text-center">{p.name}</th>)}
                                    </tr>
                                </thead>
                                <tbody>
                                    {groupsToReport(monitoringList(`obs_IMNCI_${age}`), filteredObs).map(domain => (
                                        <React.Fragment key={domain.key}>
                                            <tr className="border-b">
                                                <td colSpan={parts.length + 1} className="py-2 px-2 font-semibold bg-gray-100">{domain.label}</td>
                                            </tr>
                                            {domain.items.map(item => {
                                                const participantCells = parts.map(p => {
                                                    const allObsForSkill = filteredObs.filter(o => o.participant_id === p.id && o.item_recorded === item.key);
                                                    if (allObsForSkill.length === 0) return <td key={p.id} className="py-2 pr-4 text-center">{t('reports_views.reports.na', 'N/A')}</td>;
                                                    const correctCount = allObsForSkill.filter(o => o.item_correct === 1).length;
                                                    const totalCount = allObsForSkill.length;
                                                    const percentage = calcPct(correctCount, totalCount);
                                                    return <td key={p.id} className={`py-2 pr-4 text-center ${pctBgClass(percentage)}`}>{`${correctCount} (${fmtPct(percentage)})`}</td>;
                                                });
                                                return <tr key={item.key} className="border-b"><td className="py-2 pl-4">{item.label}</td>{participantCells}</tr>;
                                            })}
                                        </React.Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function EtatReports({ course, participants, allObs, allCases }) {
    const { t } = useTranslation();
    const [tab, setTab] = useState('matrix');
    const [dayFilter, setDayFilter] = useState('All');
    const [groupFilter, setGroupFilter] = useState('All');
    const [isPdfGenerating, setIsPdfGenerating] = useState(false);

    const filteredParticipants = useMemo(() => participants.filter(p => groupFilter === 'All' || p.group === groupFilter), [participants, groupFilter]);

    const filteredCases = useMemo(() => allCases.filter(c => {
        const participant = filteredParticipants.find(p => p.id === c.participant_id);
        return participant && (dayFilter === 'All' || c.day_of_course === Number(dayFilter));
    }), [allCases, dayFilter, filteredParticipants]);

    const filteredObs = useMemo(() => allObs.filter(o => {
        const participant = filteredParticipants.find(p => p.id === o.participant_id);
        return participant && (dayFilter === 'All' || o.day_of_course === Number(dayFilter));
    }), [allObs, dayFilter, filteredParticipants]);

    const caseSummaryByGroup = useMemo(() => {
        const g = {}; const pmap = new Map(); participants.forEach(p => pmap.set(p.id, p));
        for (const c of filteredCases) { const p = pmap.get(c.participant_id || ''); if (!p) continue; const k = p.group; g[k] ??= {}; g[k][p.id] ??= { name: p.name, total_cases: 0, correct_cases: 0 }; const t = g[k][p.id]; t.total_cases++; if (c.allCorrect) t.correct_cases++; }
        return g;
    }, [filteredCases, participants]);

    const classSummaryByGroup = useMemo(() => {
        const g = {};
        const pmap = new Map(participants.map(p => [p.id, p]));
        for (const o of filteredObs) {
            const p = pmap.get(o.participant_id || '');
            if (!p) continue;
            const k = p.group;
            g[k] ??= {};
            g[k][p.id] ??= { name: p.name, total_obs: 0, correct_obs: 0 };
            const t = g[k][p.id];
            t.total_obs++;
            if (o.item_correct === 1) {
                t.correct_obs++;
            }
        }
        return g;
    }, [filteredObs, participants]);

    const handleExportPdf = async (quality = 'print') => {
        setIsPdfGenerating(true);
        const profile = qualityProfiles[quality] || qualityProfiles.print;
        const doc = new jsPDF('portrait', 'mm', 'a4');
        const reportName = `ETAT_${tab}_Report${profile.fileSuffix}.pdf`;
        const margin = 15;
        const canvasOptions = { scale: profile.scale, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' };
        const headerEl = document.getElementById('etat-report-header');

        try {
            if (!headerEl) throw new Error("Report header not found");
            headerEl.style.display = 'flex';
            const headerCanvas = await html2canvas(headerEl, canvasOptions);
            headerEl.style.display = 'none';

            const groupElements = [];
            groupsToRender.forEach(g => {
                const id = `group-${tab}-${g.replace(/\s+/g, '-')}`;
                const el = document.getElementById(id);
                if (el) groupElements.push(el);
            });
            
            if (groupElements.length === 0) { notify(t('reports_views.reports.no_data_export', 'No data to export.'), "error"); setIsPdfGenerating(false); return; }

            for (let i = 0; i < groupElements.length; i++) {
                const el = groupElements[i];
                if (i > 0) doc.addPage();
                const scrollWrappers = el.getElementsByClassName('no-scroll-wrapper');
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = 'visible'; scrollWrappers[j].style.maxHeight = 'none'; }
                const groupCanvas = await html2canvas(el, canvasOptions);
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = ''; scrollWrappers[j].style.maxHeight = ''; }
                addCanvasToPdfOnePage(doc, headerCanvas, groupCanvas, profile, margin);
            }

            await saveJsPdfDoc(doc, reportName, (msg) => notify(msg, 'success'), (msg) => notify(msg, 'error'), t);

        } catch (e) {
            console.error("Error generating PDF:", e);
            notify(t('reports_views.reports.pdf_save_failed', 'Failed to save PDF: {{error}}', { error: e.message || t('reports_views.reports.unknown_error', 'Unknown error') }), 'error');
        } finally {
            if (headerEl) headerEl.style.display = 'none';
            const allScrollWrappers = document.getElementsByClassName('no-scroll-wrapper');
            for (let j = 0; j < allScrollWrappers.length; j++) { allScrollWrappers[j].style.overflow = ''; allScrollWrappers[j].style.maxHeight = ''; }
            setIsPdfGenerating(false);
        }
    };

    const handlePrint = () => { window.print(); };
    const groupsToRender = groupFilter === 'All' ? ['Group A', 'Group B', 'Group C', 'Group D'] : [groupFilter];

    return (
        <div className="mt-6 printable-area" id="etat-report-container">
            <div className="report-header mb-4 px-1" id="etat-report-header">
                <h2 className="text-2xl font-bold">{t('reports_views.reports.title', 'Individual Participant Report')}</h2>
                <h3 className="text-lg text-gray-700">{courseLocationText(course, ' / ')}</h3>
            </div>

            <div className="flex flex-wrap gap-3 mb-4 print-hide"><Button variant={tab === 'case' ? 'primary' : 'secondary'} onClick={() => setTab('case')}>{t('reports_views.reports.tabs.case_summary', 'Case Summary')}</Button><Button variant={tab === 'class' ? 'primary' : 'secondary'} onClick={() => setTab('class')}>{t('reports_views.reports.tabs.class_summary', 'Classification Summary')}</Button><Button variant={tab === 'matrix' ? 'primary' : 'secondary'} onClick={() => setTab('matrix')}>{t('reports_views.reports.tabs.detailed_report', 'Detailed Report')}</Button></div>

            <div className="flex flex-wrap gap-4 items-center justify-between p-4 bg-gray-50 rounded-md mb-6 pdf-hide print-hide">
                <div className="flex gap-4 items-center">
                    <FormGroup label={t('reports_views.reports.filters.day_of_training', 'Day of Training')}><Select value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_days', 'All Days')}</option>{[1, 2, 3, 4, 5, 6, 7].map(d => <option key={d} value={d}>{t('reports_views.reports.filters.day', 'Day {{day}}', { day: d })}</option>)}</Select></FormGroup>
                    <FormGroup label={t('reports_views.reports.filters.group', 'Group')}><Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_groups', 'All Groups')}</option><option value="Group A">{t('reports_views.reports.groups.a', 'Group A')}</option><option value="Group B">{t('reports_views.reports.groups.b', 'Group B')}</option><option value="Group C">{t('reports_views.reports.groups.c', 'Group C')}</option><option value="Group D">{t('reports_views.reports.groups.d', 'Group D')}</option></Select></FormGroup>
                </div>
                <div className="flex items-center gap-2">
                    {isPdfGenerating && <Spinner />}
                    <Button onClick={handlePrint} variant="secondary" disabled={isPdfGenerating}><PrintIcon /> {t('reports_views.reports.buttons.print', 'Print')}</Button>
                    <Button onClick={() => handleExportPdf('print')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_print', 'Export for Print')}</Button>
                    <Button onClick={() => handleExportPdf('screen')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_share', 'Export for Sharing')}</Button>
                </div>
            </div>

            {tab === 'case' && groupsToRender.map(g => {
                const data = caseSummaryByGroup[g] || {}; const ids = Object.keys(data); if (ids.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="overflow-x-auto no-scroll-wrapper"><table className="min-w-full text-sm"><thead><tr className="text-start border-b"><th className="py-2 pr-4">{t('reports_views.reports.table.participant', 'Participant')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.total_cases', 'Total Cases')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.correct_cases', 'Correct Cases')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.pct_correct_cases', '% Correct Cases')}</th></tr></thead><tbody>{ids.map(id => { const r = data[id]; const pct = calcPct(r.correct_cases, r.total_cases); return (<tr key={id} className="border-b"><td className="py-2 pr-4">{r.name}</td><td className="py-2 pr-4">{r.total_cases}</td><td className="py-2 pr-4">{r.correct_cases}</td><td className={`py-2 pr-4 ${pctBgClass(pct)}`}>{fmtPct(pct)}</td></tr>); })}</tbody></table></div>
                    </div>
                );
            })}

            {tab === 'class' && groupsToRender.map(g => {
                const data = classSummaryByGroup[g] || {};
                const ids = Object.keys(data);
                if (ids.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="overflow-x-auto no-scroll-wrapper">
                            <table className="min-w-full text-sm">
                                <thead>
                                    <tr className="text-start border-b">
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.participant', 'Participant')}</th>
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.total_class', 'Total Class.')}</th>
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.correct_class', 'Correct Class.')}</th>
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.pct_correct_class', '% Correct Class.')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {ids.map(id => {
                                        const r = data[id];
                                        const pct = calcPct(r.correct_obs, r.total_obs);
                                        return (
                                            <tr key={id} className="border-b">
                                                <td className="py-2 pr-4">{r.name}</td>
                                                <td className="py-2 pr-4">{r.total_obs}</td>
                                                <td className="py-2 pr-4">{r.correct_obs}</td>
                                                <td className={`py-2 pr-4 ${pctBgClass(pct)}`}>{fmtPct(pct)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}

            {tab === 'matrix' && groupsToRender.map(g => {
                const parts = participants.filter(p => p.group === g).sort((a, b) => a.name.localeCompare(b.name));
                if (parts.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="no-scroll-wrapper">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="text-start border-b bg-gray-50 sticky top-0">
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.skill', 'Skill')}</th>
                                        {parts.map(p => <th key={p.id} className="py-2 px-1 text-center">{p.name}</th>)}
                                    </tr>
                                </thead>
                                <tbody>
                                    {groupsToReport(monitoringList('obs_ETAT'), filteredObs).map(domain => (
                                        <React.Fragment key={domain.key}>
                                            <tr className="border-b">
                                                <td colSpan={parts.length + 1} className="py-2 px-2 font-semibold bg-gray-100">{domain.label}</td>
                                            </tr>
                                            {domain.items.map(skill => {
                                                const participantCells = parts.map(p => {
                                                    const allObsForSkill = filteredObs.filter(o => o.participant_id === p.id && o.item_recorded === skill.key);
                                                    if (allObsForSkill.length === 0) return <td key={p.id} className="py-2 pr-4 text-center">{t('reports_views.reports.na', 'N/A')}</td>;
                                                    const correctCount = allObsForSkill.filter(o => o.item_correct === 1).length;
                                                    const totalCount = allObsForSkill.length;
                                                    const percentage = calcPct(correctCount, totalCount);
                                                    return <td key={p.id} className={`py-2 pr-4 text-center ${pctBgClass(percentage)}`}>{`${correctCount} (${fmtPct(percentage)})`}</td>;
                                                });
                                                return <tr key={skill.key} className="border-b"><td className="py-2 pl-4">{skill.label}</td>{participantCells}</tr>;
                                            })}
                                        </React.Fragment>
                                    ))}
                            </tbody>
                        </table></div>
                    </div>
                );
            })}
        </div>
    );
}

function IccmReports({ course, participants, allObs, allCases }) {
    const { t } = useTranslation();
    const [tab, setTab] = useState('matrix');
    const [dayFilter, setDayFilter] = useState('All');
    const [groupFilter, setGroupFilter] = useState('All');
    const [isPdfGenerating, setIsPdfGenerating] = useState(false);

    const filteredParticipants = useMemo(() => participants.filter(p => groupFilter === 'All' || p.group === groupFilter), [participants, groupFilter]);

    const filteredCases = useMemo(() => allCases.filter(c => {
        const participant = filteredParticipants.find(p => p.id === c.participant_id);
        return participant && (dayFilter === 'All' || c.day_of_course === Number(dayFilter));
    }), [allCases, dayFilter, filteredParticipants]);

    const filteredObs = useMemo(() => allObs.filter(o => {
        const participant = filteredParticipants.find(p => p.id === o.participant_id);
        return participant && (dayFilter === 'All' || o.day_of_course === Number(dayFilter));
    }), [allObs, dayFilter, filteredParticipants]);

    const caseSummaryByGroup = useMemo(() => {
        const g = {}; const pmap = new Map(); participants.forEach(p => pmap.set(p.id, p));
        for (const c of filteredCases) { const p = pmap.get(c.participant_id || ''); if (!p) continue; const k = p.group; g[k] ??= {}; g[k][p.id] ??= { name: p.name, total_cases: 0, correct_cases: 0 }; const t = g[k][p.id]; t.total_cases++; if (c.allCorrect) t.correct_cases++; }
        return g;
    }, [filteredCases, participants]);

    const classSummaryByGroup = useMemo(() => {
        const g = {};
        const pmap = new Map(participants.map(p => [p.id, p]));
        for (const o of filteredObs) {
            const p = pmap.get(o.participant_id || '');
            if (!p) continue;
            const k = p.group;
            g[k] ??= {};
            g[k][p.id] ??= { name: p.name, total_obs: 0, correct_obs: 0 };
            const t = g[k][p.id];
            t.total_obs++;
            if (o.item_correct === 1) {
                t.correct_obs++;
            }
        }
        return g;
    }, [filteredObs, participants]);

    const handleExportPdf = async (quality = 'print') => {
        setIsPdfGenerating(true);
        const profile = qualityProfiles[quality] || qualityProfiles.print;
        const doc = new jsPDF('portrait', 'mm', 'a4');
        const reportPrefix = course.course_type === 'Comprehensive Package For Community Midwives' ? 'CPCM' : 'ICCM';
        const reportName = `${reportPrefix}_${tab}_Report${profile.fileSuffix}.pdf`;
        const margin = 15; 
        const canvasOptions = { scale: profile.scale, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' };
        
        const headerEl = document.getElementById('iccm-report-header'); 

        try {
            if (!headerEl) throw new Error("Report header not found");
            headerEl.style.display = 'flex'; 
            const headerCanvas = await html2canvas(headerEl, canvasOptions);
            headerEl.style.display = 'none';

            const groupElements = [];
            groupsToRender.forEach(g => {
                const id = `group-${tab}-${g.replace(/\s+/g, '-')}`;
                const el = document.getElementById(id);
                if (el) groupElements.push(el);
            });
            
            if (groupElements.length === 0) { notify(t('reports_views.reports.no_data_export', 'No data to export.'), "error"); setIsPdfGenerating(false); return; }

            for (let i = 0; i < groupElements.length; i++) {
                const el = groupElements[i];
                if (i > 0) doc.addPage();
                const scrollWrappers = el.getElementsByClassName('no-scroll-wrapper');
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = 'visible'; scrollWrappers[j].style.maxHeight = 'none'; }
                const groupCanvas = await html2canvas(el, canvasOptions);
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = ''; scrollWrappers[j].style.maxHeight = ''; }
                addCanvasToPdfOnePage(doc, headerCanvas, groupCanvas, profile, margin);
            }

            await saveJsPdfDoc(doc, reportName, (msg) => notify(msg, 'success'), (msg) => notify(msg, 'error'), t);

        } catch (e) {
            console.error("Error generating PDF:", e);
            notify(t('reports_views.reports.pdf_save_failed', 'Failed to save PDF: {{error}}', { error: e.message || t('reports_views.reports.unknown_error', 'Unknown error') }), 'error');
        } finally {
            if (headerEl) headerEl.style.display = 'none';
            const allScrollWrappers = document.getElementsByClassName('no-scroll-wrapper');
            for (let j = 0; j < allScrollWrappers.length; j++) { allScrollWrappers[j].style.overflow = ''; allScrollWrappers[j].style.maxHeight = ''; }
            setIsPdfGenerating(false);
        }
    };

    const handlePrint = () => { window.print(); };
    const groupsToRender = groupFilter === 'All' ? ['Group A', 'Group B', 'Group C', 'Group D'] : [groupFilter];

    return (
        <div className="mt-6 printable-area" id="iccm-report-container">
            <div className="report-header mb-4 px-1" id="iccm-report-header">
                <h2 className="text-2xl font-bold">{t('reports_views.reports.title', 'Individual Participant Report')}</h2>
                <h3 className="text-lg text-gray-700">{courseLocationText(course, ' / ')}</h3>
            </div>

            <div className="flex flex-wrap gap-3 mb-4 print-hide"><Button variant={tab === 'case' ? 'primary' : 'secondary'} onClick={() => setTab('case')}>{t('reports_views.reports.tabs.case_summary', 'Case Summary')}</Button><Button variant={tab === 'class' ? 'primary' : 'secondary'} onClick={() => setTab('class')}>{t('reports_views.reports.tabs.class_summary', 'Classification Summary')}</Button><Button variant={tab === 'matrix' ? 'primary' : 'secondary'} onClick={() => setTab('matrix')}>{t('reports_views.reports.tabs.detailed_report', 'Detailed Report')}</Button></div>

            <div className="flex flex-wrap gap-4 items-center justify-between p-4 bg-gray-50 rounded-md mb-6 pdf-hide print-hide">
                <div className="flex gap-4 items-center">
                    <FormGroup label={t('reports_views.reports.filters.day_of_training', 'Day of Training')}><Select value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_days', 'All Days')}</option>{[1, 2, 3, 4, 5, 6, 7].map(d => <option key={d} value={d}>{t('reports_views.reports.filters.day', 'Day {{day}}', { day: d })}</option>)}</Select></FormGroup>
                    <FormGroup label={t('reports_views.reports.filters.group', 'Group')}><Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_groups', 'All Groups')}</option><option value="Group A">{t('reports_views.reports.groups.a', 'Group A')}</option><option value="Group B">{t('reports_views.reports.groups.b', 'Group B')}</option><option value="Group C">{t('reports_views.reports.groups.c', 'Group C')}</option><option value="Group D">{t('reports_views.reports.groups.d', 'Group D')}</option></Select></FormGroup>
                </div>
                <div className="flex items-center gap-2">
                    {isPdfGenerating && <Spinner />}
                    <Button onClick={handlePrint} variant="secondary" disabled={isPdfGenerating}><PrintIcon /> {t('reports_views.reports.buttons.print', 'Print')}</Button>
                    <Button onClick={() => handleExportPdf('print')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_print', 'Export for Print')}</Button>
                    <Button onClick={() => handleExportPdf('screen')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_share', 'Export for Sharing')}</Button>
                </div>
            </div>

            {tab === 'case' && groupsToRender.map(g => {
                const data = caseSummaryByGroup[g] || {}; const ids = Object.keys(data); if (ids.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="overflow-x-auto no-scroll-wrapper"><table className="min-w-full text-sm"><thead><tr className="text-start border-b"><th className="py-2 pr-4">{t('reports_views.reports.table.participant', 'Participant')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.total_cases', 'Total Cases')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.correct_cases', 'Correct Cases')}</th><th className="py-2 pr-4">{t('reports_views.reports.table.pct_correct_cases', '% Correct Cases')}</th></tr></thead><tbody>{ids.map(id => { const r = data[id]; const pct = calcPct(r.correct_cases, r.total_cases); return (<tr key={id} className="border-b"><td className="py-2 pr-4">{r.name}</td><td className="py-2 pr-4">{r.total_cases}</td><td className="py-2 pr-4">{r.correct_cases}</td><td className={`py-2 pr-4 ${pctBgClass(pct)}`}>{fmtPct(pct)}</td></tr>); })}</tbody></table></div>
                    </div>
                );
            })}

            {tab === 'class' && groupsToRender.map(g => {
                const data = classSummaryByGroup[g] || {};
                const ids = Object.keys(data);
                if (ids.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="overflow-x-auto no-scroll-wrapper">
                            <table className="min-w-full text-sm">
                                <thead>
                                    <tr className="text-start border-b">
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.participant', 'Participant')}</th>
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.total_class', 'Total Class.')}</th>
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.correct_class', 'Correct Class.')}</th>
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.pct_correct_class', '% Correct Class.')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {ids.map(id => {
                                        const r = data[id];
                                        const pct = calcPct(r.correct_obs, r.total_obs);
                                        return (
                                            <tr key={id} className="border-b">
                                                <td className="py-2 pr-4">{r.name}</td>
                                                <td className="py-2 pr-4">{r.total_obs}</td>
                                                <td className="py-2 pr-4">{r.correct_obs}</td>
                                                <td className={`py-2 pr-4 ${pctBgClass(pct)}`}>{fmtPct(pct)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}

            {tab === 'matrix' && groupsToRender.map(g => {
                const parts = participants.filter(p => p.group === g).sort((a, b) => a.name.localeCompare(b.name));
                if (parts.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="no-scroll-wrapper">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="text-start border-b bg-gray-50 sticky top-0">
                                        <th className="py-2 pr-4">{t('reports_views.reports.table.skill', 'Skill')}</th>
                                        {parts.map(p => <th key={p.id} className="py-2 px-1 text-center">{p.name}</th>)}
                                    </tr>
                                </thead>
                                <tbody>
                                    {groupsToReport(monitoringList('obs_ICCM'), filteredObs).map(domain => (
                                        <React.Fragment key={domain.key}>
                                            <tr className="border-b">
                                                <td colSpan={parts.length + 1} className="py-2 px-2 font-semibold bg-gray-100">{domain.label}</td>
                                            </tr>
                                            {domain.items.map(skill => {
                                                const participantCells = parts.map(p => {
                                                    const allObsForSkill = filteredObs.filter(o => o.participant_id === p.id && o.item_recorded === skill.key);
                                                    if (allObsForSkill.length === 0) return <td key={p.id} className="py-2 pr-4 text-center">{t('reports_views.reports.na', 'N/A')}</td>;
                                                    const correctCount = allObsForSkill.filter(o => o.item_correct === 1).length;
                                                    const totalCount = allObsForSkill.length;
                                                    const percentage = calcPct(correctCount, totalCount);
                                                    return <td key={p.id} className={`py-2 pr-4 text-center ${pctBgClass(percentage)}`}>{`${correctCount} (${fmtPct(percentage)})`}</td>;
                                                });
                                                return <tr key={skill.key} className="border-b"><td className="py-2 pl-4">{skill.label}</td>{participantCells}</tr>;
                                            })}
                                        </React.Fragment>
                                    ))}
                            </tbody>
                        </table></div>
                    </div>
                );
            })}
        </div>
    );
}

function EencReports({ course, participants, allObs, allCases }) {
    const { t } = useTranslation();
    const [tab, setTab] = useState('summary');
    const [scenarioFilter, setScenarioFilter] = useState('All');
    const [dayFilter, setDayFilter] = useState('All');
    const [groupFilter, setGroupFilter] = useState('All');
    const [isPdfGenerating, setIsPdfGenerating] = useState(false);

    const filteredParticipants = useMemo(() => participants.filter(p => groupFilter === 'All' || p.group === groupFilter), [participants, groupFilter]);

    const filteredCases = useMemo(() => allCases.filter(c => {
        const participant = filteredParticipants.find(p => p.id === c.participant_id);
        return participant && c.courseId === course.id && c.age_group.startsWith('EENC_') && (dayFilter === 'All' || c.day_of_course === Number(dayFilter));
    }), [allCases, course.id, dayFilter, filteredParticipants]);

    const filteredObs = useMemo(() => allObs.filter(o => {
        const participant = filteredParticipants.find(p => p.id === o.participant_id);
        return participant && (dayFilter === 'All' || o.day_of_course === Number(dayFilter));
    }), [allObs, dayFilter, filteredParticipants]);

    const scoreSummaryByGroup = useMemo(() => {
        const g = {};
        const pmap = new Map(participants.map(p => [p.id, p]));

        participants.forEach(p => {
            const groupKey = p.group;
            g[groupKey] ??= {};
            g[groupKey][p.id] = {
                name: p.name,
                total_cases: 0, total_score: 0, total_max_score: 0,
                breathing_cases: 0, breathing_score: 0, breathing_max_score: 0,
                not_breathing_cases: 0, not_breathing_score: 0, not_breathing_max_score: 0
            };
        });

        for (const c of filteredCases) {
            const p = pmap.get(c.participant_id || '');
            if (!p) continue;

            const t = g[p.group][p.id];
            const caseObs = filteredObs.filter(o => o.caseId === c.id);
            const isBreathing = c.age_group === 'EENC_breathing';
            const maxScore = caseObs.length * 2; 
            const currentScore = caseObs.reduce((sum, obs) => sum + obs.item_correct, 0);

            t.total_cases++;
            t.total_score += currentScore;
            t.total_max_score += maxScore;

            if (isBreathing) {
                t.breathing_cases++;
                t.breathing_score += currentScore;
                t.breathing_max_score += maxScore;
            } else {
                t.not_breathing_cases++;
                t.not_breathing_score += currentScore;
                t.not_breathing_max_score += maxScore;
            }
        }
        return g;
    }, [filteredCases, filteredObs, participants]);

    const handleExportPdf = async (quality = 'print') => {
        setIsPdfGenerating(true);
        const profile = qualityProfiles[quality] || qualityProfiles.print;
        const doc = new jsPDF('portrait', 'mm', 'a4');
        const reportName = `EENC_${tab}_Report${profile.fileSuffix}.pdf`;
        const margin = 15; 
        const canvasOptions = { scale: profile.scale, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' };
        const headerEl = document.getElementById('eenc-report-header'); 
        
        try {
            if (!headerEl) throw new Error("Report header not found");
            headerEl.style.display = 'flex'; 
            const headerCanvas = await html2canvas(headerEl, canvasOptions);
            headerEl.style.display = 'none';

            const groupElements = [];
            groupsToRender.forEach(g => {
                const id = `group-${tab}-${g.replace(/\s+/g, '-')}`;
                const el = document.getElementById(id);
                if (el) groupElements.push(el);
            });
            
            if (groupElements.length === 0) { notify(t('reports_views.reports.no_data_export', 'No data to export.'), "error"); setIsPdfGenerating(false); return; }

            for (let i = 0; i < groupElements.length; i++) {
                const el = groupElements[i];
                if (i > 0) doc.addPage();
                const scrollWrappers = el.getElementsByClassName('no-scroll-wrapper');
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = 'visible'; scrollWrappers[j].style.maxHeight = 'none'; }
                const groupCanvas = await html2canvas(el, canvasOptions);
                for (let j = 0; j < scrollWrappers.length; j++) { scrollWrappers[j].style.overflow = ''; scrollWrappers[j].style.maxHeight = ''; }
                addCanvasToPdfOnePage(doc, headerCanvas, groupCanvas, profile, margin);
            }

            await saveJsPdfDoc(doc, reportName, (msg) => notify(msg, 'success'), (msg) => notify(msg, 'error'), t);

        } catch (e) {
            console.error("Error generating PDF:", e);
            notify(t('reports_views.reports.pdf_save_failed', 'Failed to save PDF: {{error}}', { error: e.message || t('reports_views.reports.unknown_error', 'Unknown error') }), 'error');
        } finally {
            if (headerEl) headerEl.style.display = 'none';
            const allScrollWrappers = document.getElementsByClassName('no-scroll-wrapper');
            for (let j = 0; j < allScrollWrappers.length; j++) { allScrollWrappers[j].style.overflow = ''; allScrollWrappers[j].style.maxHeight = ''; }
            setIsPdfGenerating(false);
        }
    };

    const handlePrint = () => { window.print(); };

    const EencDetailedMatrix = ({ group, scenario }) => {
        const parts = participants.filter(p => p.group === group).sort((a, b) => a.name.localeCompare(b.name));
        
        let list = [];
        let title;

        if (scenario === 'breathing') {
            list = monitoringList('obs_EENC_breathing'); title = t('reports_views.reports.eenc.breathing', 'Breathing Baby');
        } else if (scenario === 'not_breathing') {
            list = monitoringList('obs_EENC_not_breathing'); title = t('reports_views.reports.eenc.not_breathing', 'Not Breathing Baby');
        } else if (scenario === 'neonatal_emergency') {
            list = standardGroups(SKILLS_EMONC_NEONATAL, EMONC_DOMAIN_LABEL_NEONATAL); title = t('reports_views.reports.eenc.neonatal_care', 'Neonatal Emergency Care');
        } else if (scenario === 'maternal_emergency') {
            list = standardGroups(SKILLS_EMONC_MATERNAL, EMONC_DOMAIN_LABEL_MATERNAL); title = t('reports_views.reports.eenc.maternal_care', 'Maternal Emergency Care');
        }

        const domains = groupsToReport(list, filteredObs.filter(o => o.age_group === scenario || o.age_group === `EENC_${scenario}`));

        if (parts.length === 0) return null;
        // FIXED: Now checks for both 'breathing' and 'EENC_breathing' formats
        const hasData = parts.some(p => filteredObs.some(o => o.participant_id === p.id && (o.age_group === scenario || o.age_group === `EENC_${scenario}`)));
        if (!hasData && scenarioFilter !== 'All') return null;

        return (



            <div className="grid gap-2 mt-6">
                <h3 className="text-xl font-semibold">{group} - {title}</h3>





                <div className="no-scroll-wrapper">
                    <table className="min-w-full text-xs">
                        <thead>
                            <tr className="text-start border-b bg-gray-50 sticky top-0">
                                <th className="py-2 pr-4">{t('reports_views.reports.table.skill', 'Skill')}</th>
                                {parts.map(p => <th key={p.id} className="py-2 px-1 text-center">{p.name}</th>)}
                            </tr>
                        </thead>
                        <tbody>
                            {domains.map(domain => (
                                <React.Fragment key={domain.key}>
                                    <tr className="border-b"><td colSpan={parts.length + 1} className="py-2 px-2 font-semibold bg-gray-100">{domain.label}</td></tr>
                                    {domain.items.map((skill) => {
                                        const participantCells = parts.map(p => {
                                            // FIXED: Now filters correctly using both format possibilities
                                            const skillObservations = filteredObs.filter(o => o.participant_id === p.id && o.item_recorded === skill.key && (o.age_group === scenario || o.age_group === `EENC_${scenario}`));
                                            if (skillObservations.length === 0) return <td key={p.id} className="py-2 pr-4 text-center">{t('reports_views.reports.na', 'N/A')}</td>;



                                            const totalScore = skillObservations.reduce((acc, o) => acc + o.item_correct, 0);
                                            const maxPossibleScore = skillObservations.length * 2;
                                            const percentage = calcPct(totalScore, maxPossibleScore);
                                            const avgScore = (totalScore / skillObservations.length).toFixed(1);
                                            return <td key={p.id} className={`py-2 pr-4 text-center ${pctBgClass(percentage)}`}>{`${avgScore} (${fmtPct(percentage)})`}</td>;
                                        });
                                        return <tr key={skill.key} className="border-b"><td className="py-2 pl-4">{skill.label}</td>{participantCells}</tr>;
                                    })}
                                </React.Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }

    const groupsToRender = groupFilter === 'All' ? ['Group A', 'Group B', 'Group C', 'Group D'] : [groupFilter];

    return (
        <div className="mt-6 printable-area" id="eenc-report-container">
            <div className="report-header mb-4 px-1" id="eenc-report-header">
                <h2 className="text-2xl font-bold">{t('reports_views.reports.title', 'Individual Participant Report')}</h2>
                <h3 className="text-lg text-gray-700">{courseLocationText(course, ' / ')}</h3>
            </div>

            <div className="flex flex-wrap gap-3 mb-4 print-hide"><Button variant={tab === 'summary' ? 'primary' : 'secondary'} onClick={() => setTab('summary')}>{t('reports_views.reports.tabs.score_summary', 'Score Summary')}</Button><Button variant={tab === 'matrix' ? 'primary' : 'secondary'} onClick={() => setTab('matrix')}>{t('reports_views.reports.tabs.detailed_skill', 'Detailed Skill Report')}</Button></div>
            <div className="flex flex-wrap gap-4 items-center justify-between p-4 bg-gray-50 rounded-md mb-6 pdf-hide print-hide">
                <div className="flex gap-4 items-center">
                    {tab === 'matrix' && (
                        <FormGroup label={t('reports_views.reports.eenc.scenario', 'Scenario')}>
                            <Select value={scenarioFilter} onChange={(e) => setScenarioFilter(e.target.value)}>
                                <option value="All">{t('reports_views.reports.eenc.all_combined', 'All (Combined)')}</option>
                                <option value="breathing">{t('reports_views.reports.eenc.breathing', 'Breathing Baby')}</option>
                                <option value="not_breathing">{t('reports_views.reports.eenc.not_breathing', 'Not Breathing Baby')}</option>
                                {course.course_type === 'EmONC' && (
                                    <>
                                        <option value="neonatal_emergency">{t('reports_views.reports.eenc.neonatal', 'Neonatal Emergency')}</option>
                                        <option value="maternal_emergency">{t('reports_views.reports.eenc.maternal', 'Maternal Emergency')}</option>
                                    </>
                                )}
                            </Select>
                        </FormGroup>
                    )}



                    <FormGroup label={t('reports_views.reports.filters.day_of_training', 'Day of Training')}><Select value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_days', 'All Days')}</option>{[1, 2, 3, 4, 5, 6, 7].map(d => <option key={d} value={d}>{t('reports_views.reports.filters.day', 'Day {{day}}', { day: d })}</option>)}</Select></FormGroup>
                    <FormGroup label={t('reports_views.reports.filters.group', 'Group')}><Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}><option value="All">{t('reports_views.reports.filters.all_groups', 'All Groups')}</option><option value="Group A">{t('reports_views.reports.groups.a', 'Group A')}</option><option value="Group B">{t('reports_views.reports.groups.b', 'Group B')}</option><option value="Group C">{t('reports_views.reports.groups.c', 'Group C')}</option><option value="Group D">{t('reports_views.reports.groups.d', 'Group D')}</option></Select></FormGroup>
                </div>
                <div className="flex items-center gap-2">
                    {isPdfGenerating && <Spinner />}
                    <Button onClick={handlePrint} variant="secondary" disabled={isPdfGenerating}><PrintIcon /> {t('reports_views.reports.buttons.print', 'Print')}</Button>
                    <Button onClick={() => handleExportPdf('print')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_print', 'Export for Print')}</Button>
                    <Button onClick={() => handleExportPdf('screen')} variant="secondary" disabled={isPdfGenerating}><PdfIcon /> {t('reports_views.reports.buttons.export_share', 'Export for Sharing')}</Button>
                </div>
            </div>

            {tab === 'summary' && groupsToRender.map(g => {
                const data = scoreSummaryByGroup[g];
                if (!data) return null;
                const ids = Object.keys(data);
                if (ids.length === 0) return null;
                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                        <h3 className="text-xl font-semibold">{g}</h3>
                        <div className="overflow-x-auto no-scroll-wrapper">
                            <table className="min-w-full text-sm">
                                <thead>
                                    <tr className="text-start border-b bg-gray-50">
                                        <th rowSpan={2} className="py-2 px-2 border">{t('reports_views.reports.table.participant', 'Participant')}</th>
                                        <th colSpan={3} className="py-2 px-2 border text-center">{t('reports_views.reports.eenc.total_performance', 'Total Performance')}</th>
                                        <th colSpan={3} className="py-2 px-2 border text-center">{t('reports_views.reports.eenc.breathing', 'Breathing Baby')}</th>
                                        <th colSpan={3} className="py-2 px-2 border text-center">{t('reports_views.reports.eenc.not_breathing', 'Not Breathing Baby')}</th>
                                    </tr>
                                    <tr className="text-start border-b bg-gray-50">
                                        <th className="py-2 px-2 border">{t('reports_views.reports.table.cases', 'Cases')}</th><th className="py-2 px-2 border">{t('reports_views.reports.table.score', 'Score')}</th><th className="py-2 px-2 border">%</th>
                                        <th className="py-2 px-2 border">{t('reports_views.reports.table.cases', 'Cases')}</th><th className="py-2 px-2 border">{t('reports_views.reports.table.score', 'Score')}</th><th className="py-2 px-2 border">%</th>
                                        <th className="py-2 px-2 border">{t('reports_views.reports.table.cases', 'Cases')}</th><th className="py-2 px-2 border">{t('reports_views.reports.table.score', 'Score')}</th><th className="py-2 px-2 border">%</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {ids.map(id => {
                                        const r = data[id];
                                        return (<tr key={id} className="border-b">
                                            <td className="py-2 px-2 border font-medium">{r.name}</td>
                                            <td className="py-2 px-2 border">{r.total_cases}</td>
                                            <td className="py-2 px-2 border">{r.total_score}</td>
                                            <td className={`py-2 px-2 border ${pctBgClass(calcPct(r.total_score, r.total_max_score))}`}>{fmtPct(calcPct(r.total_score, r.total_max_score))}</td>
                                            <td className="py-2 px-2 border">{r.breathing_cases}</td>
                                            <td className="py-2 px-2 border">{r.breathing_score}</td>
                                            <td className={`py-2 px-2 border ${pctBgClass(calcPct(r.breathing_score, r.breathing_max_score))}`}>{fmtPct(calcPct(r.breathing_score, r.breathing_max_score))}</td>
                                            <td className="py-2 px-2 border">{r.not_breathing_cases}</td>
                                            <td className="py-2 px-2 border">{r.not_breathing_score}</td>
                                            <td className={`py-2 px-2 border ${pctBgClass(calcPct(r.not_breathing_score, r.not_breathing_max_score))}`}>{fmtPct(calcPct(r.not_breathing_score, r.not_breathing_max_score))}</td>
                                        </tr>);
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}

          {tab === 'matrix' && groupsToRender.map(g => (
                <div key={g} className="report-group-wrapper" id={`group-${tab}-${g.replace(/\s+/g, '-')}`}>
                    {(scenarioFilter === 'All' || scenarioFilter === 'breathing') && <EencDetailedMatrix group={g} scenario="breathing" />}
                    {(scenarioFilter === 'All' || scenarioFilter === 'not_breathing') && <EencDetailedMatrix group={g} scenario="not_breathing" />}
                    {(course.course_type === 'EmONC' && (scenarioFilter === 'All' || scenarioFilter === 'neonatal_emergency')) && <EencDetailedMatrix group={g} scenario="neonatal_emergency" />}
                    {(course.course_type === 'EmONC' && (scenarioFilter === 'All' || scenarioFilter === 'maternal_emergency')) && <EencDetailedMatrix group={g} scenario="maternal_emergency" />}
                </div>
            ))}
        </div>
    );
}


// ============================================================================
// BLOCK C — append to the END of ReportsView.jsx
// ============================================================================
//
// A local function, exactly like ImnciReports / EtatReports / EencReports /
// IccmReports already are in this file. It receives the allObs / allCases that
// ReportsView already fetches, so no new data call is added.
//
// Scores are summed against each observation's own item_max rather than counted
// as right/wrong, because EENC scores 2 / 1 / 0 (yes / partial / no) while IMNCI
// is binary. Counting rows would silently mark every EENC 'partial' as a failure.

// --- ADD THESE IMPORTS to the top of ReportsView.jsx ------------------------


function MentorshipReports({ course, participants, allObs, allCases }) {
    const { t } = useTranslation();
    const [tab, setTab] = useState('matrix');
    const [groupFilter, setGroupFilter] = useState('All');
    const [dayFilter, setDayFilter] = useState('All');
    // Skills assessments and mothers interviews score different things about
    // different people, so they are never mixed into one matrix.
    const [recordType, setRecordType] = useState('SKILLS');

    const subCourse = getMentorshipSubType(course);
    const courseService = getCourseMentorshipService(course);

    // Only records written by the mentorship form belong in this report. A course
    // that also ran ordinary grid observations keeps those out of the matrix.
    const allMentorshipObs = useMemo(
        () => (allObs || []).filter(o => o.setting === 'MENTORSHIP'),
        [allObs]
    );

    const mentorshipObs = useMemo(
        () => allMentorshipObs.filter(o => (o.record_type || 'SKILLS') === recordType),
        [allMentorshipObs, recordType]
    );

    const mentorshipCases = useMemo(
        () => (allCases || []).filter(c => c.setting === 'MENTORSHIP' && (c.record_type || 'SKILLS') === recordType),
        [allCases, recordType]
    );

    const hasMothersRecords = useMemo(
        () => allMentorshipObs.some(o => o.record_type === 'MOTHERS'),
        [allMentorshipObs]
    );

    // Trust the records over the course document: a course whose sub-course was
    // changed after sessions were recorded should still report what was saved.
    const service = useMemo(
        () => mentorshipObs[0]?.mentorship_service || courseService || 'IMNCI',
        [mentorshipObs, courseService]
    );

    const { skills: skillMap, domains, labels } = useMemo(() => {
        const base = recordType === 'MOTHERS' ? getMothersSkillMaps(service) : getMentorshipSkillMaps(service);
        if (recordType === 'MOTHERS') return base;

        // Scenario decisions are built from the records themselves rather than a
        // fixed map, because which cases a course used varies by course.
        const scenarioItems = [...new Set(
            (allObs || [])
                .filter(o => o.domain === 'scenario_accuracy')
                .map(o => o.item_recorded)
        )].sort();

        if (!scenarioItems.length) return base;

        return {
            skills: { ...base.skills, scenario_accuracy: scenarioItems },
            domains: ['scenario_accuracy', ...base.domains],
            labels: { ...base.labels, scenario_accuracy: 'دقة تقييم المُيسّر للحالات القياسية' },
        };
    }, [service, recordType, allObs]);

    const filteredParticipants = useMemo(
        () => participants.filter(p => groupFilter === 'All' || p.group === groupFilter),
        [participants, groupFilter]
    );

    const filteredObs = useMemo(() => {
        const ids = new Set(filteredParticipants.map(p => p.id));
        return mentorshipObs.filter(o =>
            ids.has(o.participant_id) &&
            (dayFilter === 'All' || o.day_of_course === Number(dayFilter))
        );
    }, [mentorshipObs, filteredParticipants, dayFilter]);

    const groupsToRender = useMemo(() => {
        const groups = [...new Set(filteredParticipants.map(p => p.group))].filter(Boolean).sort();
        return groups.length ? groups : ['Group A'];
    }, [filteredParticipants]);

    const availableDays = useMemo(
        () => [...new Set(mentorshipCases.map(c => c.day_of_course))].filter(Boolean).sort((a, b) => a - b),
        [mentorshipCases]
    );

    if (allMentorshipObs.length === 0) {
        return (
            <EmptyState
                title={t('reports_views.reports.mentor.no_sessions', 'No mentorship sessions recorded')}
                message={t('reports_views.reports.mentor.no_sessions_msg', 'Sessions saved from the Mentorship Practice tab appear here.')}
            />
        );
    }

    const scoreOf = (obs) => {
        const earned = obs.reduce((sum, o) => sum + (o.item_correct || 0), 0);
        const possible = obs.reduce((sum, o) => sum + (o.item_max || 1), 0);
        return { earned, possible, pct: calcPct(earned, possible) };
    };

    return (
        <div className="grid gap-4 printable-area">
            <div className="report-header">
                <h3>{subCourseLabel(subCourse, course?.course_type) || t('reports_views.reports.mentor.title', '{{service}} Mentorship', { service })}</h3>
                <h4>{courseLocationText(course, ' / ')}</h4>
            </div>

            <div className="flex flex-wrap gap-2 items-end print-hide">
                <Button variant={tab === 'matrix' ? 'primary' : 'secondary'} onClick={() => setTab('matrix')}>
                    {t('reports_views.reports.mentor.skills_matrix', 'Skills matrix')}
                </Button>
                <Button variant={tab === 'summary' ? 'primary' : 'secondary'} onClick={() => setTab('summary')}>
                    {t('reports_views.reports.mentor.participant_summary', 'Participant summary')}
                </Button>

                {hasMothersRecords && (
                    <FormGroup label={t('reports_views.reports.mentor.record_type', 'Record type')}>
                        <Select value={recordType} onChange={(e) => setRecordType(e.target.value)}>
                            <option value="SKILLS">{t('reports_views.reports.mentor.skills_assessments', 'Skills assessments')}</option>
                            <option value="MOTHERS">{t('reports_views.reports.mentor.mothers_interviews', 'Mothers interviews')}</option>
                        </Select>
                    </FormGroup>
                )}

                <FormGroup label={t('reports_views.reports.filters.group', 'Group')}>
                    <Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
                        <option value="All">{t('reports_views.reports.mentor.all_groups', 'All groups')}</option>
                        {[...new Set(participants.map(p => p.group))].filter(Boolean).sort().map(g => (
                            <option key={g} value={g}>{g}</option>
                        ))}
                    </Select>
                </FormGroup>

                <FormGroup label={t('reports_views.reports.mentor.course_day', 'Course day')}>
                    <Select value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}>
                        <option value="All">{t('reports_views.reports.mentor.all_days', 'All days')}</option>
                        {availableDays.map(d => <option key={d} value={d}>{t('reports_views.reports.filters.day', 'Day {{day}}', { day: d })}</option>)}
                    </Select>
                </FormGroup>
            </div>

            {tab === 'summary' && (
                <div className="no-scroll-wrapper">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-start border-b bg-gray-50">
                                <th className="py-2 pr-4">{t('reports_views.reports.table.participant', 'Participant')}</th>
                                <th className="py-2 pr-4">{t('reports_views.reports.filters.group', 'Group')}</th>
                                <th className="py-2 pr-4">{t('reports_views.reports.mentor.sessions', 'Sessions')}</th>
                                <th className="py-2 pr-4">{t('reports_views.reports.mentor.skills_observed', 'Skills observed')}</th>
                                <th className="py-2 pr-4">{t('reports_views.reports.mentor.points', 'Points')}</th>
                                <th className="py-2 pr-4">{t('reports_views.reports.table.score', 'Score')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredParticipants
                                .slice()
                                .sort((a, b) => a.name.localeCompare(b.name))
                                .map(p => {
                                    const obs = filteredObs.filter(o => o.participant_id === p.id);
                                    const sessions = new Set(obs.map(o => o.case_serial)).size;
                                    const { earned, possible, pct } = scoreOf(obs);
                                    return (
                                        <tr key={p.id} className="border-b">
                                            <td className="py-2 pr-4">{p.name}</td>
                                            <td className="py-2 pr-4">{p.group}</td>
                                            <td className="py-2 pr-4">{sessions}</td>
                                            <td className="py-2 pr-4">{obs.length}</td>
                                            <td className="py-2 pr-4">{earned}/{possible}</td>
                                            <td className={`py-2 pr-4 ${pctBgClass(pct)}`}>{fmtPct(pct)}</td>
                                        </tr>
                                    );
                                })}
                        </tbody>
                    </table>
                </div>
            )}

            {mentorshipObs.length === 0 && (
                <EmptyState
                    title={recordType === 'MOTHERS' ? t('reports_views.reports.mentor.no_mothers', 'No mothers interviews recorded') : t('reports_views.reports.mentor.no_skills', 'No skills assessments recorded')}
                    message={t('reports_views.reports.mentor.switch_type', 'Switch record type to see what has been saved.')}
                />
            )}

            {tab === 'matrix' && groupsToRender.map(g => {
                const parts = filteredParticipants
                    .filter(p => p.group === g)
                    .sort((a, b) => a.name.localeCompare(b.name));
                if (parts.length === 0) return null;

                return (
                    <div key={g} className="grid gap-2 mb-8 report-group-wrapper">
                        <h3 className="text-xl font-semibold">{t('reports_views.reports.group_heading', 'Group: {{group}}', { group: g.replace('Group ', '') })}</h3>
                        <div className="no-scroll-wrapper">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="text-start border-b bg-gray-50 sticky top-0">
                                        <th className="py-2 pr-4">{recordType === 'MOTHERS' ? t('reports_views.reports.test.question', 'Question') : t('reports_views.reports.table.skill', 'Skill')}</th>
                                        {parts.map(p => <th key={p.id} className="py-2 px-1 text-center">{p.name}</th>)}
                                    </tr>
                                </thead>
                                <tbody>
                                    {domains.map(domain => {
                                        const domainSkills = skillMap[domain] || [];
                                        // A domain nobody was observed on is dropped rather than
                                        // rendered as a wall of N/A. For EENC this matters: a
                                        // breathing delivery never touches the resuscitation
                                        // section, and vice versa.
                                        const hasData = domainSkills.some(skill =>
                                            filteredObs.some(o => o.item_recorded === skill)
                                        );
                                        if (!hasData) return null;

                                        return (
                                            <React.Fragment key={domain.key}>
                                                <tr className="border-b">
                                                    <td colSpan={parts.length + 1} className="py-2 px-2 font-semibold bg-gray-100">
                                                        {labels[domain] || domain}
                                                    </td>
                                                </tr>
                                                {domainSkills.map(skill => (
                                                    <tr key={skill} className="border-b">
                                                        <td className="py-2 pl-4" dir="rtl">{skill}</td>
                                                        {parts.map(p => {
                                                            const obs = filteredObs.filter(
                                                                o => o.participant_id === p.id && o.item_recorded === skill
                                                            );
                                                            if (obs.length === 0) {
                                                                return <td key={p.id} className="py-2 pr-4 text-center">{t('reports_views.reports.na', 'N/A')}</td>;
                                                            }
                                                            const { earned, possible, pct } = scoreOf(obs);
                                                            return (
                                                                <td key={p.id} className={`py-2 pr-4 text-center ${pctBgClass(pct)}`}>
                                                                    {`${earned}/${possible} (${fmtPct(pct)})`}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                ))}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

// ParticipantReport.jsx
import React, { useState, useMemo, useRef } from 'react';
import { observationLabel } from '../utils/courseForms.js';
import { monitoringList } from '../utils/monitoringLists.js';
import { withCourseForms } from '../hooks/useCourseForms';
import { isOperationalGuideCourse } from './ExerciseMonitoring.jsx';
import CopyImageButton from './CopyImageButton';
import { ParticipantExerciseCard } from './OperationalGuideReports.jsx';
import jsPDF from 'jspdf';
import html2canvas from '../utils/html2canvasLight';
import { Bar } from 'react-chartjs-2';
import { CHART_COLORS } from './chartSetup'; // also registers the scales and elements these charts use
import { getElementAtEvent } from 'react-chartjs-2';
import {
    Card, PageHeader, Button, FormGroup, Select, Table, EmptyState, Spinner, PdfIcon, Modal
} from "./CommonComponents";
import {
    calcPct, fmtPct, pctBgClass,
    DOMAINS_BY_AGE_IMNCI,
    EMONC_DOMAIN_LABEL_NEONATAL, EMONC_DOMAIN_LABEL_MATERNAL
} from './constants.js';
import { notify } from './dialogs';
import { useTranslation } from 'react-i18next';

// --- Reusable Share Icon for the button ---
const ShareIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12s-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.368a3 3 0 105.367 2.684 3 3 0 00-5.367-2.684z" />
    </svg>
);


export const ParticipantReportView = withCourseForms(ParticipantReportBody);

function ParticipantReportBody({ 
    course, 
    participant, 
    participants, 
    observations = [], 
    cases = [], 
    onChangeParticipant, 
    onBack, 
    onNavigateToCase, 
    onShare, 
    isSharedView = false 
}) {
    const { t } = useTranslation();
    const [selectedDay, setSelectedDay] = useState(null);
    const [isPdfGenerating, setIsPdfGenerating] = useState(false);
    
    // Filters for the 'All Cases' table
    const [settingFilter, setSettingFilter] = useState('all');
    const [dayFilter, setDayFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    
    const reportContentRef = useRef(null);
    const kpiCardRef = useRef(null);
    const caseChartByDayRef = useRef(null);

    // Relies on props populated from the central incremental cache in App.jsx
    const casesWithCorrectness = useMemo(() => {
        return cases.map(caseItem => {
            const caseObservations = observations.filter(obs => obs.caseId === caseItem.id);
            const is_correct = caseObservations.length > 0 && caseObservations.every(obs => obs.item_correct > 0);
            return {
                ...caseItem,
                is_correct
            };
        });
    }, [cases, observations]);

    const kpiStats = useMemo(() => {
        const defaultKpis = {
            totalCases: 0, correctCases: 0, avgCasesPerDay: 0, caseCorrectnessPct: 0,
            totalSkills: 0, correctSkills: 0, avgSkillsPerDay: 0, skillCorrectnessPct: 0
        };
        if (observations.length === 0) return defaultKpis;

        const totalCases = casesWithCorrectness.length;
        const correctCases = casesWithCorrectness.filter(c => c.is_correct).length;
        const totalSkills = observations.length;
        const correctSkills = observations.filter(o => o.item_correct > 0).length;

        const uniqueDays = new Set(observations.map(o => o.day_of_course).filter(Boolean));
        const numberOfDays = uniqueDays.size > 0 ? uniqueDays.size : 1;

        return {
            totalCases,
            correctCases,
            avgCasesPerDay: totalCases / numberOfDays,
            caseCorrectnessPct: calcPct(correctCases, totalCases),
            totalSkills,
            correctSkills,
            avgSkillsPerDay: totalSkills / numberOfDays,
            skillCorrectnessPct: calcPct(correctSkills, totalSkills)
        };
    }, [casesWithCorrectness, observations]);
    
    const casePerformanceByDay = useMemo(() => {
        const dataByDay = {};
        casesWithCorrectness.forEach(c => {
            const day = c.day_of_course || 1;
            const setting = c.setting || 'OPD';

            if (!dataByDay[day]) {
                dataByDay[day] = {
                    opdTotal: 0, opdCorrect: 0,
                    ipdTotal: 0, ipdCorrect: 0,
                    total: 0, correct: 0
                };
            }
            
            dataByDay[day].total++;
            if (c.is_correct) dataByDay[day].correct++;

            if (setting === 'OPD') {
                dataByDay[day].opdTotal++;
                if (c.is_correct) dataByDay[day].opdCorrect++;
            } else { // Assumes 'IPD'
                dataByDay[day].ipdTotal++;
                if (c.is_correct) dataByDay[day].ipdCorrect++;
            }
        });

        return Object.entries(dataByDay).map(([day, data]) => ({
            day: parseInt(day),
            opdTotal: data.opdTotal,
            opdCorrect: data.opdCorrect,
            opdPct: calcPct(data.opdCorrect, data.opdTotal),
            ipdTotal: data.ipdTotal,
            ipdCorrect: data.ipdCorrect,
            ipdPct: calcPct(data.ipdCorrect, data.ipdTotal),
            total: data.total,
            correct: data.correct,
            totalPct: calcPct(data.correct, data.total)
        })).sort((a, b) => a.day - b.day);
    }, [casesWithCorrectness]);

    const detailedPerformance = useMemo(() => {
        if (observations.length === 0) return (course.course_type === 'IMNCI' || course.course_type === 'ICCM') ? { LT2M: [], GE2M_LE5Y: [] } : [];

        const processSkills = (obs, isEenc, labelOf) => {
            const skills = {};
            obs.forEach(o => {
                if (!skills[o.item_recorded]) {
                    skills[o.item_recorded] = { label: labelOf(o), total: 0, correct: 0, score: 0, maxScore: 0 };
                }
                const s = skills[o.item_recorded];
                s.total++;
                if (o.item_correct > 0) s.correct++;
                if (isEenc) {
                    s.maxScore += 2;
                    s.score += o.item_correct;
                }
            });
            return skills;
        };

        if (course.course_type === 'IMNCI' || course.course_type === 'ICCM') {
            const performanceByAge = { LT2M: [], GE2M_LE5Y: [] };
            for (const ageGroup in DOMAINS_BY_AGE_IMNCI) {
                const groups = monitoringList(`obs_IMNCI_${ageGroup}`);
                const ageGroupObservations = observations.filter(o => o.age_group === ageGroup);

                groups.forEach(({ key: domainKey, label }) => {
                    const domainObs = ageGroupObservations.filter(o => o.domain === domainKey);
                    if (domainObs.length === 0) return;

                    const uniqueCases = new Set(domainObs.map(o => o.caseId));
                    performanceByAge[ageGroup].push({
                        label,
                        total: domainObs.length,
                        correct: domainObs.filter(o => o.item_correct > 0).length,
                        totalCases: uniqueCases.size,
                        skills: processSkills(domainObs, false, o => observationLabel(groups, o))
                    });
                });
            }
            return performanceByAge;
        } else {
            const isEenc = course.course_type === 'EENC' || course.course_type === 'EmONC';
            // The EENC checklists share some groups: each observation is named
            // from the checklist it was made with.
            const listFor = (o) => (!isEenc ? monitoringList('obs_ETAT')
                : /not_breathing/.test(o.age_group) ? monitoringList('obs_EENC_not_breathing') : monitoringList('obs_EENC_breathing'));
            const groups = isEenc
                ? [...monitoringList('obs_EENC_breathing'), ...monitoringList('obs_EENC_not_breathing'),
                    ...Object.entries({ ...EMONC_DOMAIN_LABEL_NEONATAL, ...EMONC_DOMAIN_LABEL_MATERNAL }).map(([key, label]) => ({ key, label }))]
                : monitoringList('obs_ETAT');
            const labelMap = Object.fromEntries(groups.map(g => [g.key, g.label]));

            return Object.keys(labelMap).map(domainKey => {
                const domainObs = observations.filter(o => o.domain === domainKey);
                if (domainObs.length === 0) return null;

                const uniqueCases = new Set(domainObs.map(o => o.caseId));
                
                return {
                    label: labelMap[domainKey] || domainKey,
                    total: domainObs.length,
                    correct: domainObs.filter(o => o.item_correct > 0).length,
                    score: isEenc ? domainObs.reduce((sum, o) => sum + o.item_correct, 0) : 0,
                    maxScore: isEenc ? domainObs.length * 2 : 0,
                    totalCases: uniqueCases.size,
                    skills: processSkills(domainObs, isEenc, o => observationLabel(listFor(o), o))
                };
            }).filter(Boolean);
        }
    }, [observations, course.course_type]);

    const uniqueCourseDays = useMemo(() => {
        const days = new Set(casesWithCorrectness.map(c => c.day_of_course || 1));
        return Array.from(days).sort((a, b) => a - b);
    }, [casesWithCorrectness]);

    const filteredCases = useMemo(() => {
        return casesWithCorrectness.filter(c => {
            const dayOfCourse = c.day_of_course || 1;
            const settingMatch = settingFilter === 'all' || c.setting === settingFilter;
            const dayMatch = dayFilter === 'all' || dayOfCourse == dayFilter;
            const statusMatch = statusFilter === 'all' || (statusFilter === 'correct' ? c.is_correct : !c.is_correct);
            return settingMatch && dayMatch && statusMatch;
        });
    }, [casesWithCorrectness, settingFilter, dayFilter, statusFilter]);
    
    const handleDaySelect = (day) => {
        setSelectedDay(day);
    };
    
    const handleChartClick = (event) => {
        const chart = caseChartByDayRef.current;
        if (!chart) return;
        
        const elements = getElementAtEvent(chart, event);
        if (elements.length > 0) {
            const elementIndex = elements[0].index;
            const dayData = casePerformanceByDay[elementIndex];
            if (dayData) {
                handleDaySelect(dayData.day);
            }
        }
    };
    
    const handleCaseClick = (caseObject) => {
        if(onNavigateToCase) {
            onNavigateToCase(caseObject);
        }
    };

    const handleExportPdf = async (quality = 'print') => {
        setIsPdfGenerating(true);
        await new Promise(resolve => setTimeout(resolve, 100)); // allow UI to update

        try {
            const qualityProfiles = {
                print: { scale: 2, imageType: 'image/png', imageFormat: 'PNG', fileSuffix: '_Print_Quality', imageQuality: 1.0, compression: undefined },
                screen: { scale: 1.5, imageType: 'image/jpeg', imageFormat: 'JPEG', fileSuffix: '_Web_Share', imageQuality: 0.85, compression: 'MEDIUM' }
            };
            const profile = qualityProfiles[quality];
            const content = reportContentRef.current;
            if (!content) return;

            const canvas = await html2canvas(content, {
                scale: profile.scale,
                useCORS: true,
                backgroundColor: '#ffffff',
                onclone: (document) => {
                    const actions = document.getElementById('report-actions');
                    if(actions) actions.style.visibility = 'hidden';
                }
            });

            const imgData = canvas.toDataURL(profile.imageType, profile.imageQuality);
            
            const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = pdf.internal.pageSize.getHeight();
            const canvasWidth = canvas.width;
            const canvasHeight = canvas.height;
            const ratio = canvasWidth / pdfWidth;
            const totalPdfHeight = canvasHeight / ratio;

            let heightLeft = totalPdfHeight;
            let position = 0;

            pdf.addImage(imgData, profile.imageFormat, 0, position, pdfWidth, totalPdfHeight, undefined, profile.compression);
            heightLeft -= pdfHeight;

            while (heightLeft > 0) {
                position -= pdfHeight;
                pdf.addPage();
                pdf.addImage(imgData, profile.imageFormat, 0, position, pdfWidth, totalPdfHeight, undefined, profile.compression);
                heightLeft -= pdfHeight;
            }
            
            const fileName = `Report_${participant.name.replace(/ /g, '_')}${profile.fileSuffix}.pdf`;
            pdf.save(fileName);
        } catch (error) {
            console.error("Failed to generate PDF:", error);
            notify(t('shared_ui.participant_report.pdf_error', 'An error occurred while generating the PDF.'));
        } finally {
            setIsPdfGenerating(false);
        }
    };

    const excludedImnciSubtypes = ["Standard 7 days course for Medical Doctors", "Standard 7 days course for Medical Assistance", "Refreshment IMNCI Course"];
    const showTestScores = (course.course_type !== 'IMNCI' && course.course_type !== 'ICCM') || 
                           ((course.course_type === 'IMNCI' || course.course_type === 'ICCM') && !excludedImnciSubtypes.includes(participant.imci_sub_type));


    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: true, position: 'top' }, title: { display: true, text: '' } },
        scales: { 
            x: { stacked: true },
            y: { stacked: true, beginAtZero: true, title: { display: true, text: t('shared_ui.participant_report.number_of_cases', 'Number of Cases')} }
        }
    };

    const preScore = Number(participant.pre_test_score);
    const postScore = Number(participant.post_test_score);
    const improvement = preScore > 0 ? ((postScore - preScore) / preScore) * 100 : 0;

    const getImprovementBgClass = (value) => {
        if (value > 50) return 'bg-green-100 text-green-800';
        if (value >= 25 && value <= 50) return 'bg-yellow-100 text-yellow-800';
        if (value < 25) return 'bg-red-100 text-red-800';
        return 'bg-gray-100 text-gray-800';
    };

    const hasKpiData = kpiStats.totalSkills > 0;
    const hasTestScores = showTestScores && (participant.pre_test_score != null || participant.post_test_score != null);
    const hasChartData = course.course_type === 'IMNCI' && casePerformanceByDay.length > 0;
    const hasDomainData = ((course.course_type === 'IMNCI' || course.course_type === 'ICCM') && (detailedPerformance.LT2M.length > 0 || detailedPerformance.GE2M_LE5Y.length > 0)) || 
                          (!['IMNCI', 'ICCM'].includes(course.course_type) && detailedPerformance.length > 0);
    const hasCaseData = casesWithCorrectness.length > 0;
    
    const centerNameLabel = course.course_type === 'ICCM' ? t('shared_ui.participant_report.village', 'Village') : t('shared_ui.participant_report.setting', 'Setting');

    return (
        <div className="flex flex-col gap-6 w-full max-w-full min-w-0 pb-20">
            <PageHeader
                title={t('shared_ui.participant_report.title', 'Participant Performance Report')}
                subtitle={participant.name}
                actions={!isSharedView && <div id="report-actions" className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto mt-4 sm:mt-0">
                    <div className="w-full sm:w-48">
                        <Select value={participant.id} onChange={(e) => onChangeParticipant(e.target.value)} disabled={isPdfGenerating} className="w-full">
                            {participants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </Select>
                    </div>
                     <Button onClick={() => onShare(participant)} variant="secondary" disabled={isPdfGenerating} className="w-full sm:w-auto">
                        <ShareIcon /> {t('shared_ui.participant_report.share', 'Share')}
                     </Button>
                     {isPdfGenerating ? (
                        <Button disabled variant="secondary" className="w-full sm:w-auto"><Spinner /> {t('shared_ui.participant_report.generating', 'Generating...')}</Button>
                     ) : (
                        <>
                            <Button onClick={() => handleExportPdf('print')} variant="secondary" className="w-full sm:w-auto"><PdfIcon /> {t('shared_ui.participant_report.export_print', 'Export for Print')}</Button>
                            <Button onClick={() => handleExportPdf('screen')} variant="secondary" className="w-full sm:w-auto"><PdfIcon /> {t('shared_ui.participant_report.export_share', 'Export for Sharing')}</Button>
                        </>
                     )}
                    <Button onClick={onBack} disabled={isPdfGenerating} className="w-full sm:w-auto">{t('shared_ui.participant_report.back_to_list', 'Back to List')}</Button>
                </div>}
            />

            <div ref={reportContentRef} className="flex flex-col gap-6 bg-white p-4 sm:p-6 w-full max-w-full min-w-0">
                {isOperationalGuideCourse(course) && <ParticipantExerciseCard course={course} participant={participant} cases={cases} />}
                {selectedDay && (
                    <Modal isOpen={!!selectedDay} onClose={() => setSelectedDay(null)} title={t('shared_ui.participant_report.case_details_day', 'Case Details for Day {{day}}', { day: selectedDay })}>
                        <div className="p-4 max-h-[70vh] w-full max-w-full overflow-y-auto overflow-x-auto touch-pan-x">
                            <Table headers={[t('shared_ui.participant_report.col_case_no', 'Case #'), t('shared_ui.participant_report.col_final_classification', 'Final Classification'), t('shared_ui.participant_report.col_skills_observed', 'Skills Observed'), t('shared_ui.participant_report.col_overall_status', 'Overall Status')]}>
                            {casesWithCorrectness.filter(c => (c.day_of_course || 1) === selectedDay).length === 0 ? (
                                <EmptyState message={t('shared_ui.participant_report.no_cases_day', 'No cases found for this day.')} />
                            ) : (
                                    casesWithCorrectness
                                        .filter(c => (c.day_of_course || 1) === selectedDay)
                                        .map((c, index) => {
                                            const caseObservations = observations.filter(obs => obs.caseId === c.id);
                                            return (
                                                <tr key={c.id} className="hover:bg-gray-100 cursor-pointer" onClick={() => handleCaseClick(c)}>
                                                    <td className="p-2 border align-top">{index + 1}</td>
                                                    <td className="p-2 border align-top min-w-[150px]">{c.final_classification || t('shared_ui.participant_report.na', 'N/A')}</td>
                                                    <td className="p-2 border align-top min-w-[200px]">
                                                        {caseObservations.length > 0 ? (
                                                            <ul className="list-disc pl-5 space-y-1">
                                                                {caseObservations.map(obs => (
                                                                    <li key={obs.id} className={obs.item_correct > 0 ? 'text-gray-700' : 'text-red-600 font-semibold'}>
                                                                        {obs.item_recorded}
                                                                    </li>
                                                                ))}
                                                            </ul>
                                                        ) : t('shared_ui.participant_report.no_skills', 'No skills recorded')}
                                                    </td>
                                                    <td className={`p-2 border align-top font-semibold ${c.is_correct ? 'text-green-600' : 'text-red-600'}`}>
                                                        {c.is_correct ? t('shared_ui.participant_report.correct', 'Correct') : t('shared_ui.participant_report.incorrect', 'Incorrect')}
                                                    </td>
                                                </tr>
                                            );
                                        })
                            )}
                            </Table>
                        </div>
                    </Modal>
                )}

                {(hasKpiData || hasTestScores) && (
                    <Card>
                        <div ref={kpiCardRef} className="bg-white">
                        <div className="flex items-start justify-between gap-2 mb-4">
                        <h3 className="text-xl font-bold">{t('shared_ui.participant_report.performance_kpis', 'Performance KPIs')}</h3>
                            <CopyImageButton target={kpiCardRef} fileName="participant-kpis.png" label={t('course_report.copy_as_image', 'Copy as Image')} title={t('shared_ui.participant_report.performance_kpis', 'Performance KPIs')} />
                        </div>
                        {hasKpiData && (
                            <div className="flex flex-col gap-6 w-full max-w-full min-w-0">
                                <div>
                                    <h4 className="text-lg font-semibold mb-2 text-gray-700">{t('shared_ui.participant_report.case_kpis', 'Case KPIs')}</h4>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                                        <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm text-gray-600">{t('shared_ui.participant_report.total_cases', 'Total Cases')}</div><div className="text-3xl font-bold text-sky-700">{kpiStats.totalCases}</div></div>
                                        <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm text-gray-600">{t('shared_ui.participant_report.correct_cases', 'Correct Cases')}</div><div className="text-3xl font-bold text-sky-700">{kpiStats.correctCases}</div></div>
                                        <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm text-gray-600">{t('shared_ui.participant_report.avg_cases_day', 'Avg Cases / Day')}</div><div className="text-3xl font-bold text-sky-700">{kpiStats.avgCasesPerDay.toFixed(1)}</div></div>
                                        <div className={`p-4 rounded-lg ${pctBgClass(kpiStats.caseCorrectnessPct)}`}><div className="text-sm font-semibold">{t('shared_ui.participant_report.correctness_pct', 'Correctness %')}</div><div className="text-3xl font-bold">{fmtPct(kpiStats.caseCorrectnessPct)}</div></div>
                                    </div>
                                </div>
                                <div>
                                    <h4 className="text-lg font-semibold mb-2 text-gray-700">{t('shared_ui.participant_report.skill_kpis', 'Skill KPIs')}</h4>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                                        <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm text-gray-600">{t('shared_ui.participant_report.total_skills', 'Total Skills')}</div><div className="text-3xl font-bold text-sky-700">{kpiStats.totalSkills}</div></div>
                                        <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm text-gray-600">{t('shared_ui.participant_report.correct_skills', 'Correct Skills')}</div><div className="text-3xl font-bold text-sky-700">{kpiStats.correctSkills}</div></div>
                                        <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm text-gray-600">{t('shared_ui.participant_report.avg_skills_day', 'Avg Skills / Day')}</div><div className="text-3xl font-bold text-sky-700">{kpiStats.avgSkillsPerDay.toFixed(1)}</div></div>
                                        <div className={`p-4 rounded-lg ${pctBgClass(kpiStats.skillCorrectnessPct)}`}><div className="text-sm font-semibold">{t('shared_ui.participant_report.correctness_pct', 'Correctness %')}</div><div className="text-3xl font-bold">{fmtPct(kpiStats.skillCorrectnessPct)}</div></div>
                                    </div>
                                </div>
                            </div>
                        )}
                        {hasTestScores && (
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center mt-6 border-t pt-6">
                                <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm font-semibold">{t('shared_ui.participant_report.pre_test', 'Pre-Test Score')}</div><div className="text-3xl font-bold">{preScore || t('shared_ui.participant_report.na', 'N/A')}%</div></div>
                                <div className="p-4 bg-gray-100 rounded-lg"><div className="text-sm font-semibold">{t('shared_ui.participant_report.post_test', 'Post-Test Score')}</div><div className="text-3xl font-bold">{postScore || t('shared_ui.participant_report.na', 'N/A')}%</div></div>
                                <div className={`p-4 rounded-lg sm:col-span-2 md:col-span-1 ${getImprovementBgClass(improvement)}`}><div className="text-sm font-semibold">{t('shared_ui.participant_report.improvement', 'Improvement')}</div><div className="text-3xl font-bold">{improvement.toFixed(1)}%</div></div>
                            </div>
                        )}
                        </div>
                    </Card>
                )}
                
                {hasChartData && (
                    <div className="flex flex-col lg:flex-row gap-6 w-full max-w-full min-w-0">
                        <div className="w-full min-w-0 flex-1">
                            <Card>
                                <h3 className="text-xl font-bold mb-4">{t('shared_ui.participant_report.daily_distribution', 'Daily Case Distribution (OPD vs IPD)')}</h3>
                                <div className="w-full max-w-full overflow-x-auto touch-pan-x pb-2">
                                    <div style={{ height: '300px', minWidth: '400px' }} className="min-w-[400px]">
                                        <Bar ref={caseChartByDayRef} options={chartOptions} data={{
                                                labels: casePerformanceByDay.map(d => t('shared_ui.participant_report.day_n', 'Day {{day}}', { day: d.day })),
                                                datasets: [
                                                    { label: t('shared_ui.participant_report.opd', 'Out-Patient (OPD)'), data: casePerformanceByDay.map(d => d.opdTotal), backgroundColor: CHART_COLORS[0] },
                                                    { label: t('shared_ui.participant_report.ipd', 'In-Patient (IPD)'), data: casePerformanceByDay.map(d => d.ipdTotal), backgroundColor: CHART_COLORS[1] }
                                                ]
                                            }} 
                                            onClick={handleChartClick}
                                        />
                                    </div>
                                </div>
                            </Card>
                        </div>
                        <div className="w-full min-w-0 flex-1">
                            <Card>
                                <h3 className="text-xl font-bold mb-4">{t('shared_ui.participant_report.daily_performance', 'Daily Case Performance')}</h3>
                                <div className="w-full max-w-full overflow-x-auto touch-pan-x pb-2">
                                    <Table headers={[t('shared_ui.participant_report.col_day', 'Day'), t('shared_ui.participant_report.opd', 'Out-Patient (OPD)'), t('shared_ui.participant_report.ipd', 'In-Patient (IPD)'), t('shared_ui.participant_report.total_cases', 'Total Cases')]}>
                                        {casePerformanceByDay.map(dayData => (
                                            <tr key={dayData.day} className="hover:bg-gray-100 cursor-pointer" onClick={() => handleDaySelect(dayData.day)}>
                                                <td className="p-2 border font-bold min-w-[80px]">{t('shared_ui.participant_report.day_n', 'Day {{day}}', { day: dayData.day })}</td>
                                                <td className={`p-2 border text-center font-mono min-w-[120px] ${pctBgClass(dayData.opdPct)}`}>{dayData.opdTotal} ({fmtPct(dayData.opdPct)})</td>
                                                <td className={`p-2 border text-center font-mono min-w-[120px] ${pctBgClass(dayData.ipdPct)}`}>{dayData.ipdTotal} ({fmtPct(dayData.ipdPct)})</td>
                                                <td className={`p-2 border text-center font-mono min-w-[100px] ${pctBgClass(dayData.totalPct)}`}>{dayData.total} ({fmtPct(dayData.totalPct)})</td>
                                            </tr>
                                        ))}
                                    </Table>
                                </div>
                            </Card>
                        </div>
                    </div>
                )}

                {hasDomainData && (
                    <Card>
                        <h3 className="text-xl font-bold mb-4">{t('shared_ui.participant_report.detailed_by_domain', 'Detailed Skill Performance by Domain')}</h3>
                        <div className="space-y-4 w-full max-w-full min-w-0">
                        {(course.course_type === 'IMNCI' || course.course_type === 'ICCM') ? (
                            Object.entries(detailedPerformance).map(([ageGroup, domains]) => (
                                (domains.length > 0 &&
                                <div key={ageGroup} className="p-4 border rounded-lg bg-white space-y-3 shadow-sm w-full max-w-full min-w-0">
                                    <h4 className="text-lg font-bold text-sky-800 border-b pb-2">
                                        {ageGroup === 'LT2M' ? t('shared_ui.participant_report.age_group_lt2m', 'Age Group: 0-59 days') : t('shared_ui.participant_report.age_group_ge2m', 'Age Group: 2-59 months')}
                                    </h4>
                                    {domains.map(domain => (
                                        <details key={domain.label} className="bg-gray-50 p-3 rounded-lg w-full max-w-full min-w-0">
                                            <summary className="font-semibold cursor-pointer flex justify-between items-center flex-wrap gap-x-4">
                                                <span>{domain.label}</span>
                                                <div className="flex items-center gap-4 mt-2 sm:mt-0">
                                                    <span className="text-sm font-normal text-gray-600">{t('shared_ui.participant_report.cases_n', 'Cases: {{count}}', { count: domain.totalCases })}</span>
                                                    <span className={`font-mono text-sm px-2 py-1 rounded ${pctBgClass(calcPct(domain.correct, domain.total))}`}>
                                                        {fmtPct(calcPct(domain.correct, domain.total))}
                                                    </span>
                                                </div>
                                            </summary>
                                            <div className="mt-2 pl-2 sm:pl-4 border-l-2 border-gray-200 w-full max-w-full overflow-x-auto touch-pan-x">
                                                <Table headers={[t('shared_ui.participant_report.col_skill', 'Skill/Classification'), t('shared_ui.participant_report.col_performance', 'Performance'), "%"]}>
                                                    {Object.entries(domain.skills).map(([skill, data]) => {
                                                        const pct = calcPct(data.correct, data.total);
                                                        return (
                                                            <tr key={skill}>
                                                                <td className="p-2 border min-w-[200px]">{data.label}</td>
                                                                <td className="p-2 border text-center">{`${data.correct}/${data.total}`}</td>
                                                                <td className={`p-2 border font-mono text-center min-w-[80px] ${pctBgClass(pct)}`}>{fmtPct(pct)}</td>
                                                            </tr>
                                                        );
                                                    })}
                                                </Table>
                                            </div>
                                        </details>
                                    ))}
                                </div>)
                            ))
                        ) : (
                            detailedPerformance.map(domain => (
                                <details key={domain.label} className="bg-gray-50 p-3 rounded-lg w-full max-w-full min-w-0">
                                    <summary className="font-semibold cursor-pointer flex justify-between items-center flex-wrap gap-x-4">
                                        <span>{domain.label}</span>
                                        <div className="flex items-center gap-4 mt-2 sm:mt-0">
                                            <span className="text-sm font-normal text-gray-600">{t('shared_ui.participant_report.cases_n', 'Cases: {{count}}', { count: domain.totalCases })}</span>
                                            <span className={`font-mono text-sm px-2 py-1 rounded ${pctBgClass(course.course_type === 'EENC' || course.course_type === 'EmONC' ? calcPct(domain.score, domain.maxScore) : calcPct(domain.correct, domain.total))}`}>
                                                {fmtPct(course.course_type === 'EENC' || course.course_type === 'EmONC' ? calcPct(domain.score, domain.maxScore) : calcPct(domain.correct, domain.total))}
                                            </span>
                                        </div>
                                    </summary>
                                    <div className="mt-2 pl-2 sm:pl-4 border-l-2 border-gray-200 w-full max-w-full overflow-x-auto touch-pan-x">
                                        <Table headers={[t('shared_ui.participant_report.col_skill', 'Skill/Classification'), t('shared_ui.participant_report.col_performance', 'Performance'), "%"]}>
                                            {Object.entries(domain.skills).map(([skill, data]) => {
                                                const pct = course.course_type === 'EENC' || course.course_type === 'EmONC' ? calcPct(data.score, data.maxScore) : calcPct(data.correct, data.total);
                                                return (
                                                    <tr key={skill}>
                                                        <td className="p-2 border min-w-[200px]">{data.label}</td>
                                                        <td className="p-2 border text-center">{course.course_type === 'EENC' || course.course_type === 'EmONC' ? `${data.score}/${data.maxScore}` : `${data.correct}/${data.total}`}</td>
                                                        <td className={`p-2 border font-mono text-center min-w-[80px] ${pctBgClass(pct)}`}>{fmtPct(pct)}</td>
                                                    </tr>
                                                );
                                            })}
                                        </Table>
                                    </div>
                                </details>
                            ))
                        )}
                        </div>
                    </Card>
                )}

                {hasCaseData && (
                    <Card>
                        <h3 className="text-xl font-bold mb-4">{t('shared_ui.participant_report.all_cases_summary', 'All Cases Summary')}</h3>
                        
                        {course.course_type !== 'ICCM' && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-4 p-4 border rounded-lg bg-gray-50">
                                <FormGroup label={t('shared_ui.participant_report.filter_setting', 'Filter by Setting')}>
                                    <Select value={settingFilter} onChange={e => setSettingFilter(e.target.value)} className="w-full">
                                        <option value="all">{t('shared_ui.participant_report.all_settings', 'All Settings')}</option>
                                        <option value="OPD">{t('shared_ui.participant_report.opd', 'Out-Patient (OPD)')}</option>
                                        <option value="IPD">{t('shared_ui.participant_report.ipd', 'In-Patient (IPD)')}</option>
                                    </Select>
                                </FormGroup>
                                <FormGroup label={t('shared_ui.participant_report.filter_day', 'Filter by Day')}>
                                    <Select value={dayFilter} onChange={e => setDayFilter(e.target.value)} className="w-full">
                                        <option value="all">{t('shared_ui.participant_report.all_days', 'All Days')}</option>
                                        {uniqueCourseDays.map(day => (
                                            <option key={day} value={day}>{t('shared_ui.participant_report.day_n', 'Day {{day}}', { day })}</option>
                                        ))}
                                    </Select>
                                </FormGroup>
                                <FormGroup label={t('shared_ui.participant_report.filter_status', 'Filter by Status')}>
                                    <Select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-full">
                                        <option value="all">{t('shared_ui.participant_report.all_cases', 'All Cases')}</option>
                                        <option value="correct">{t('shared_ui.participant_report.correct_only', 'Correct Only')}</option>
                                        <option value="incorrect">{t('shared_ui.participant_report.incorrect_only', 'Incorrect Only')}</option>
                                    </Select>
                                </FormGroup>
                                <div className="flex items-end">
                                    <Button variant="secondary" className="w-full sm:w-auto" onClick={() => {
                                        setSettingFilter('all');
                                        setDayFilter('all');
                                        setStatusFilter('all');
                                    }}>{t('shared_ui.participant_report.reset_filters', 'Reset Filters')}</Button>
                                </div>
                            </div>
                        )}
                        {course.course_type === 'ICCM' && (
                             <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-4 p-4 border rounded-lg bg-gray-50">
                                <FormGroup label={t('shared_ui.participant_report.filter_day', 'Filter by Day')}>
                                    <Select value={dayFilter} onChange={e => setDayFilter(e.target.value)} className="w-full">
                                        <option value="all">{t('shared_ui.participant_report.all_days', 'All Days')}</option>
                                        {uniqueCourseDays.map(day => (
                                            <option key={day} value={day}>{t('shared_ui.participant_report.day_n', 'Day {{day}}', { day })}</option>
                                        ))}
                                    </Select>
                                </FormGroup>
                                <FormGroup label={t('shared_ui.participant_report.filter_status', 'Filter by Status')}>
                                    <Select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-full">
                                        <option value="all">{t('shared_ui.participant_report.all_cases', 'All Cases')}</option>
                                        <option value="correct">{t('shared_ui.participant_report.correct_only', 'Correct Only')}</option>
                                        <option value="incorrect">{t('shared_ui.participant_report.incorrect_only', 'Incorrect Only')}</option>
                                    </Select>
                                </FormGroup>
                                <div className="flex items-end sm:col-span-2 md:col-span-2">
                                    <Button variant="secondary" className="w-full sm:w-auto" onClick={() => {
                                        setDayFilter('all');
                                        setStatusFilter('all');
                                    }}>{t('shared_ui.participant_report.reset_filters', 'Reset Filters')}</Button>
                                </div>
                            </div>
                        )}


                        <div className="w-full max-w-full overflow-x-auto touch-pan-x">
                            <Table headers={[t('shared_ui.participant_report.col_case_no', 'Case #'), t('shared_ui.participant_report.col_age_group', 'Age Group'), ...(course.course_type !== 'ICCM' ? [centerNameLabel] : []), t('shared_ui.participant_report.col_day_of_course', 'Day of Course'), t('shared_ui.participant_report.col_overall_status', 'Overall Status'), t('shared_ui.participant_report.col_classifications', 'Classifications')]}>
                                {filteredCases.length > 0 ? (
                                    filteredCases.map((c, index) => {
                                        const caseObservations = observations.filter(obs => obs.caseId === c.id);
                                        const ageGroupLabel = c.age_group === 'LT2M' 
                                            ? t('shared_ui.participant_report.age_0_59d', '0-59 days') 
                                            : (c.age_group === 'GE2M_LE5Y' ? t('shared_ui.participant_report.age_2_59m', '2-59 months') : c.age_group || t('shared_ui.participant_report.na', 'N/A'));

                                        return (
                                            <tr key={c.id} className="hover:bg-gray-100 cursor-pointer" onClick={() => handleCaseClick(c)}>
                                                <td className="p-2 border align-top font-medium">{index + 1}</td>
                                                <td className="p-2 border align-top min-w-[100px]">{ageGroupLabel}</td>
                                                {course.course_type !== 'ICCM' && <td className="p-2 border align-top">{c.setting || t('shared_ui.participant_report.na', 'N/A')}</td>}
                                                <td className="p-2 border align-top text-center">{c.day_of_course || '1'}</td>
                                                <td className={`p-2 border align-top font-semibold min-w-[100px] ${c.is_correct ? 'text-green-600' : 'text-red-600'}`}>
                                                    {c.is_correct ? t('shared_ui.participant_report.correct', 'Correct') : t('shared_ui.participant_report.incorrect', 'Incorrect')}
                                                </td>
                                                <td className="p-2 border align-top min-w-[200px]">
                                                    {caseObservations.length > 0 ? (
                                                        <ul className="list-disc pl-5 space-y-1">
                                                            {caseObservations.map(obs => (
                                                                <li key={obs.id} className={obs.item_correct > 0 ? 'text-gray-700' : 'text-red-600 font-semibold'}>
                                                                    {obs.item_recorded}
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    ) : t('shared_ui.participant_report.no_classifications', 'No classifications recorded')}
                                                </td>
                                            </tr>
                                        );
                                    })
                                ) : (
                                    <tr>
                                        <td colSpan={course.course_type !== 'ICCM' ? 6 : 5} className="text-center p-4">
                                            <EmptyState message={t('shared_ui.participant_report.no_cases_filter', 'No cases match the current filters.')} />
                                        </td>
                                    </tr>
                                )}
                            </Table>
                        </div>
                    </Card>
                )}
            </div>
        </div>
    );
}
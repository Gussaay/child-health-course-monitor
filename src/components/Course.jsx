// src/components/Course.jsx
import React, { useState, useMemo, useRef, useEffect, useCallback, Suspense } from 'react';
import { subCourseKindOf, subCourseLabel, courseHasKind } from '../utils/subCourseKinds.js';
import { QRCodeCanvas } from 'qrcode.react';
import { 
    Button, Card, EmptyState, FormGroup, Input, PageHeader, 
    Select, Spinner, PageSkeleton, SkeletonTable, PhoneCards, Table, Modal, CardBody, CardFooter, Toast, FinalReportStatusBadges,
    PageTabs, FilterPanel, IS_NATIVE, PullToRefresh, FormActions, FormSection, FieldError, StepForm, useFullPageForm, MenuTile, MenuGrid, MENU_ICON_CLASS
} from './CommonComponents';

// --- Firebase Imports ---
import { db } from '../firebase';
import { doc, updateDoc, collection, getDocs } from 'firebase/firestore';

import { 
    getCourseById, 
    listHealthFacilities,
    upsertCourse,   
    deleteCourse,
    saveParticipantAndSubmitFacilityUpdate,
    upsertParticipantTest,
    listAllCourses,
    listFederalCoordinators,
    unapproveCourseCertificates,
    uploadFile,
    getParticipantById, 
    listAllParticipantsForCourse 
} from '../data.js'; 

import { DailyEvaluationShare } from './DailyEvaluation';
import TrainingLinkShare from '../training/TrainingLinkShare.jsx';
const TrainingActivityView = React.lazy(() => import('../training/TrainingActivityView.jsx'));
import { isTrainingMode } from '../training/trainingSession.js';
import { isOperationalGuideCourse } from './ExerciseMonitoring.jsx';
import { ParticipantsView, NameLanguageFields } from './Participants';
import { CourseTestForm } from './CourseTestForm'; 
import { CourseExercisesView } from './imnci';
const CpcmOsceView = React.lazy(() => import('./cpcm/CpcmOsceView')); 
// Lazy: the popup brings the PDF signing code with it.
const FinalReportQuickModal = React.lazy(() => import('./FinalReportManager').then(m => ({ default: m.FinalReportQuickModal })));
const FinalReportsDashboard = React.lazy(() => import('./FinalReportManager').then(m => ({ default: m.FinalReportsDashboard })));
import {
    STATE_LOCALITIES, JOB_TITLES_SSNC, JOB_TITLES_ETAT, JOB_TITLES_EMONC,
    COURSE_LEVELS, isFederalCourse, isFederalValue, getAllStateOptions, getLocalityOptionsForState,
    hasMentorshipForm, subCourseOfGroup, participantNameOnly
} from './constants.js';
import { 
    Users, Share2, UserPlus, CheckCircle, 
    FileText, Edit, Trash2, ExternalLink, Link as LinkIcon, Eye, BarChart2,
    AlertTriangle, Shield, Check, X, RefreshCw, Archive, ClipboardList,
    Award, FileSignature, Stamp, Upload, Lock, XCircle, QrCode, Send, Copy, Download,
    Activity, Siren, HeartPulse, Baby, MoreHorizontal, CalendarDays, ChevronDown, Search, Plus, ListChecks, ListTree, Settings2
} from 'lucide-react'; 
import { useDataCache } from '../DataContext'; 
import { useAuth } from '../hooks/useAuth'; 
import { Capacitor } from '@capacitor/core';
import { useTranslation } from 'react-i18next';

import SudanMap from '../SudanMap';
import CompiledReportView from './CompiledReportView.jsx';

import { 
    CertificateVerificationView, 
    PublicCertificateDownloadView, 
    PublicCourseCertificatesView, 
    CertificateApprovalsView 
} from './CertificateGenerator';
import { notify, confirmDialog, alertDialog } from './dialogs';
import { useStandardNames } from '../hooks/useNameRegistry';
import { useSubCourses } from '../hooks/useSubCourses';
import { withSavedSubCourse } from '../utils/subCourseCatalogue';
import SubCourseManager, { useCanManageSubCourses } from './SubCourseManager';
import { canonicalOptions } from '../utils/nameRegistry';
import { publicBaseUrl } from '../utils/publicLink';
import { useRememberedState } from '../utils/rememberedState';
import { countsForCoverage } from '../utils/coverageEligibility';
import { textIncludes, lowerText } from '../utils/textSearch';
import { facilitatorOptionsFor } from '../utils/facilitatorOptions';
import { participantPlace } from '../utils/participantAffiliation';
import { withoutPractice } from '../utils/practiceParticipants';
import { IS_EMONC_SITE, EMONC_COURSE_TYPES } from '../siteMode';
import { sendScopedNotification } from '../utils/scopedNotify';
import { usePageAddButton } from '../utils/pageChrome';
import { courseStateText, courseLocationText } from './constants';
import { courseStatesOf, courseLocalitiesOf, courseInStates, courseInLocalities, courseVisibleToUser } from '../utils/courseStateScope.js';

const CourseTypeReportView = React.lazy(() => import('./CourseTypeReportView.jsx'));
const AdvancedCourseActions = React.lazy(() => import('./AdvancedCourseActions.jsx'));
const CourseFormsEditor = React.lazy(() => import('./CourseFormsEditor.jsx'));
const DeletedItemsPanel = React.lazy(() => import('./DeletedItemsPanel.jsx'));
const ReportsView = React.lazy(() => import('./ReportsView').then(module => ({ default: module.ReportsView })));
const ObservationView = React.lazy(() => import('./MonitoringView').then(module => ({ default: module.ObservationView })));
const MentorshipMonitoringView = React.lazy(() => import('./MonitoringView').then(module => ({ default: module.MentorshipMonitoringView })));

// --- NEW EmONC FOLDER SUITE LAZY IMPORTS ---
const MaternalEmergencyMonitoring = React.lazy(() => import('./EmONC/MaternalEmergencyMonitoring').then(module => ({ default: module.MaternalEmergencyMonitoring })));
const NeonatalEmergencyMonitoring = React.lazy(() => import('./EmONC/NeonatalEmergencyMonitoring').then(module => ({ default: module.NeonatalEmergencyMonitoring })));

// --- BULLETPROOF FACILITATOR ID & SYNC MIGRATION MODAL ---
export function FacilitatorIdMigrationModal({ isOpen, onClose, onComplete }) {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(false);
    const [progressText, setProgressText] = useState('');

    const [allFacilitators, setAllFacilitators] = useState([]);
    const [rawCourses, setRawCourses] = useState([]);

    const [autoMappings, setAutoMappings] = useState({});
    const [manualMappings, setManualMappings] = useState({});
    const [unmatchedList, setUnmatchedList] = useState([]);
    const [outdatedCoursesCount, setOutdatedCoursesCount] = useState(0);

    useEffect(() => {
        if (isOpen) {
            analyzeData();
        } else {
            setAutoMappings({});
            setManualMappings({});
            setUnmatchedList([]);
            setAllFacilitators([]);
            setRawCourses([]);
            setOutdatedCoursesCount(0);
        }
    }, [isOpen]);

    const analyzeData = async () => {
        setLoading(true);
        setProgressText(t('course_page.migration.fetching', 'Fetching database records...'));
        try {
            const facSnap = await getDocs(collection(db, "facilitators"));
            const facs = [];
            facSnap.forEach(d => facs.push({ id: d.id, ...d.data() }));
            
            const crsSnap = await getDocs(collection(db, "courses"));
            const crs = [];
            crsSnap.forEach(d => crs.push({ id: d.id, ...d.data() }));
            
            setAllFacilitators(facs.sort((a,b) => (a.name || '').localeCompare(b.name || '')));
            setRawCourses(crs);

            setProgressText(t('course_page.migration.analyzing', 'Analyzing names and checking for outdated records...'));

            const uniqueNamesInCourses = new Set();
            let outdatedSyncNeeded = 0;

            crs.forEach(course => {
                let hasOutdated = false;
                const checkOutdated = (id, str) => {
                    if (id && str) {
                        const f = facs.find(x => x.id === id);
                        if (f && f.name !== str) return true;
                    }
                    return false;
                };

                if (course.director && !course.directorId) uniqueNamesInCourses.add(course.director);
                if (course.clinical_instructor && !course.clinical_instructorId) uniqueNamesInCourses.add(course.clinical_instructor);
                
                if (Array.isArray(course.facilitators) && (!course.facilitatorIds || course.facilitatorIds.length === 0)) {
                    course.facilitators.forEach(f => uniqueNamesInCourses.add(f));
                }

                if (Array.isArray(course.facilitatorAssignments)) {
                    course.facilitatorAssignments.forEach(a => {
                        if (a.name && !a.facilitatorId) uniqueNamesInCourses.add(a.name);
                        if (checkOutdated(a.facilitatorId, a.name)) hasOutdated = true;
                    });
                }
                
                if (checkOutdated(course.directorId, course.director)) hasOutdated = true;
                if (checkOutdated(course.clinical_instructorId, course.clinical_instructor)) hasOutdated = true;
                
                if (hasOutdated) outdatedSyncNeeded++;
            });

            setOutdatedCoursesCount(outdatedSyncNeeded);

            const autoMap = {};
            const unmatched = [];

            const normalize = str => str.toLowerCase().replace(/[^a-z0-9]/g, '');

            uniqueNamesInCourses.forEach(rawName => {
                if (!rawName) return;
                const clean = rawName.toLowerCase().trim();
                const norm = normalize(rawName);
                
                let match = facs.find(f => f.name?.toLowerCase().trim() === clean || f.arabicName?.trim() === clean);
                
                if (!match) {
                    match = facs.find(f => {
                        const fNameNorm = normalize(f.name || '');
                        if (fNameNorm.length < 4 || norm.length < 4) return false;
                        return fNameNorm === norm || fNameNorm.includes(norm) || norm.includes(fNameNorm);
                    });
                }

                if (match) {
                    autoMap[rawName] = { id: match.id, name: match.name };
                } else {
                    unmatched.push(rawName);
                }
            });

            setAutoMappings(autoMap);
            setUnmatchedList(unmatched);

        } catch (error) {
            notify(t('course_page.migration.error_analyzing', 'Error analyzing data: {{message}}', { message: error.message }));
        } finally {
            setLoading(false);
        }
    };

    const handleManualMapChange = (unmatchedName, facId) => {
        const fac = allFacilitators.find(f => f.id === facId);
        if (fac) {
            setManualMappings(prev => ({ ...prev, [unmatchedName]: { id: fac.id, name: fac.name } }));
        } else {
            setManualMappings(prev => {
                const next = {...prev};
                delete next[unmatchedName];
                return next;
            });
        }
    };

    const applyMigration = async () => {
        setLoading(true);
        const combinedMapping = { ...autoMappings, ...manualMappings };
        
        try {
            let updatedCount = 0;
            
            for (let i = 0; i < rawCourses.length; i++) {
                const course = rawCourses[i];
                setProgressText(t('course_page.migration.updating_course', 'Updating course {{current}} of {{total}}...', { current: i + 1, total: rawCourses.length }));
                
                let needsUpdate = false;
                let updates = {};

                const getMatchedFac = (n) => n ? combinedMapping[n] : null;
                const getFacById = (id) => allFacilitators.find(f => f.id === id);

                // BULLETPROOF LOGIC: Manual maps override everything.
                
                // 1. Director
                const mappedDir = getMatchedFac(course.director);
                if (mappedDir) {
                    if (course.directorId !== mappedDir.id || course.director !== mappedDir.name) {
                        updates.directorId = mappedDir.id; updates.director = mappedDir.name; needsUpdate = true;
                    }
                } else if (course.directorId) {
                    const f = getFacById(course.directorId);
                    if (f && f.name !== course.director) { updates.director = f.name; needsUpdate = true; }
                }
                // A spelling fix is the same person: keep the certificate's
                // approved-director record in step so their signature still prints.
                if (updates.director && course.approvedDirectorName
                    && course.approvedDirectorName.trim().toLowerCase() === (course.director || '').trim().toLowerCase()) {
                    updates.approvedDirectorName = updates.director;
                }

                // 2. Clinical
                const mappedClin = getMatchedFac(course.clinical_instructor);
                if (mappedClin) {
                    if (course.clinical_instructorId !== mappedClin.id || course.clinical_instructor !== mappedClin.name) {
                        updates.clinical_instructorId = mappedClin.id; updates.clinical_instructor = mappedClin.name; needsUpdate = true;
                    }
                } else if (course.clinical_instructorId) {
                    const f = getFacById(course.clinical_instructorId);
                    if (f && f.name !== course.clinical_instructor) { updates.clinical_instructor = f.name; needsUpdate = true; }
                }

                // 3. Assignments
                if (Array.isArray(course.facilitatorAssignments)) {
                    let changed = false;
                    const newAssignments = course.facilitatorAssignments.map(ass => {
                        const m = getMatchedFac(ass.name);
                        if (m) {
                            if (ass.facilitatorId !== m.id || ass.name !== m.name) {
                                changed = true; return { ...ass, facilitatorId: m.id, name: m.name };
                            }
                        } else if (ass.facilitatorId) {
                            const f = getFacById(ass.facilitatorId);
                            if (f && f.name !== ass.name) { changed = true; return { ...ass, name: f.name }; }
                        }
                        return ass;
                    });
                    
                    if (changed) { 
                        updates.facilitatorAssignments = newAssignments; 
                        updates.facilitatorIds = newAssignments.map(a => a.facilitatorId).filter(Boolean);
                        updates.facilitators = newAssignments.map(a => a.name).filter(Boolean);
                        needsUpdate = true;
                    }
                } else if (Array.isArray(course.facilitators)) {
                    let newNames = [];
                    let newIds = [];
                    let changed = false;
                    course.facilitators.forEach(fName => {
                        const m = getMatchedFac(fName);
                        if (m) { newIds.push(m.id); newNames.push(m.name); changed = true; }
                        else { newNames.push(fName); } 
                    });
                    if (changed) {
                        updates.facilitators = newNames;
                        updates.facilitatorIds = newIds;
                        needsUpdate = true;
                    }
                }

                if (needsUpdate) {
                    await updateDoc(doc(db, "courses", course.id), updates);
                    updatedCount++;
                }
            }

            notify(t('course_page.migration.success', 'Success! Updated {{count}} courses. Both IDs and Names have been permanently synchronized.', { count: updatedCount }));
            if (onComplete) onComplete();
            onClose();

        } catch (err) {
            notify(t('course_page.migration.error_applying', 'Error applying migration: {{message}}', { message: err.message }));
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={loading ? null : onClose} title={t('course_page.migration.title', 'Total Synchronization Tool')} size="2xl">
            <CardBody className="p-6">
                {loading ? (
                    <div className="flex flex-col items-center justify-center p-10">
                        <Spinner size="lg" />
                        <p className="mt-4 text-gray-600 font-medium">{progressText}</p>
                    </div>
                ) : (
                    <div className="space-y-6">
                        <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg">
                            <h4 className="font-bold text-blue-800 text-lg">{t('course_page.migration.analysis_complete', 'Analysis Complete')}</h4>
                            <ul className="list-disc pl-5 mt-2 text-blue-700">
                                <li>{t('course_page.migration.found_outdated', 'Found {{count}} courses where the stored name is outdated and needs syncing with the current ID.', { count: outdatedCoursesCount })}</li>
                                <li>{t('course_page.migration.found_auto', 'Found {{count}} historical names missing an ID that can be auto-linked.', { count: Object.keys(autoMappings).length })}</li>
                            </ul>
                        </div>

                        {unmatchedList.length > 0 ? (
                            <div className="bg-yellow-50 border border-yellow-200 p-4 rounded-lg mt-4 max-h-96 overflow-y-auto">
                                <h4 className="font-bold text-yellow-800 mb-2">{t('course_page.migration.unmatched_title', 'Unmatched Names (Manual Mapping Required)')}</h4>
                                <p className="text-sm text-yellow-700 mb-4">{t('course_page.migration.unmatched_help', 'Because spelling or spacing differs (e.g., "Alaeldein" vs "Alaeldin"), the system skipped these names to be safe.')} <strong>{t('course_page.migration.unmatched_must_select', 'You must select the correct facilitator below for their dashboard scores to update.')}</strong></p>
                                
                                <div className="border border-yellow-300 rounded overflow-hidden">
                                    <table className="w-full text-sm text-start">
                                        <thead className="bg-yellow-100 text-yellow-800 border-b border-yellow-300">
                                            <tr>
                                                <th className="p-2 w-1/2">{t('course_page.migration.col_historical', 'Historical Name (Old Course)')}</th>
                                                <th className="p-2 w-1/2">{t('course_page.migration.col_map_to', 'Map to Current Facilitator')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-yellow-200 bg-white">
                                            {unmatchedList.map(uName => (
                                                <tr key={uName} className="hover:bg-yellow-50">
                                                    <td className="p-2 font-medium text-gray-800">{uName}</td>
                                                    <td className="p-2">
                                                        <Select 
                                                            value={manualMappings[uName]?.id || ''} 
                                                            onChange={(e) => handleManualMapChange(uName, e.target.value)}
                                                            className="w-full py-1 text-sm border-yellow-300"
                                                        >
                                                            <option value="">{t('course_page.migration.leave_unmapped', '-- Leave Unmapped --')}</option>
                                                            {allFacilitators.map(f => (
                                                                <option key={f.id} value={f.id}>{f.name} {f.arabicName ? `(${f.arabicName})` : ''}</option>
                                                            ))}
                                                        </Select>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-green-50 border border-green-200 p-4 rounded-lg text-green-800 font-medium">
                                <CheckCircle className="inline me-2" />
                                {t('course_page.migration.all_matched', 'All names found perfectly matched current facilitators!')}
                            </div>
                        )}
                    </div>
                )}
            </CardBody>
            <CardFooter className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onClose} disabled={loading}>{t('course_page.buttons.cancel', 'Cancel')}</Button>
                <Button variant="success" onClick={applyMigration} disabled={loading}>
                    {t('course_page.migration.confirm_sync', 'Confirm & Sync All Records')}
                </Button>
            </CardFooter>
        </Modal>
    );
}
// --- END ADVANCED FACILITATOR ID MIGRATION MODAL ---


// Helper functions 
const IccmIcon = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline><path d="M12 9v6"></path><path d="M9 12h6"></path></svg>;
const IpcIcon = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="M12 11v4"></path><path d="M10 13h4"></path></svg>;
const NewbornIcon = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9c0-2-1.5-3.5-4-3.5C7.5 5.5 6 7 6 9c0 1.5.5 2.5 1 3.5h0l-1 4.5h10L17 17l-1-4.5h0c.5-1 1-2.5 1-3.5z"></path><path d="M12 18h.01"></path><path d="M10.5 21v-1.5h3V21"></path></svg>;


export const PublicParticipantRegistrationModal = ({ isOpen, onClose, course, onSuccess }) => {
    const { t, i18n } = useTranslation();
    const L = (ar, en) => (i18n.language === 'ar' ? ar : en);
    const [name, setName] = useState('');
    // The name in each language, for the certificate in that language.
    const [nameEn, setNameEn] = useState('');
    const [nameAr, setNameAr] = useState('');
    const [phone, setPhone] = useState('');
    const [jobTitle, setJobTitle] = useState('');
    const [group, setGroup] = useState('Group A');
    const isFederal = useMemo(() => isFederalCourse(course), [course]);

    // THE GROUPS THIS COURSE ACTUALLY HAS, each labelled with the part it sits.
    //
    // This used to offer A, B, C and D always, with nothing to say what any of
    // them meant. On an EmONC course Group A is the maternal part and Group B
    // the newborn part — the course says so when it is set up — and a
    // participant picking blind landed in the wrong one, which is how people
    // ended up in the maternal group and then absent from the newborn
    // observer's list. Showing the sub-course beside the letter makes the
    // choice answerable, and offering only the assigned groups stops anyone
    // registering into a group that does not exist.
    const groupOptions = useMemo(() => {
        const assigned = [...new Set((course?.facilitatorAssignments || [])
            .map((a) => a?.group).filter(Boolean))].sort();
        const letters = assigned.length ? assigned : ['Group A', 'Group B', 'Group C', 'Group D'];
        return letters.map((g) => {
            const sub = subCourseOfGroup(course, g);
            return { value: g, label: sub ? `${g} — ${subCourseLabel(sub, course?.course_type)}` : g };
        });
    }, [course]);

    // Keep the selection on a group that is really offered.
    useEffect(() => {
        if (groupOptions.length && !groupOptions.some((o) => o.value === group)) {
            setGroup(groupOptions[0].value);
        }
    }, [groupOptions, group]);

    const courseStates = useMemo(
        () => course?.states || (course?.state ? String(course.state).split(',').map(s => s.trim()).filter(Boolean) : []),
        [course]
    );
    const courseLocalities = useMemo(
        () => course?.localities || (course?.locality ? String(course.locality).split(',').map(l => l.trim()).filter(Boolean) : []),
        [course]
    );

    // Federal course => every state is selectable. Otherwise only the course's own state(s).
    const stateOptions = useMemo(
        () => (isFederal ? getAllStateOptions() : courseStates.filter(s => !isFederalValue(s))),
        [isFederal, courseStates]
    );

    const [regState, setRegState] = useState((!isFederal && courseStates.length === 1 && !isFederalValue(courseStates[0])) ? courseStates[0] : '');
    const [regLocality, setRegLocality] = useState((!isFederal && courseLocalities.length === 1 && !isFederalValue(courseLocalities[0])) ? courseLocalities[0] : '');

    const localityOptions = useMemo(() => {
        if (!regState) return [];
        const all = getLocalityOptionsForState(regState);
        if (isFederal) return all;
        return all.filter(l => courseLocalities.includes(l.en) || courseLocalities.includes(l.ar));
    }, [regState, isFederal, courseLocalities]);

    const [facilityId, setFacilityId] = useState('');
    const [facilityName, setFacilityName] = useState(''); 
    // Where the person comes from: a health facility (the usual case) or a
    // programme such as the National Child Health Program, whose staff belong
    // to no facility. Village-based packages (ICCM / CPCM) and Program
    // Management keep their own rules.
    const [affiliation, setAffiliation] = useState('facility');
    const [programName, setProgramName] = useState('');
    const canChooseProgram = !['ICCM', 'Comprehensive Package For Community Midwives', 'Program Management'].includes(course?.course_type);
    const fromProgram = canChooseProgram && affiliation === 'program';
    
    const [facilities, setFacilities] = useState([]);
    const [selectedFacility, setSelectedFacility] = useState(null);
    const [loadingFacilities, setLoadingFacilities] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');
    const [isFacilitySelectorOpen, setIsFacilitySelectorOpen] = useState(false);

    const jobOptions = useMemo(() => {
        if (course.course_type === 'ETAT') return JOB_TITLES_ETAT;
        if (course.course_type === 'EmONC') return JOB_TITLES_EMONC;
        if (course.course_type === 'Small & Sick Newborn' || course.course_type === 'SSNC') return JOB_TITLES_SSNC;
        if (course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives') 
            return ["قابلة مجتمع", "زائرة صحية", "طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
        return ["طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون", "أخرى"]; 
    }, [course.course_type]);

    useEffect(() => {
        if (regState && regLocality && isOpen) {
            setLoadingFacilities(true);
            listHealthFacilities({ state: regState, locality: regLocality }, 'server')
                .then(data => setFacilities(data))
                .catch(err => console.error("Failed to load facilities", err))
                .finally(() => setLoadingFacilities(false));
        } else {
            setFacilities([]);
        }
    }, [regState, regLocality, isOpen]);

    const handleSave = async () => {
        setError('');
        const showError = (msg) => { setError(msg); alertDialog(msg, { title: t('course_page.registration.not_saved', 'Registration not saved') }); };
        if (!name.trim()) return showError(t('course_page.registration.err_name', 'Name is required. Enter your full name.'));
        if (!phone.trim()) return showError(t('course_page.registration.err_phone', 'Phone is required. Enter your phone number.'));
        if (!jobTitle) return showError(t('course_page.registration.err_job', 'Job Title is required. Choose your job title from the list.'));
        if (!regState) return showError(t('course_page.registration.err_state', 'State is required. Choose your state.'));
        if (!regLocality) return showError(t('course_page.registration.err_locality', 'Locality is required. Choose your locality.'));
        if (fromProgram && !programName.trim()) return showError(t('course_page.registration.err_program', 'Program name is required.'));
        if (!fromProgram && !facilityId) return showError(t('course_page.registration.err_facility', 'Facility is required. Choose your facility from the list.')); 

        setIsSaving(true);
        try {
            const place = participantPlace({ fromProgram, centerName: facilityName, programName, facilityId });
            const printed = { name: name.trim(), nameEn: nameEn.trim(), nameAr: nameAr.trim() };
            const participantData = {
                name: name.trim(),
                nameEn: participantNameOnly(printed, 'en'),
                nameAr: participantNameOnly(printed, 'ar'),
                phone: phone.trim(),
                job_title: jobTitle,
                group: group,
                // Recorded from the group, not asked for. Registration never
                // set imci_sub_type at all, so every public registration
                // arrived with a blank sub-course and the reports, certificates
                // and monitoring pickers each had to guess at it separately.
                ...(subCourseOfGroup(course, group)
                    ? { imci_sub_type: subCourseOfGroup(course, group) } : {}),
                state: regState,
                locality: regLocality,
                center_name: place.center_name, 
                program: place.program,
                courseId: course.id,
                facilityId: place.facilityId 
            };

            const isImnci = course.course_type === 'IMNCI';
            const isEenc = course.course_type === 'EENC';
            const isEtat = course.course_type === 'ETAT';
            const isSsnc = course.course_type === 'SSNC' || course.course_type === 'Small & Sick Newborn';
            const isIpc = course.course_type === 'IPC';

            let facilityUpdatePayload = null;

            if (!fromProgram && (isImnci || isEenc || isEtat || isSsnc || isIpc) && selectedFacility && !selectedFacility.id.startsWith('pending_')) {
                const staffField = isEtat ? 'critical_staff' 
                                 : (isSsnc || isIpc) ? 'neonatal_staff' 
                                 : isEenc ? 'eenc_staff' 
                                 : 'imnci_staff';

                const staffMemberData = { 
                    name: name.trim(), 
                    job_title: jobTitle, 
                    phone: phone.trim(), 
                    is_trained: 'Yes', 
                    training_date: course.start_date || '' 
                };
                
                let existingStaff = [];
                try {
                    existingStaff = selectedFacility[staffField] ? (typeof selectedFacility[staffField] === 'string' ? JSON.parse(selectedFacility[staffField]) : JSON.parse(JSON.stringify(selectedFacility[staffField]))) : [];
                    if (!Array.isArray(existingStaff)) existingStaff = [];
                } catch (e) { existingStaff = []; }

                let updatedStaffList = [...existingStaff];
                const existingIndex = updatedStaffList.findIndex(staff => staff.name === staffMemberData.name || (staff.phone && staff.phone === staffMemberData.phone));
                
                if (existingIndex > -1) updatedStaffList[existingIndex] = staffMemberData; 
                else updatedStaffList.push(staffMemberData);

                const baseFacilityPayload = isImnci ? {
                    'هل_المؤسسة_تعمل': 'Yes', 
                    'وجود_العلاج_المتكامل_لامراض_الطفولة': 'Yes'
                } : {};

                facilityUpdatePayload = { 
                    ...selectedFacility, 
                    ...baseFacilityPayload, 
                    id: selectedFacility.id, 
                    date_of_visit: new Date().toISOString().split('T')[0], 
                    [staffField]: updatedStaffList 
                };
            }

            await saveParticipantAndSubmitFacilityUpdate(participantData, facilityUpdatePayload, 'Public Form');
            
            if (onSuccess) onSuccess(participantData);
            onClose();
        } catch (err) {
            // Someone registering themselves cannot ask for a re-add approval,
            // so a clash with a deleted record sends them to the organisers.
            const message = err?.code === 'DUPLICATE_PHONE' && err.isDeleted
                ? t('course_page.registration.err_duplicate_phone', 'Phone number {{phone}} was already registered in this course. Please contact the course coordinator to be added again.', { phone: err.phone })
                : err.message;
            setError(message);
            alertDialog(message, { title: t('course_page.registration.not_saved', 'Registration not saved') });
        } finally {
            setIsSaving(false);
        }
    };

    const handleFacilitySelect = (fac) => {
        setFacilityId(fac.id);
        setFacilityName(fac['اسم_المؤسسة'] || '');
        setSelectedFacility(fac); 
        setIsFacilitySelectorOpen(false);
    };

    return (
        <Modal isOpen={isOpen} onClose={isSaving ? null : onClose} title={t('course_page.registration.register_new', 'Register New Participant')} size="lg">
            <CardBody className="p-6">
                {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded border border-red-200">{error}</div>}
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormGroup label={t('course_page.registration.full_name', 'Full Name')}>
                        <Input disabled={isSaving} value={name} onChange={e => setName(e.target.value)} placeholder={t('course_page.registration.enter_full_name', 'Enter full name')} />
                    </FormGroup>
                    <FormGroup label={t('course_page.registration.phone_number', 'Phone Number')}>
                        <Input disabled={isSaving} type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="0xxxxxxxxx" />
                    </FormGroup>
                    <div className="md:col-span-2">
                        <NameLanguageFields name={name} nameEn={nameEn} nameAr={nameAr} setNameEn={setNameEn} setNameAr={setNameAr} disabled={isSaving} L={L} />
                    </div>
                    
                    <FormGroup label={t('course_page.registration.job_title', 'Job Title')}>
                        <Select disabled={isSaving} value={jobTitle} onChange={e => setJobTitle(e.target.value)}>
                            <option value="">{t('course_page.registration.select_job', '-- Select Job --')}</option>
                            {jobOptions.map(j => <option key={j} value={j}>{j}</option>)}
                        </Select>
                    </FormGroup>

                    <FormGroup label={t('course_page.registration.group', 'Group')}>
                        <Select disabled={isSaving} value={group} onChange={e => setGroup(e.target.value)}>
                            {groupOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </Select>
                    </FormGroup>

                    <FormGroup label={t('course_page.registration.state', 'State')}>
                        <Select
                            disabled={isSaving || (!isFederal && stateOptions.length <= 1)}
                            value={regState}
                            onChange={e => {
                                setRegState(e.target.value);
                                setRegLocality('');
                                setFacilityName('');
                                setFacilityId('');
                                setSelectedFacility(null);
                            }}
                        >
                            <option value="">{t('course_page.registration.select_state', '-- Select State --')}</option>
                            {stateOptions.map(s => <option key={s} value={s}>{s}</option>)}
                        </Select>
                    </FormGroup>

                    <FormGroup label={t('course_page.registration.locality', 'Locality')}>
                        <Select
                            disabled={isSaving || !regState}
                            value={regLocality}
                            onChange={e => {
                                setRegLocality(e.target.value);
                                setFacilityName('');
                                setFacilityId('');
                                setSelectedFacility(null);
                            }}
                        >
                            <option value="">{t('course_page.registration.select_locality', '-- Select Locality --')}</option>
                            {localityOptions.map(l => <option key={l.en} value={l.en}>{l.en}</option>)}
                        </Select>
                    </FormGroup>

                    {canChooseProgram && (
                        <FormGroup label={t('course_page.registration.participant_from', 'Participant from')}>
                            <Select disabled={isSaving} value={affiliation} onChange={e => {
                                const v = e.target.value;
                                setAffiliation(v);
                                if (v === 'program') { setFacilityName(''); setFacilityId(''); setSelectedFacility(null); setIsFacilitySelectorOpen(false); }
                            }}>
                                <option value="facility">{t('course_page.registration.from_facility', 'Health facility')}</option>
                                <option value="program">{t('course_page.registration.from_program', 'A programme (e.g. National Child Health Program)')}</option>
                            </Select>
                        </FormGroup>
                    )}

                    {fromProgram ? (
                    <FormGroup label={t('course_page.registration.program_name', 'Program name')}>
                        <Input disabled={isSaving} value={programName} onChange={e => setProgramName(e.target.value)} placeholder={t('course_page.registration.program_placeholder', 'e.g. National Child Health Program')} list="registration-program-suggestions" />
                        <datalist id="registration-program-suggestions"><option value="National Child Health Program" /></datalist>
                    </FormGroup>
                    ) : (
                    <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('course_page.registration.health_facility_in', 'Health Facility (in {{locality}})', { locality: regLocality || '\u2014' })}
                        </label>
                        
                        <div className="relative">
                            <Input 
                                value={facilityName} 
                                onChange={(e) => {
                                    setFacilityName(e.target.value);
                                    setFacilityId(''); 
                                    setSelectedFacility(null);
                                    setIsFacilitySelectorOpen(true);
                                }}
                                onFocus={() => setIsFacilitySelectorOpen(true)}
                                placeholder={t('course_page.registration.search_facility', 'Search facility name...')}
                                disabled={loadingFacilities || isSaving || !regLocality}
                            />
                            {loadingFacilities && <div className="absolute right-3 top-2.5"><Spinner size="sm" /></div>}
                            
                            {isFacilitySelectorOpen && !isSaving && (
                                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-48 overflow-y-auto">
                                    {facilities.length > 0 ? (
                                        facilities
                                            .filter(f => (f['اسم_المؤسسة'] || '').toLowerCase().includes(facilityName.toLowerCase()))
                                            .map(f => (
                                                <div 
                                                    key={f.id} 
                                                    className="p-2 cursor-pointer hover:bg-gray-100"
                                                    onClick={() => handleFacilitySelect(f)}
                                                >
                                                    {f['اسم_المؤسسة']}
                                                </div>
                                            ))
                                    ) : (
                                        <div className="p-2 text-gray-500">{t('course_page.registration.no_facilities', 'No facilities found.')}</div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                    )}
                </div>
            </CardBody>
            <CardFooter className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onClose} disabled={isSaving}>{t('course_page.buttons.cancel', 'Cancel')}</Button>
                <Button onClick={handleSave} disabled={isSaving}>
                    {isSaving ? <Spinner size="sm" /> : t('course_page.registration.register_save', 'Register & Save')}
                </Button>
            </CardFooter>
        </Modal>
    );
};

export function PublicParticipantRegistrationView({ courseId }) {
    const { t } = useTranslation();
    const [course, setCourse] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [showModal, setShowModal] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');

    useEffect(() => {
        getCourseById(courseId, 'server')
            .then(data => {
                if (!data) throw new Error("Course not found");
                setCourse(data);
            })
            .catch(err => setError(err.message))
            .finally(() => setLoading(false));
    }, [courseId]);

    if (loading) return <PageSkeleton />;
    if (error) return <EmptyState message={error} />;
    if (!course) return <EmptyState message={t('course_page.registration.course_unavailable', 'Course data unavailable')} />;

    if (successMessage) {
        return (
            <div className="max-w-md mx-auto mt-10 p-6 bg-white rounded-lg shadow-lg text-center">
                <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-green-100 mb-4">
                    <CheckCircle className="h-10 w-10 text-green-600" />
                </div>
                <h2 className="text-2xl font-bold text-gray-800 mb-2">{t('course_page.registration.successful', 'Registration Successful')}</h2>
                <p className="text-gray-600 mb-6">{successMessage}</p>
                <Button onClick={() => setSuccessMessage('')}>{t('course_page.registration.register_another', 'Register Another Participant')}</Button>
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto mt-6 p-4">
            <Card className="text-center p-8">
                <div className="mx-auto h-20 w-20 bg-sky-100 rounded-full flex items-center justify-center mb-6">
                    <UserPlus className="h-10 w-10 text-sky-600" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('course_page.registration.course_registration', 'Course Registration')}</h1>
                <p className="text-lg text-gray-600 mb-1">{course.course_type}</p>
                <p className="text-sm text-gray-500 mb-8">{courseLocationText(course)} ({course.start_date})</p>

                <div className="bg-blue-50 border border-blue-200 rounded p-4 mb-6 text-start text-sm text-blue-800">
                    <p><strong>{t('course_page.registration.note', 'Note:')}</strong> {t('course_page.registration.note_text', 'Use this form to register yourself or a participant if you are not already on the list.')}</p>
                </div>

                <Button size="lg" className="w-full justify-center" onClick={() => setShowModal(true)}>
                    {t('course_page.registration.register_new', 'Register New Participant')}
                </Button>
            </Card>

            <PublicParticipantRegistrationModal 
                isOpen={showModal}
                onClose={() => setShowModal(false)}
                course={course}
                onSuccess={(participant) => {
                    setSuccessMessage(t('course_page.registration.success_registered', 'Successfully registered {{name}}.', { name: participant.name }));
                    setShowModal(false);
                }}
            />
        </div>
    );
}

// Course packages, as the same tile the main menu uses: a short name the eye
// can find at once, with the number of courses under it. The full name is the
// tile's tooltip.
const coursePackages = (t) => [
    ['IMNCI', 'IMNCI'], ['ICCM', 'iCCM'],
    ['Comprehensive Package For Community Midwives', t('course_page.packages.short.midwives', 'Community Midwives')],
    ['ETAT', 'ETAT'], ['EmONC', 'EmONC'], ['IPC', 'IPC'],
    ['Small & Sick Newborn', t('course_page.packages.short.ssnc', 'Small & Sick Newborn')],
    ['Program Management', t('course_page.packages.program_management', 'Program Management')],
].map(([key, label]) => ({ key, label })).filter(it => !IS_EMONC_SITE || it.key === 'EmONC');

const Landing = React.memo(function Landing({ active, onPick, counts }) {
    const { t } = useTranslation();
    const items = [
        { key: 'IMNCI', short: 'IMNCI', icon: Activity, title: t('course_page.packages.imnci', 'Integrated Management of Newborn and Childhood Illnesses (IMNCI)') },
        { key: 'ICCM', short: 'iCCM', iconNode: <IccmIcon className={MENU_ICON_CLASS} />, title: t('course_page.packages.iccm', 'Integrated Community case management for under 5 children (iCCM)') },
        { key: 'Comprehensive Package For Community Midwives', short: t('course_page.packages.short.midwives', 'Community Midwives'), icon: Users, title: t('course_page.packages.midwives', 'Comprehensive Package For Community Midwives') },
        { key: 'ETAT', short: 'ETAT', icon: Siren, title: t('course_page.packages.etat', 'Emergency Triage, Assessment & Treatment (ETAT)') },
        { key: 'EmONC', short: 'EmONC', icon: HeartPulse, title: t('course_page.packages.emonc', 'Emergency Obstetric and Newborn Care (EmONC)') },
        { key: 'IPC', short: 'IPC', iconNode: <IpcIcon className={MENU_ICON_CLASS} />, title: t('course_page.packages.ipc', 'Infection Prevention & Control (Neonatal Unit)') },
        { key: 'Small & Sick Newborn', short: t('course_page.packages.short.ssnc', 'Small & Sick Newborn'), icon: Baby, title: t('course_page.packages.ssnc', 'Small & Sick Newborn Case Management') },
        { key: 'Program Management', short: t('course_page.packages.program_management', 'Program Management'), icon: ClipboardList, title: t('course_page.packages.program_management', 'Program Management') },
    ].filter(it => !IS_EMONC_SITE || it.key === 'EmONC');

    return (
        <Card className="p-3 md:p-6">
            <PageHeader title={t('course_page.packages.select_title', 'Select a Course Package')} subtitle={t('course_page.packages.select_subtitle', 'Choose a monitoring package to begin.')} />
            <MenuGrid columns="sm:grid-cols-3 lg:grid-cols-4">
                {items.map(it => (
                    <MenuTile
                        key={it.key}
                        icon={it.icon}
                        iconNode={it.iconNode}
                        label={it.short}
                        title={it.title}
                        hint={counts ? t('course_page.packages.n_courses', '{{count}} courses', { count: counts[it.key] || 0 }) : undefined}
                        active={active === it.key}
                        onClick={() => onPick(it.key)}
                    />
                ))}
            </MenuGrid>
        </Card>
    );
});


// --- QR Code Share Modal ---
function QRShareModal({ isOpen, onClose, url, title }) {
    const { t } = useTranslation();
    const qrCanvasRef = useRef(null);

    const handleCopyLink = async () => {
        try { await navigator.clipboard.writeText(url); notify(t('course_page.share.link_copied_clipboard', 'Link copied to clipboard!')); }
        catch { notify(t('course_page.share.copy_failed', 'Failed to copy link.')); }
    };

    const handleOpenLink = () => { window.open(url, '_blank'); };

    const handleShareLink = async () => {
        if (navigator.share) {
            try { await navigator.share({ title: title || 'Shared Link', url }); }
            catch (e) { if (e.name !== 'AbortError') handleCopyLink(); }
        } else { handleCopyLink(); }
    };

    const handleShareQR = async () => {
        try {
            const canvas = qrCanvasRef.current?.querySelector('canvas');
            if (!canvas) return;
            // Create a new canvas with padding and title
            const outCanvas = document.createElement('canvas');
            const padding = 32;
            outCanvas.width = canvas.width + padding * 2;
            outCanvas.height = canvas.height + padding * 2 + 40;
            const ctx = outCanvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
            ctx.drawImage(canvas, padding, padding);
            ctx.fillStyle = '#374151';
            ctx.font = 'bold 14px sans-serif';
            ctx.textAlign = 'center';
            const label = title || 'Scan to open';
            ctx.fillText(label.length > 45 ? label.slice(0, 45) + '…' : label, outCanvas.width / 2, canvas.height + padding + 28);

            const dataUrl = outCanvas.toDataURL('image/png');
            if (navigator.share && navigator.canShare) {
                const res = await fetch(dataUrl);
                const blob = await res.blob();
                const file = new File([blob], 'qr-code.png', { type: 'image/png' });
                if (navigator.canShare({ files: [file] })) {
                    await navigator.share({ files: [file], title: title || 'QR Code' });
                    return;
                }
            }
            // Fallback: download
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = 'qr-code.png';
            a.click();
        } catch (e) {
            console.error('QR share error:', e);
        }
    };

    if (!isOpen) return null;
    return (
        <Modal isOpen={isOpen} onClose={onClose} title={title || t('course_page.share.share_link', 'Share Link')}>
            <CardBody className="flex flex-col items-center gap-5 p-6">
                <div ref={qrCanvasRef} className="bg-white p-5 rounded-2xl shadow-md border border-gray-100">
                    <QRCodeCanvas value={url || ' '} size={220} level="L" includeMargin={false} />
                </div>
                <p className="text-xs text-gray-400 text-center break-all max-w-[280px] select-all leading-relaxed">{url}</p>
                
                <div className="w-full flex flex-col gap-2.5 pt-2">
                    <button
                        onClick={handleOpenLink}
                        className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl font-semibold text-sm text-white transition-all active:scale-[0.98]"
                        style={{ background: 'linear-gradient(135deg, #3b82f6, #2563eb)' }}
                    >
                        <ExternalLink size={16} /> {t('course_page.share.open_link', 'Open Link')}
                    </button>
                    <button
                        onClick={handleShareLink}
                        className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl font-semibold text-sm text-white transition-all active:scale-[0.98]"
                        style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                    >
                        <Send size={16} /> {t('course_page.share.share_link', 'Share Link')}
                    </button>
                    <button
                        onClick={handleShareQR}
                        className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl font-semibold text-sm text-white transition-all active:scale-[0.98]"
                        style={{ background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)' }}
                    >
                        <QrCode size={16} /> {t('course_page.share.share_qr', 'Share QR Code')}
                    </button>
                </div>
            </CardBody>
        </Modal>
    );
}

/** The "⋯" button beside the course search: less-used page actions in one menu. */
function CoursePageMoreMenu({ items, disabled }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [open]);
    return (
        <div ref={ref} className="relative shrink-0">
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                disabled={disabled}
                aria-expanded={open}
                aria-label={t('ui.more_actions', 'More actions')}
                title={t('ui.more_actions', 'More actions')}
                className={`h-full min-h-[40px] rounded-lg border px-3 flex items-center justify-center ${open ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
            >
                <MoreHorizontal size={20} />
            </button>
            {open && (
                <div className="absolute end-0 top-full mt-1 z-50 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    {items.map((it) => {
                        const Icon = it.icon;
                        return (
                            <button
                                key={it.label}
                                type="button"
                                disabled={it.disabled}
                                onClick={() => { setOpen(false); it.onClick(); }}
                                className={`w-full flex items-center gap-2 px-4 py-3 text-start text-sm border-b border-slate-100 last:border-0 hover:bg-slate-50 disabled:opacity-50 ${it.danger ? 'text-red-600 font-semibold' : 'text-slate-800'}`}
                            >
                                {Icon && <Icon size={16} className="shrink-0" />} {it.label}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/** "9–14 Nov 2026", "28 Oct – 2 Nov 2026" or "9 Nov 2026": short enough for one phone line. */
const formatDateRange = (start, end) => {
    const mon = (d) => d.toLocaleDateString(undefined, { month: 'short' });
    const full = (d) => `${d.getDate()} ${mon(d)} ${d.getFullYear()}`;
    if (!end || end <= start) return full(start);
    if (start.getFullYear() !== end.getFullYear()) return `${full(start)} – ${full(end)}`;
    if (start.getMonth() === end.getMonth()) return `${start.getDate()}–${full(end)}`;
    return `${start.getDate()} ${mon(start)} – ${full(end)}`;
};

export function CoursesTable({ 
    courses, onOpen, onEdit, onDelete, onOpenReport, onOpenTestForm, 
    canEditDeleteActiveCourse, canEditDeleteInactiveCourse, userStates, userLocalities, onAddFinalReport, canManageFinalReport,
    // Federal managers and super users: the Final report popup (add, sign, download, share).
    canManageFinalReportDocument,
    // { [courseId]: finalReport } for the status labels; null hides them.
    finalReportsByCourse,
    onOpenAttendanceManager, isProcessing,
    // Extra controls shown beside the search box (the page's "More" menu).
    toolbarExtra = null
}) {
    const { t } = useTranslation();
    const [shareModalCourse, setShareModalCourse] = useState(null);
    const [qrShareData, setQrShareData] = useState(null);
    const [reportModalCourse, setReportModalCourse] = useState(null);
    const [finalReportCourse, setFinalReportCourse] = useState(null);
     
    const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().split('T')[0]);
    const [expandedId, setExpandedId] = useState(null);
    const PAGE_SIZE = 20;
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [yearFilter, setYearFilter] = useState('All');
    const [sortBy, setSortBy] = useState('newest');

    const getBaseUrl = () => publicBaseUrl();

    const shareViaWhatsApp = (textToShare, successMessage) => {
        navigator.clipboard.writeText(textToShare).then(() => {
            if (Capacitor.isNativePlatform()) {
                window.open(`whatsapp://send?text=${encodeURIComponent(textToShare)}`, '_system');
            } else {
                notify(successMessage || t('course_page.share.link_copied', 'Link copied!'));
            }
        }).catch(() => {
            notify(t('course_page.share.copy_text_failed', 'Failed to copy text. Please try again.'));
        });
    };

    useEffect(() => { setVisibleCount(PAGE_SIZE); }, [courses, search, statusFilter, yearFilter, sortBy]);

    const isCourseActive = (course) => {
        if (course.approvalStatus === 'pending') return false; 
        if (course.approvalStatus === 'rejected') return false;
        if (!course.start_date || !course.course_duration || course.course_duration <= 0) return false;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const startDate = new Date(course.start_date);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(startDate);
        endDate.setDate(startDate.getDate() + course.course_duration);
        return today >= startDate && today < endDate;
    };

    const filteredCourses = useMemo(() => {
        let filtered = courses;
        if (userStates && userStates.length > 0) filtered = filtered.filter(c => courseInStates(c, userStates));
        if (userLocalities && userLocalities.length > 0) filtered = filtered.filter(c => courseInLocalities(c, userLocalities));
        return filtered;
    }, [courses, userStates, userLocalities]);

    const statusOf = (c) => (c.approvalStatus === 'pending' ? 'pending'
        : c.approvalStatus === 'rejected' ? 'rejected'
        : isCourseActive(c) ? 'active' : 'inactive');

    const years = useMemo(() => {
        const ys = new Set(filteredCourses.map(c => String(c.start_date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)));
        return ['All', ...[...ys].sort().reverse()];
    }, [filteredCourses]);

    // Year and search narrow the list first, so the chip counts match it.
    const searchedCourses = useMemo(() => {
        const q = search.trim().toLowerCase();
        return filteredCourses.filter(c => {
            if (yearFilter !== 'All' && String(c.start_date || '').slice(0, 4) !== yearFilter) return false;
            if (!q) return true;
            return [c.state, c.locality, c.director, c.coordinator, c.hall, c.course_project, c.funded_by]
                .some(v => String(v || '').toLowerCase().includes(q));
        });
    }, [filteredCourses, search, yearFilter]);

    const statusCounts = useMemo(() => {
        const n = { all: searchedCourses.length, active: 0, pending: 0, inactive: 0, rejected: 0 };
        searchedCourses.forEach(c => { n[statusOf(c)] += 1; });
        return n;
    }, [searchedCourses]);

    const sortedCourses = useMemo(() => {
        const list = statusFilter === 'all' ? searchedCourses : searchedCourses.filter(c => statusOf(c) === statusFilter);
        const time = (c) => (c.start_date ? new Date(c.start_date).getTime() || 0 : 0);
        return [...list].sort((a, b) => {
            if (sortBy === 'oldest') return time(a) - time(b);
            if (sortBy === 'state') return String(a.state || '').localeCompare(String(b.state || '')) || time(b) - time(a);
            const aActive = isCourseActive(a);
            const bActive = isCourseActive(b);
            if (aActive && !bActive) return -1;
            if (!aActive && bActive) return 1;
            return time(b) - time(a);
        });
    }, [searchedCourses, statusFilter, sortBy]);

    const totalItems = sortedCourses.length;
    const paginatedCourses = sortedCourses.slice(0, visibleCount);

    const toggleExpand = (id) => {
        setExpandedId(prev => (prev === id ? null : id));
    };

    if (filteredCourses.length === 0) return <div className="text-center p-8 text-gray-500 bg-gray-50 border border-gray-200 rounded-lg">{t('course_page.table.no_courses', 'No courses found matching the selected filters.')}</div>;

    const chip = (id, label, count, dot) => (
        <button
            key={id}
            type="button"
            onClick={() => setStatusFilter(id)}
            aria-pressed={statusFilter === id}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${statusFilter === id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
        >
            {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
            {label} <span className="tabular-nums opacity-80">{count}</span>
        </button>
    );

    const CertBadge = ({ c }) => {
        if (c.approvalStatus === 'pending' || c.approvalStatus === 'rejected') return null;
        return c.isCertificateApproved
            ? <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold border whitespace-nowrap bg-violet-50 text-violet-700 border-violet-200"><Check size={12} />{t('course_page.table.cert_approved', 'Cert approved')}</span>
            : <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold border whitespace-nowrap bg-amber-50 text-amber-700 border-amber-200">{t('course_page.table.cert_pending', 'Cert pending')}</span>;
    };

    return (
        <div>
            {/* Search, quick status chips, year and sort. The tab bar already
                names the package, so there is no heading here. */}
            <div className="mb-3 space-y-2">
                <div className="flex items-stretch gap-2">
                    <div className="relative flex-1 min-w-0">
                        <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t('course_page.table.search_placeholder', 'Search state, locality, director…')}
                            className="ps-9"
                            type="search"
                        />
                    </div>
                    {toolbarExtra}
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                    {chip('all', t('course_page.table.chip_all', 'All'), statusCounts.all)}
                    {chip('active', t('course_page.status.active', 'Active'), statusCounts.active, 'bg-emerald-500')}
                    {chip('pending', t('course_page.status.pending', 'Pending'), statusCounts.pending, 'bg-amber-500')}
                    {chip('inactive', t('course_page.status.inactive', 'Inactive'), statusCounts.inactive, 'bg-slate-400')}
                    {statusCounts.rejected > 0 && chip('rejected', t('course_page.status.rejected', 'Rejected'), statusCounts.rejected, 'bg-red-500')}
                </div>
                <div className="grid grid-cols-2 gap-2 md:max-w-md">
                    <Select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} aria-label={t('course_page.table.year', 'Year')}>
                        {years.map(y => <option key={y} value={y}>{y === 'All' ? t('course_page.table.all_years', 'All years') : y}</option>)}
                    </Select>
                    <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label={t('course_page.table.sort', 'Sort')}>
                        <option value="newest">{t('course_page.table.sort_newest', 'Newest first')}</option>
                        <option value="oldest">{t('course_page.table.sort_oldest', 'Oldest first')}</option>
                        <option value="state">{t('course_page.table.sort_state', 'By state')}</option>
                    </Select>
                </div>
            </div>

            {totalItems === 0 && (
                <EmptyState message={t('course_page.table.no_courses', 'No courses found matching the selected filters.')} filtered />
            )}
            
            {/* Desktop View (Standard Table) */}
            <div className="hidden md:block overflow-hidden bg-white border border-slate-300 rounded-xl shadow-sm">
                <table className="w-full text-start border-collapse text-sm">
                    <thead>
                        <tr className="bg-slate-100 text-xs text-slate-600 whitespace-nowrap">
                            <th className="p-3 font-semibold border-b border-slate-300 w-1/3">{t('course_page.table.location_subcourses', 'Subcourses & Location')}</th>
                            <th className="p-3 font-semibold border-b border-slate-300 w-1/6">{t('course_page.table.status', 'Status')}</th>
                            <th className="p-3 font-semibold border-b border-slate-300 hidden lg:table-cell w-1/4">{t('course_page.table.activity', 'Activity')}</th>
                            <th className="p-3 font-semibold border-b border-slate-300 text-right">{t('course_page.table.actions', 'Actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {paginatedCourses.map((c) => {
                            const isPendingDeletion = c.deletionRequested === true;
                            const active = isCourseActive(c);
                            const canEdit = active ? canEditDeleteActiveCourse : canEditDeleteInactiveCourse;
                            const canDelete = active ? canEditDeleteActiveCourse : canEditDeleteInactiveCourse;
                            
                            const subcourses = c.facilitatorAssignments && c.facilitatorAssignments.some(a => a.imci_sub_type)
                                ? [...new Set(c.facilitatorAssignments.map(a => subCourseLabel(a.imci_sub_type, c.course_type)).filter(Boolean))].join(', ')
                                : t('course_page.na', 'N/A');

                            const createdDate = c.createdAt?.toDate 
                                ? c.createdAt.toDate().toLocaleDateString() 
                                : c.createdAt?.seconds ? new Date(c.createdAt.seconds * 1000).toLocaleDateString() : t('course_page.na', 'N/A');

                            return (
                                <tr key={c.id} className={`hover:bg-blue-50/50 transition-colors group ${isPendingDeletion ? 'bg-red-50' : ''}`}>
                                    <td className="p-3 align-middle border-b border-slate-200">
                                        <div className="flex flex-col gap-0.5">
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-gray-900 text-[13px] truncate max-w-[250px]" title={subcourses}>
                                                    {subcourses}
                                                </span>
                                                {isPendingDeletion && <span className="text-xs text-red-600 font-bold whitespace-nowrap">{t('course_page.table.deleting', '(Deleting)')}</span>}
                                            </div>
                                            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                                                {courseLocationText(c) || 'N/A'}
                                            </span>
                                            <div className="flex flex-wrap gap-1 mt-1">
                                                <CertBadge c={c} />
                                                {finalReportsByCourse && <FinalReportStatusBadges report={finalReportsByCourse[c.id]} />}
                                            </div>
                                        </div>
                                    </td>

                                    <td className="p-3 align-middle border-b border-slate-200">
                                        {c.approvalStatus === 'pending' ? (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-yellow-100 text-yellow-800 border border-yellow-200">{t('course_page.status.pending', 'Pending')}</span>
                                        ) : c.approvalStatus === 'rejected' ? (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-red-100 text-red-800 border border-red-200">{t('course_page.status.rejected', 'Rejected')}</span>
                                        ) : active ? (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-green-100 text-green-800 border border-green-200">{t('course_page.status.active', 'Active')}</span>
                                        ) : (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-gray-100 text-gray-800 border border-gray-200">{t('course_page.status.inactive', 'Inactive')}</span>
                                        )}
                                    </td>
                                    
                                    <td className="p-3 align-middle border-b border-slate-200 hidden lg:table-cell text-xs text-gray-500 whitespace-nowrap">
                                        <div>{createdDate}</div>
                                        <div className="truncate max-w-[120px]" title={c.createdBy || t('course_page.table.legacy_data', 'Legacy Data')}>
                                            {t('course_page.table.by', 'By: {{name}}', { name: c.createdBy || t('course_page.table.legacy_data', 'Legacy Data') })}
                                        </div>
                                    </td>

                                    <td className="p-3 align-middle border-b border-slate-200 text-right">
                                        <div className="flex flex-nowrap gap-1.5 justify-end opacity-95 group-hover:opacity-100 transition-opacity">
                                            <Button variant="primary" className="px-2.5 py-1 text-xs flex items-center gap-1" onClick={() => onOpen(c.id)} disabled={isProcessing}>
                                                <ExternalLink size={12} /> {t('course_page.buttons.open', 'Open')}
                                            </Button>
                                            <Button variant="secondary" className="px-2.5 py-1 text-xs flex items-center gap-1" onClick={() => setReportModalCourse(c)} disabled={isProcessing}>
                                                <FileText size={12} /> {t('course_page.buttons.reports', 'Reports')}
                                            </Button>
                                            {canManageFinalReportDocument && (
                                                <Button variant="secondary" className="px-2.5 py-1 text-xs flex items-center gap-1 text-purple-700" onClick={() => setFinalReportCourse(c)} disabled={isProcessing}>
                                                    <FileSignature size={12} /> {t('course_page.buttons.final_report', 'Final report')}
                                                </Button>
                                            )}
                                            <Button variant="secondary" className="px-2.5 py-1 text-xs flex items-center gap-1" onClick={() => setShareModalCourse(c)} disabled={isProcessing}>
                                                <Share2 size={12} /> {t('course_page.buttons.share', 'Share')}
                                            </Button>
                                            <Button variant="secondary" className="px-2.5 py-1 text-xs text-gray-600 flex items-center gap-1" onClick={() => onEdit(c)} disabled={!canEdit || isPendingDeletion || isProcessing}>
                                                <Edit size={12} /> {t('course_page.buttons.edit', 'Edit')}
                                            </Button>
                                            <Button variant="danger" className="px-2.5 py-1 text-xs bg-red-50 text-red-600 hover:bg-red-600 hover:text-white border-transparent flex items-center gap-1" onClick={async () => { if(await confirmDialog(t('course_page.table.confirm_delete', 'Are you sure you want to delete {{type}} ({{state}})? It will be moved to Deleted Courses.', { type: c.course_type, state: courseStateText(c) }))) onDelete(c.id); }} disabled={!canDelete || isPendingDeletion || isProcessing}>
                                                <Trash2 size={12} /> {t('course_page.buttons.delete', 'Delete')}
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* Phone view: two-line rows. Tap a row to open its buttons. */}
            <div className="flex flex-col gap-2 md:hidden">
                {paginatedCourses.map((c) => {
                    const isPendingDeletion = c.deletionRequested === true;
                    const active = isCourseActive(c);
                    const canEdit = active ? canEditDeleteActiveCourse : canEditDeleteInactiveCourse;
                    const canDelete = active ? canEditDeleteActiveCourse : canEditDeleteInactiveCourse;
                    const isExpanded = expandedId === c.id;
                    const status = statusOf(c);

                    const subcourses = c.facilitatorAssignments && c.facilitatorAssignments.length > 0
                        ? [...new Set(c.facilitatorAssignments.map(a => subCourseLabel(a.imci_sub_type, c.course_type)).filter(Boolean))].join(', ') : '';

                    const startDate = c.start_date ? new Date(c.start_date) : null;
                    const hasDates = startDate && !Number.isNaN(startDate.getTime());
                    const endDate = hasDates && c.course_duration > 0 ? new Date(startDate.getTime() + (c.course_duration - 1) * 86400000) : null;
                    const pill = {
                        pending: ['bg-amber-100 text-amber-800', t('course_page.status.pending', 'Pending')],
                        rejected: ['bg-red-100 text-red-800', t('course_page.status.rejected', 'Rejected')],
                        active: ['bg-emerald-100 text-emerald-800', t('course_page.status.active', 'Active')],
                        inactive: ['bg-slate-100 text-slate-700', t('course_page.status.inactive', 'Inactive')],
                    }[status];

                    return (
                        <div key={c.id} className={`rounded-xl border bg-white shadow-sm overflow-hidden ${isPendingDeletion ? 'border-red-300 bg-red-50' : isExpanded ? 'border-sky-300 ring-2 ring-sky-50' : 'border-slate-200'}`}>
                            <button
                                type="button"
                                onClick={() => toggleExpand(c.id)}
                                aria-expanded={isExpanded}
                                className="w-full flex items-center gap-2 p-3.5 text-start active:bg-slate-50"
                            >
                                <div className="min-w-0 flex-1">
                                    {subcourses && (
                                        <div className="truncate text-base font-bold text-slate-900">
                                            {subcourses}
                                        </div>
                                    )}
                                    <div className={subcourses ? 'truncate text-sm font-medium text-slate-600' : 'truncate text-base font-bold text-slate-900'}>
                                        {courseLocationText(c) || 'N/A'}
                                    </div>
                                    <div className="mt-1 flex items-center gap-3 text-sm text-slate-500 whitespace-nowrap overflow-hidden">
                                        {hasDates && <span className="flex items-center gap-1 shrink-0"><CalendarDays size={14} className="text-slate-400" />{formatDateRange(startDate, endDate)}</span>}
                                        {c.participants_count > 0 && <span className="flex items-center gap-1 shrink-0"><Users size={14} className="text-slate-400" />{c.participants_count}</span>}
                                    </div>
                                    <div className="mt-1.5 flex flex-wrap gap-1">
                                        <CertBadge c={c} />
                                        {finalReportsByCourse && <FinalReportStatusBadges report={finalReportsByCourse[c.id]} />}
                                        {isPendingDeletion && <span className="text-xs text-red-600 font-bold">{t('course_page.table.deletion_pending', '(Deletion Pending)')}</span>}
                                    </div>
                                </div>
                                <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${pill[0]}`}>{pill[1]}</span>
                                <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                            </button>

                            {isExpanded && (
                                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 bg-slate-50/60 p-3">
                                    <Button variant="primary" className="w-full px-2" onClick={() => onOpen(c.id)} disabled={isProcessing}>
                                        <ExternalLink size={16} /> {t('course_page.buttons.open', 'Open')}
                                    </Button>
                                    <Button variant="secondary" className="w-full px-2" onClick={() => setReportModalCourse(c)} disabled={isProcessing}>
                                        <FileText size={16} /> {t('course_page.buttons.reports', 'Reports')}
                                    </Button>
                                    <Button variant="secondary" className="w-full px-2" onClick={() => setShareModalCourse(c)} disabled={isProcessing}>
                                        <Share2 size={16} /> {t('course_page.buttons.share', 'Share')}
                                    </Button>
                                    <Button variant="secondary" className="w-full px-2" onClick={() => onEdit(c)} disabled={!canEdit || isPendingDeletion || isProcessing}>
                                        <Edit size={16} /> {t('course_page.buttons.edit', 'Edit')}
                                    </Button>
                                    {canManageFinalReportDocument && (
                                        <Button variant="secondary" className="w-full px-2 text-purple-700" onClick={() => setFinalReportCourse(c)} disabled={isProcessing}>
                                            <FileSignature size={16} /> {t('course_page.buttons.final_report', 'Final report')}
                                        </Button>
                                    )}
                                    <Button variant="danger" className="w-full px-2 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white" onClick={async () => { if(await confirmDialog(t('course_page.table.confirm_delete', 'Are you sure you want to delete {{type}} ({{state}})? It will be moved to Deleted Courses.', { type: c.course_type, state: courseStateText(c) }))) onDelete(c.id); }} disabled={!canDelete || isPendingDeletion || isProcessing}>
                                        <Trash2 size={16} /> {t('course_page.buttons.delete', 'Delete')}
                                    </Button>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {totalItems > visibleCount && (
                <button
                    type="button"
                    onClick={() => setVisibleCount(n => n + PAGE_SIZE)}
                    className="mt-3 w-full rounded-xl border border-dashed border-slate-400 bg-white p-3 text-sm font-bold text-sky-700 hover:bg-sky-50"
                >
                    {t('course_page.table.show_more', 'Show {{count}} more ({{shown}} of {{total}})', { count: Math.min(PAGE_SIZE, totalItems - visibleCount), shown: visibleCount, total: totalItems })}
                </button>
            )}
            {totalItems > 0 && totalItems <= visibleCount && totalItems > PAGE_SIZE && (
                <p className="mt-3 text-center text-xs text-slate-500">{t('course_page.table.all_shown', 'All {{count}} courses shown', { count: totalItems })}</p>
            )}

            {shareModalCourse && (
                <>
                <Modal isOpen={!!shareModalCourse} onClose={() => setShareModalCourse(null)} title={t('course_page.share.public_links_title', 'Share Public Links')}>
                     <CardBody className="flex flex-col gap-6 p-4">
                        <div>
                            <h4 className="font-bold text-gray-800 mb-3 flex items-center gap-2">
                                <Share2 size={16} /> {t('course_page.share.public_links', 'Public Links')}
                            </h4>
                            <div className="space-y-3 pl-2">
                                <div className="bg-gray-50 p-3 rounded border">
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-sm font-semibold">{t('course_page.share.participant_registration', 'Participant Registration')}</span>
                                        <Button variant="secondary" size="sm" className="flex items-center gap-1" onClick={() => {
                                            const link = `${getBaseUrl()}/public/register/course/${shareModalCourse.id}`;
                                            setQrShareData({ url: link, title: t('course_page.share.qr_registration', 'Registration: {{type}}', { type: shareModalCourse.course_type }) });
                                        }}><QrCode size={14} /> {t('course_page.buttons.share', 'Share')}</Button>
                                    </div>
                                </div>
                                {/* Participants write their own name for the certificate:
                                    both languages, or only English / only Arabic. */}
                                <div className="bg-gray-50 p-3 rounded border" data-testid="share-certificate-names">
                                    <span className="text-sm font-semibold block mb-2">{t('course_page.share.certificate_names', 'Names for certificates')}</span>
                                    <div className="grid grid-cols-3 gap-2">
                                        {[
                                            { lang: null, label: t('course_page.share.names_both', 'English + Arabic') },
                                            { lang: 'en', label: t('course_page.share.names_en', 'English only') },
                                            { lang: 'ar', label: t('course_page.share.names_ar', 'Arabic only') },
                                        ].map(({ lang, label }) => (
                                            <Button key={label} variant="secondary" size="sm" className="flex items-center gap-1 justify-center" onClick={() => {
                                                const link = `${getBaseUrl()}/public/course/names/${shareModalCourse.id}${lang ? `?lang=${lang}` : ''}`;
                                                setQrShareData({ url: link, title: t('course_page.share.qr_names', 'Your name for the certificate: {{type}}', { type: shareModalCourse.course_type }) });
                                            }}><QrCode size={14} /> {label}</Button>
                                        ))}
                                    </div>
                                </div>
                                <div className="bg-gray-50 p-3 rounded border">
                                    {(shareModalCourse.course_type === 'EmONC' || shareModalCourse.course_type === 'EENC') ? (
                                        // EmONC monitoring is split into two checklist modules, so each gets its
                                        // own link and the observer lands directly on the right set of checklists.
                                        <>
                                            <span className="text-sm font-semibold block mb-2">{t('course_page.share.course_monitoring', 'Course Monitoring')}</span>
                                            <div className="grid grid-cols-2 gap-2">
                                                {[
                                                    { module: 'maternal', label: t('course_page.share.maternal', 'Maternal (Obstetric)') },
                                                    { module: 'neonatal', label: t('course_page.share.newborn', 'Newborn') }
                                                ].map(({ module, label }) => (
                                                    <Button key={module} variant="secondary" size="sm" className="flex items-center gap-1 justify-center" onClick={() => {
                                                        const link = `${getBaseUrl()}/monitor/course/${shareModalCourse.id}?module=${module}`;
                                                        const text = `*Course Monitoring - ${label}*\nCourse: ${shareModalCourse.course_type}\nLocation: ${courseLocationText(shareModalCourse, " - ", "en")}\n\nAccess monitoring dashboard here:\n${link}`;
                                                        shareViaWhatsApp(text, t('course_page.share.module_link_copied', '{{label}} monitoring link copied!', { label }));
                                                    }}><Eye size={14} /> {label}</Button>
                                                ))}
                                            </div>
                                        </>
                                    ) : (
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="text-sm font-semibold">{t('course_page.share.course_monitoring', 'Course Monitoring')}</span>
                                            <Button variant="secondary" size="sm" className="flex items-center gap-1" onClick={() => {
                                                const link = `${getBaseUrl()}/monitor/course/${shareModalCourse.id}`;
                                                const text = `*Course Monitoring*\nCourse: ${shareModalCourse.course_type}\nLocation: ${courseLocationText(shareModalCourse, " - ", "en")}\n\nAccess monitoring dashboard here:\n${link}`;
                                                shareViaWhatsApp(text, t('course_page.share.monitoring_link_copied', 'Monitoring link copied!'));
                                            }}><Eye size={14} /> {t('course_page.buttons.share', 'Share')}</Button>
                                        </div>
                                    )}
                                </div>

                                {shareModalCourse.course_type === 'IMNCI' &&
                                 shareModalCourse.facilitatorAssignments?.some(a => subCourseKindOf(a.imci_sub_type, 'IMNCI') === 'online') && (
                                    <div className="bg-gray-50 p-3 rounded border">
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="text-sm font-semibold">{t('course_page.share.online_exercises', 'Online Training Exercises')}</span>
                                            <Button variant="secondary" size="sm" className="flex items-center gap-1" onClick={() => {
                                                const link = `${getBaseUrl()}/public/exercises/course/${shareModalCourse.id}`;
                                                setQrShareData({ url: link, title: t('course_page.share.qr_exercises', 'Exercises: {{type}}', { type: shareModalCourse.course_type }) });
                                            }}><QrCode size={14} /> {t('course_page.buttons.share', 'Share')}</Button>
                                        </div>
                                    </div>
                                )}
                                
                                {(['ICCM', 'EENC', 'EmONC', 'Small & Sick Newborn', 'IMNCI', 'ETAT', 'Program Management', 'Comprehensive Package For Community Midwives'].includes(shareModalCourse.course_type)) && (
                                    <div className="bg-gray-50 p-3 rounded border">
                                        <span className="text-sm font-semibold block mb-2">{t('course_page.share.testing', 'Testing')}</span>
                                        {(shareModalCourse.course_type === 'EmONC' || shareModalCourse.course_type === 'EENC') ? (
                                            // EmONC has two separate tests: one link per module so participants land on the right part.
                                            <div className="space-y-2">
                                                {[
                                                    { module: 'Emergency Newborn Care', label: t('course_page.share.newborn', 'Newborn') },
                                                    { module: 'Emergency Maternal Care', label: t('course_page.share.maternal', 'Maternal (Obstetric)') }
                                                ].map(({ module, label }) => (
                                                    <div key={module} className="grid grid-cols-2 gap-2">
                                                        <Button variant="secondary" size="sm" className="flex items-center gap-1 justify-center" onClick={() => {
                                                            const link = `${getBaseUrl()}/public/test/course/${shareModalCourse.id}?type=pre&module=${encodeURIComponent(module)}`;
                                                            setQrShareData({ url: link, title: t('course_page.share.qr_pretest_module', 'Pre-Test ({{label}}): {{type}}', { label, type: shareModalCourse.course_type }) });
                                                        }}><FileText size={14} /> {t('course_page.share.pretest_module', 'Pre-Test - {{label}}', { label })}</Button>

                                                        <Button variant="secondary" size="sm" className="flex items-center gap-1 justify-center" onClick={() => {
                                                            const link = `${getBaseUrl()}/public/test/course/${shareModalCourse.id}?type=post&module=${encodeURIComponent(module)}`;
                                                            setQrShareData({ url: link, title: t('course_page.share.qr_posttest_module', 'Post-Test ({{label}}): {{type}}', { label, type: shareModalCourse.course_type }) });
                                                        }}><FileText size={14} /> {t('course_page.share.posttest_module', 'Post-Test - {{label}}', { label })}</Button>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                        <div className="grid grid-cols-2 gap-2">
                                            <Button variant="secondary" size="sm" className="flex items-center gap-1 justify-center" onClick={() => {
                                                const link = `${getBaseUrl()}/public/test/course/${shareModalCourse.id}?type=pre`;
                                                setQrShareData({ url: link, title: t('course_page.share.qr_pretest', 'Pre-Test: {{type}}', { type: shareModalCourse.course_type }) });
                                            }}><FileText size={14} /> {t('course_page.share.share_pretest', 'Share Pre-Test')}</Button>

                                            <Button variant="secondary" size="sm" className="flex items-center gap-1 justify-center" onClick={() => {
                                                const link = `${getBaseUrl()}/public/test/course/${shareModalCourse.id}?type=post`;
                                                setQrShareData({ url: link, title: t('course_page.share.qr_posttest', 'Post-Test: {{type}}', { type: shareModalCourse.course_type }) });
                                            }}><FileText size={14} /> {t('course_page.share.share_posttest', 'Share Post-Test')}</Button>
                                        </div>
                                        )}
                                    </div>
                                )}

                                {isOperationalGuideCourse(shareModalCourse) && (
                                    <DailyEvaluationShare key={shareModalCourse.id} course={shareModalCourse} />
                                )}

                                <div className="bg-gray-50 p-3 rounded border">
                                    <span className="text-sm font-semibold block mb-2">{t('course_page.share.daily_attendance', 'Daily Attendance')}</span>
                                    <div className="flex gap-2">
                                        <Input 
                                            type="date" 
                                            value={attendanceDate} 
                                            onChange={(e) => setAttendanceDate(e.target.value)} 
                                            className="py-1 text-sm" 
                                        />
                                        <Button 
                                            variant="secondary" 
                                            size="sm" 
                                            className="flex items-center gap-1" 
                                            onClick={() => { 
                                                const link = `${getBaseUrl()}/attendance/course/${shareModalCourse.id}?date=${attendanceDate}`; 
                                                setQrShareData({ url: link, title: t('course_page.share.qr_attendance', 'Attendance: {{type}} - {{date}}', { type: shareModalCourse.course_type, date: attendanceDate }) });
                                            }}
                                        >
                                            <QrCode size={14} /> {t('course_page.buttons.share', 'Share')}
                                        </Button>
                                    </div>
                                </div>

                                {/* Practice copy of the whole app for this course (src/training/).
                                    Not offered from inside a training link itself. */}
                                {!isTrainingMode() && (
                                    <TrainingLinkShare
                                        key={`training-${shareModalCourse.id}`}
                                        course={shareModalCourse}
                                        baseUrl={getBaseUrl()}
                                        notify={notify}
                                        onShare={(link) => setQrShareData({ url: link, title: t('course_page.share.qr_training', 'Training (practice): {{type}}', { type: shareModalCourse.course_type }) })}
                                    />
                                )}
                            </div>
                        </div>
                    </CardBody>
                    <CardFooter>
                         <Button variant="secondary" onClick={() => setShareModalCourse(null)}>{t('course_page.buttons.close', 'Close')}</Button>
                    </CardFooter>
                </Modal>
                
                <QRShareModal
                    isOpen={!!qrShareData}
                    onClose={() => setQrShareData(null)}
                    url={qrShareData?.url || ''}
                    title={qrShareData?.title || ''}
                />
                </>
            )}

            {finalReportCourse && (
                <Suspense fallback={null}>
                    <FinalReportQuickModal isOpen course={finalReportCourse} onClose={() => setFinalReportCourse(null)}
                        onOpenFullReport={canManageFinalReport ? onAddFinalReport : undefined} />
                </Suspense>
            )}

            {reportModalCourse && (
                <Modal isOpen={!!reportModalCourse} onClose={() => setReportModalCourse(null)} title={t('course_page.reports.title', 'Course Reports')}>
                    <CardBody className="p-6 flex flex-col gap-3">
                        <p className="text-sm text-gray-500 mb-2">{t('course_page.reports.subtitle', 'Access all reporting and analysis tools for this course.')}</p>
                        
                        <Button variant="secondary" className="flex items-center gap-3 p-4 justify-start" onClick={() => { onOpenReport(reportModalCourse.id); setReportModalCourse(null); }}>
                            <div className="bg-blue-100 p-2 rounded-full"><BarChart2 className="text-blue-600" size={20} /></div>
                            <div className="text-start">
                                <div className="font-semibold text-gray-800">{t('course_page.reports.analytics', 'Course Analytics')}</div>
                                <div className="text-xs text-gray-500">{t('course_page.reports.analytics_desc', 'View charts and performance metrics')}</div>
                            </div>
                        </Button>

                        <Button variant="secondary" className="flex items-center gap-3 p-4 justify-start" onClick={() => { onOpenAttendanceManager(reportModalCourse.id); setReportModalCourse(null); }}>
                            <div className="bg-green-100 p-2 rounded-full"><ClipboardList className="text-green-600" size={20} /></div>
                            <div className="text-start">
                                <div className="font-semibold text-gray-800">{t('course_page.reports.attendance', 'Attendance Dashboard')}</div>
                                <div className="text-xs text-gray-500">{t('course_page.reports.attendance_desc', 'View daily attendance logs')}</div>
                            </div>
                        </Button>

                        {(['ICCM', 'EENC', 'EmONC', 'Small & Sick Newborn', 'IMNCI', 'ETAT', 'Program Management', 'Comprehensive Package For Community Midwives'].includes(reportModalCourse.course_type)) && (
                            <Button variant="secondary" className="flex items-center gap-3 p-4 justify-start" onClick={() => { onOpenTestForm(reportModalCourse.id); setReportModalCourse(null); }}>
                                <div className="bg-orange-100 p-2 rounded-full"><CheckCircle className="text-orange-600" size={20} /></div>
                                <div className="text-start">
                                    <div className="font-semibold text-gray-800">{t('course_page.reports.test_scores', 'Test Scores Dashboard')}</div>
                                    <div className="text-xs text-gray-500">{t('course_page.reports.test_scores_desc', 'Manage pre-test and post-test scores')}</div>
                                </div>
                            </Button>
                        )}

                        {canManageFinalReport && (
                            <Button variant="secondary" className="flex items-center gap-3 p-4 justify-start" onClick={() => { onAddFinalReport(reportModalCourse.id); setReportModalCourse(null); }}>
                                <div className="bg-purple-100 p-2 rounded-full"><FileText className="text-purple-600" size={20} /></div>
                                <div className="text-start">
                                    <div className="font-semibold text-gray-800">{t('course_page.reports.final_report', 'Final Report')}</div>
                                    <div className="text-xs text-gray-500">{t('course_page.reports.final_report_desc', 'Generate or view the narrative report')}</div>
                                </div>
                            </Button>
                        )}

                        <Button variant="secondary" className="flex items-center gap-3 p-4 justify-start" onClick={() => {
                            const link = `${getBaseUrl()}/public/report/course/${reportModalCourse.id}`;
                            const text = `*Course Report*\nCourse: ${reportModalCourse.course_type}\nLocation: ${courseLocationText(reportModalCourse, " - ", "en")}\n\nView the comprehensive course report here:\n${link}`;
                            shareViaWhatsApp(text, t('course_page.reports.link_copied', 'Report link copied to clipboard!'));
                        }}>
                            <div className="bg-indigo-100 p-2 rounded-full"><LinkIcon className="text-indigo-600" size={20} /></div>
                            <div className="text-start">
                                <div className="font-semibold text-gray-800">{t('course_page.reports.share_link', 'Share Report Link')}</div>
                                <div className="text-xs text-gray-500">{t('course_page.reports.share_link_desc', 'Copy & share report link via WhatsApp')}</div>
                            </div>
                        </Button>

                    </CardBody>
                    <CardFooter>
                         <Button variant="secondary" onClick={() => setReportModalCourse(null)}>{t('course_page.buttons.close', 'Close')}</Button>
                    </CardFooter>
                </Modal>
            )}
        </div>
    );
}

export { PublicAttendanceView, AttendanceManagerView } from './CourseAttendanceView';

function DeletedCoursesView({ courses, onRestore, onPermanentDelete, isProcessing }) {
    const { t } = useTranslation();
    const sortedDeletedCourses = useMemo(() => {
        return [...courses].sort((a, b) => {
            const dateA = a.start_date ? new Date(a.start_date).getTime() : 0;
            const dateB = b.start_date ? new Date(b.start_date).getTime() : 0;
            return dateB - dateA;
        });
    }, [courses]);

    if (sortedDeletedCourses.length === 0) {
        return <div className="text-center p-8 text-gray-500 bg-gray-50 border border-gray-200 rounded-lg">{t('course_page.deleted.none', 'No deleted courses found.')}</div>;
    }

    return (
        <div>
            <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                <Trash2 className="text-red-600" /> {t('course_page.deleted.title', 'Deleted Courses')}
            </h3>
            <div className="bg-gray-50 border-l-4 border-gray-400 p-4 mb-4">
                <p className="text-sm text-gray-700">
                    {t('course_page.deleted.help', 'Courses here are hidden from the main list. You can restore them or permanently delete them.')}
                </p>
            </div>

            <PhoneCards className="overflow-hidden bg-white border border-slate-300 rounded-xl shadow-sm">
                <table className="w-full text-start border-collapse text-sm">
                    <thead>
                        <tr className="bg-slate-100 text-xs text-slate-600 whitespace-nowrap">
                            <th className="p-3 font-semibold border-b border-slate-300 w-1/4">{t('course_page.table.course_type', 'Course Type')}</th>
                            <th className="p-3 font-semibold border-b border-slate-300 w-1/3">{t('course_page.table.location_start', 'Location & Start Date')}</th>
                            <th className="p-3 font-semibold border-b border-slate-300 hidden lg:table-cell w-1/4">{t('course_page.table.activity', 'Activity')}</th>
                            <th className="p-3 font-semibold border-b border-slate-300 text-right">{t('course_page.table.actions', 'Actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedDeletedCourses.map(c => {
                            const createdDate = c.createdAt?.toDate 
                                ? c.createdAt.toDate().toLocaleDateString() 
                                : c.createdAt?.seconds ? new Date(c.createdAt.seconds * 1000).toLocaleDateString() : t('course_page.na', 'N/A');
                            
                            return (
                                <tr key={c.id} className="hover:bg-gray-50 transition-colors opacity-75 group">
                                    <td className="p-3 align-middle border-b border-slate-200">
                                        <div className="font-bold text-gray-900 text-[13px] whitespace-nowrap">{c.course_type}</div>
                                        {c.approvalStatus === 'rejected' && (
                                            <span className="inline-flex mt-1 items-center px-1.5 py-0.5 rounded text-xs font-bold bg-red-100 text-red-800 border border-red-200">{t('course_page.status.rejected', 'Rejected')}</span>
                                        )}
                                    </td>
                                    
                                    <td className="p-3 align-middle border-b border-slate-200">
                                        <div className="font-semibold text-gray-800 whitespace-nowrap">
                                            {courseLocationText(c) || 'N/A'}
                                        </div>
                                        <div className="text-xs text-gray-500 whitespace-nowrap">{t('course_page.table.started', 'Started: {{date}}', { date: c.start_date })}</div>
                                    </td>
                                    
                                    <td className="p-3 align-middle border-b border-slate-200 hidden lg:table-cell text-xs text-gray-500 whitespace-nowrap">
                                        <div>{createdDate}</div>
                                        <div className="truncate max-w-[120px]" title={c.createdBy || t('course_page.table.legacy_data', 'Legacy Data')}>
                                            {t('course_page.table.by', 'By: {{name}}', { name: c.createdBy || t('course_page.table.legacy_data', 'Legacy Data') })}
                                        </div>
                                    </td>

                                    <td className="p-3 align-middle border-b border-slate-200 text-right">
                                        <div className="flex flex-nowrap gap-1.5 justify-end opacity-95 group-hover:opacity-100 transition-opacity">
                                            <Button variant="secondary" className="px-2.5 py-1 text-xs flex items-center gap-1" onClick={() => onRestore(c)} disabled={isProcessing}>
                                                <RefreshCw size={12} /> {t('course_page.buttons.restore', 'Restore')}
                                            </Button>
                                            <Button variant="danger" className="px-2.5 py-1 text-xs bg-red-50 text-red-600 hover:bg-red-600 hover:text-white border-transparent flex items-center gap-1" onClick={() => onPermanentDelete(c.id)} disabled={isProcessing}>
                                                <X size={12} /> {t('course_page.buttons.delete_forever', 'Delete Forever')}
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </PhoneCards>
        </div>
    );
}

function CourseApprovalsView({ courses, onApproveCourse, onRejectCourse, isProcessing }) {
    const { t } = useTranslation();
    const pendingApprovalCourses = useMemo(() => {
        return courses.filter(c => c.approvalStatus === 'pending' && !c.deletionRequested && !c.inRecycleBin)
            .sort((a, b) => {
                const dateA = a.start_date ? new Date(a.start_date).getTime() : 0;
                const dateB = b.start_date ? new Date(b.start_date).getTime() : 0;
                return dateB - dateA;
            });
    }, [courses]);

    if (pendingApprovalCourses.length === 0) {
        return <div className="text-center p-8 text-gray-500 bg-gray-50 border border-gray-200 rounded-lg">{t('course_page.approvals.none', 'No courses are currently pending federal approval.')}</div>;
    }

    return (
        <div className="space-y-8">
            <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                <CheckCircle className="text-green-600" /> {t('course_page.approvals.title', 'Course Approvals')}
            </h3>

            <div>
                <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 mb-4">
                    <p className="text-sm text-yellow-700">
                        {t('course_page.approvals.help', 'These courses have been created but require federal approval before they can become actively tracked and monitored.')}
                    </p>
                </div>
                
                <PhoneCards className="overflow-hidden bg-white border border-slate-300 rounded-xl shadow-sm">
                    <table className="w-full text-start border-collapse text-sm">
                        <thead>
                            <tr className="bg-slate-100 text-xs text-slate-600 whitespace-nowrap">
                                <th className="p-3 font-semibold border-b border-slate-300 w-1/4">{t('course_page.table.course_type', 'Course Type')}</th>
                                <th className="p-3 font-semibold border-b border-slate-300 w-1/3">{t('course_page.table.location_start', 'Location & Start Date')}</th>
                                <th className="p-3 font-semibold border-b border-slate-300 hidden lg:table-cell w-1/4">{t('course_page.table.coordinator', 'Coordinator')}</th>
                                <th className="p-3 font-semibold border-b border-slate-300 text-right">{t('course_page.table.actions', 'Actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pendingApprovalCourses.map(c => (
                                <tr key={c.id} className="hover:bg-yellow-50/30 transition-colors group">
                                    <td className="p-3 align-middle border-b border-slate-200">
                                        <div className="font-bold text-gray-900 text-[13px] whitespace-nowrap">{c.course_type}</div>
                                    </td>
                                    
                                    <td className="p-3 align-middle border-b border-slate-200">
                                        <div className="font-semibold text-gray-800 whitespace-nowrap">
                                            {courseLocationText(c) || 'N/A'}
                                        </div>
                                        <div className="text-xs text-gray-500 whitespace-nowrap">{t('course_page.table.started', 'Started: {{date}}', { date: c.start_date })}</div>
                                    </td>
                                    
                                    <td className="p-3 align-middle border-b border-slate-200 hidden lg:table-cell text-xs text-gray-500 whitespace-nowrap">
                                        <div className="truncate max-w-[150px]" title={c.coordinator || t('course_page.na', 'N/A')}>{c.coordinator || t('course_page.na', 'N/A')}</div>
                                    </td>

                                    <td className="p-3 align-middle border-b border-slate-200 text-right">
                                        <div className="flex flex-nowrap gap-1.5 justify-end opacity-95 group-hover:opacity-100 transition-opacity">
                                            <Button variant="primary" className="px-2.5 py-1 text-xs bg-green-600 hover:bg-green-700 flex items-center gap-1" onClick={() => onApproveCourse(c.id)} disabled={isProcessing}>
                                                <Check size={12} /> {t('course_page.buttons.approve', 'Approve')}
                                            </Button>
                                            <Button variant="danger" className="px-2.5 py-1 text-xs bg-red-50 text-red-600 hover:bg-red-600 hover:text-white border-transparent flex items-center gap-1" onClick={() => onRejectCourse(c.id)} disabled={isProcessing}>
                                                <X size={12} /> {t('course_page.buttons.reject', 'Reject')}
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </PhoneCards>
            </div>
        </div>
    );
}

export function CourseManagementView({
    allCourses, onOpen, onOpenReport,
    onOpenTestForm,
    canEditDeleteActiveCourse, canEditDeleteInactiveCourse, userStates, userLocalities,
    activeCoursesTab, setActiveCoursesTab, selectedCourse,
    participants: participantsWithPractice,
    participantTests: participantTestsWithPractice,
    allObs: liveAllObs, allCases: liveAllCases,
    onOpenParticipantReport, onAddFinalReport, onEditFinalReport,
    selectedParticipantId, onSetSelectedParticipantId, onBatchUpdate,
    loadingDetails,
    canManageCourse,
    canAddCourse, 
    // Each advanced tool is its own permission (moduleRegistry.js ADVANCED_FEATURES).
    permissions = {},
    canManageCertificates = false,
    canApproveCertificates = false,
    canApproveCourses = false,
    manageLocation,
    activeCourseType,
    setActiveCourseType,
    facilitatorsList,
    onOpenAttendanceManager,
    currentUserRole 
}) {
    const { t } = useTranslation();
    const { 
        federalCoordinators, fetchFederalCoordinators,
        stateCoordinators, fetchStateCoordinators,
        localityCoordinators, fetchLocalityCoordinators,
        funders, fetchFunders,
        fetchFacilitators,
        fetchCourses,
        participants: globalParticipants, 
        fetchParticipants,
        healthFacilities, fetchHealthFacilities, isLoading,
        finalReports, fetchFinalReports
    } = useDataCache();

    const { user } = useAuth();
    const currentUserIdentifier = user?.displayName || user?.email || 'Unknown';
const [emoncModule, setEmoncModule] = useState('maternal');

    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: '' });

    // State for the new Migration Modal
    const [showMigrationModal, setShowMigrationModal] = useState(false);
    // Whether the test or checklist editor has changes that are not saved.
    const listUnsaved = useRef(false);
    const noteUnsaved = useCallback((unsaved) => { listUnsaved.current = unsaved; }, []);

    // The comprehensive report for the active course type, shown in place of the course list.
    const [showTypeReport, setShowTypeReport] = useState(false);

    useEffect(() => {
        fetchFederalCoordinators();
        fetchStateCoordinators();
        fetchLocalityCoordinators();
        fetchFunders();
        // The course form (add / edit) picks its director, clinical instructor
        // and facilitators from this list. It used to load only on the Human
        // Resources screens, so opening Courses straight away gave an empty
        // search ("No results found") for every package.
        if (fetchFacilitators) fetchFacilitators();
    }, [fetchFederalCoordinators, fetchStateCoordinators, fetchLocalityCoordinators, fetchFunders, fetchFacilitators]); 

    // Courses first, participants after. Both used to start together, and the
    // participant list (many times larger) took the connection the course list
    // needed, so the page sat empty. Participants still start after 8 s if the
    // courses are slow, so a slow course list never holds them back for long.
    useEffect(() => {
        let cancelled = false;
        const coursesFirst = ['courses', 'dashboard', 'participants'].includes(activeCoursesTab)
            ? Promise.resolve().then(() => fetchCourses()).catch(() => {})
            : Promise.resolve();
        // Cache-first: the saved lists show at once and are kept current by
        // the live listeners. Asking the server on every tab change ('sync')
        // cost reads each time even when nothing had changed.
        Promise.race([coursesFirst, new Promise((resolve) => setTimeout(resolve, 8000))])
            .then(() => { if (!cancelled) fetchParticipants(); });
        return () => { cancelled = true; };
    }, [activeCoursesTab, fetchCourses, fetchParticipants]);

    useEffect(() => {
        if ((activeCoursesTab === 'dashboard' || showTypeReport) && (!healthFacilities || healthFacilities.length === 0)) {
            fetchHealthFacilities();
        }
    }, [activeCoursesTab, showTypeReport, healthFacilities, fetchHealthFacilities]);

    // Facilitators' practice entries are for trying the PUBLIC forms (test,
    // monitoring, attendance links) only: keep them out of every screen inside
    // the course (participant list, monitoring switcher, test results, OSCE,
    // exercises).
    const participants = useMemo(() => withoutPractice(participantsWithPractice || []), [participantsWithPractice]);
    const participantTests = useMemo(() => withoutPractice(participantTestsWithPractice || []), [participantTestsWithPractice]);
    const currentParticipant = participants.find(p => p.id === selectedParticipantId);
    const [courseToEdit, setCourseToEdit] = useState(null);
    const canManageSubCourses = useCanManageSubCourses();
    const [showSubCourses, setShowSubCourses] = useState(false);

    const coursesForActiveType = useMemo(() => {
        if (!activeCourseType) return [];
        if (activeCourseType === 'EmONC') {
            return allCourses.filter(c => c.course_type === 'EmONC' || c.course_type === 'EENC');
        }
        return allCourses.filter(c => c.course_type === activeCourseType);
    }, [allCourses, activeCourseType]);

    const [filterState, setFilterState] = useRememberedState('courses.state', 'All');
    const [filterLocality, setFilterLocality] = useRememberedState('courses.locality', 'All');
    const [filterSubCourse, setFilterSubCourse] = useRememberedState('courses.subCourse', 'All');
    const [filterProject, setFilterProject] = useRememberedState('courses.project', 'All');

    // Number of courses in each package, shown on the package tiles.
    // Nothing is counted while the courses are still arriving after sign-in
    // (a "0 courses" that turns into the real number a moment later misleads).
    const coursesLoading = !!isLoading?.courses && (allCourses || []).length === 0;
    const packageCounts = useMemo(() => {
        if (coursesLoading) return null;
        const counts = {};
        (allCourses || []).forEach(c => {
            if (c.inRecycleBin || c.isDeleted) return;
            counts[c.course_type] = (counts[c.course_type] || 0) + 1;
        });
        return counts;
    }, [allCourses, coursesLoading]);

    const filterStateOptions = useMemo(() => {
        const states = new Set();
        // A course in several states lists each of them.
        coursesForActiveType.forEach(c => {
            courseStatesOf(c).forEach(s => {
                if (!userStates || userStates.length === 0 || userStates.includes(s)) states.add(s);
            });
        });
        return ['All', ...Array.from(states).sort()];
    }, [coursesForActiveType, userStates]);

    const filterLocalityOptions = useMemo(() => {
        const localities = new Set();
        coursesForActiveType.forEach(c => {
            if (filterState === 'All' || courseStatesOf(c).includes(filterState)) {
                courseLocalitiesOf(c).forEach(l => {
                    if (!userLocalities || userLocalities.length === 0 || userLocalities.includes(l)) localities.add(l);
                });
            }
        });
        return ['All', ...Array.from(localities).sort()];
    }, [coursesForActiveType, filterState, userLocalities]);

    const filterSubCourseOptions = useMemo(() => {
        const subCourses = new Set();
        coursesForActiveType.forEach(c => {
            if (c.facilitatorAssignments && c.facilitatorAssignments.length > 0) {
                c.facilitatorAssignments.forEach(a => subCourses.add(a.imci_sub_type));
            }
        });
        return ['All', ...Array.from(subCourses).sort()];
    }, [coursesForActiveType]);

    // Projects by their standard names (utils/nameRegistry.js).
    const observedCourseProjects = useMemo(
        () => coursesForActiveType.map(c => c.course_project).filter(Boolean),
        [coursesForActiveType],
    );
    const { canonicalize: canonicalProject } = useStandardNames('projects', observedCourseProjects);
    const filterProjectOptions = useMemo(
        () => ['All', ...canonicalOptions(canonicalProject, observedCourseProjects)],
        [canonicalProject, observedCourseProjects],
    );

    useEffect(() => {
        setShowTypeReport(false);
    }, [activeCourseType]);

    // Remembered filters belong to one course package: clear them only when a
    // different package is picked, not on mount or when coming back to the same one.
    const [filtersCourseType, setFiltersCourseType] = useRememberedState('courses.filtersCourseType', activeCourseType);
    useEffect(() => {
        if (!activeCourseType || activeCourseType === filtersCourseType) return;
        setFiltersCourseType(activeCourseType);
        setFilterState('All');
        setFilterLocality('All');
        setFilterSubCourse('All');
        setFilterProject('All');
    }, [activeCourseType, filtersCourseType, setFiltersCourseType, setFilterState, setFilterLocality, setFilterSubCourse, setFilterProject]);

    const prevFilterStateRef = useRef(filterState);
    useEffect(() => {
        if (prevFilterStateRef.current === filterState) return;
        prevFilterStateRef.current = filterState;
        setFilterLocality('All');
    }, [filterState, setFilterLocality]);

    const courses = useMemo(() => {
        return coursesForActiveType.filter(c => {
            if (c.inRecycleBin) return false;
            
            if (!courseVisibleToUser(c, { manageLocation, userStates, userLocalities })) return false;

            const stateMatch = filterState === 'All' || courseStatesOf(c).includes(filterState);
            const localityMatch = filterLocality === 'All' || courseLocalitiesOf(c).includes(filterLocality);
            const subCourseMatch = filterSubCourse === 'All' || 
                (c.facilitatorAssignments && c.facilitatorAssignments.some(a => a.imci_sub_type === filterSubCourse));
            const projectMatch = filterProject === 'All' || canonicalProject(c.course_project) === filterProject;

            return stateMatch && localityMatch && subCourseMatch && projectMatch;
        });
    }, [coursesForActiveType, filterState, filterLocality, filterSubCourse, filterProject, userStates, userLocalities, manageLocation, canonicalProject]);

    // Every course of any package the user may see: participants can be copied from it.
    const copySourceCourses = useMemo(() => (courses || []).filter((c) =>
        !c.inRecycleBin && c.isDeleted !== true && c.isDeleted !== 'true'
        && courseVisibleToUser(c, { manageLocation, userStates, userLocalities })), [courses, manageLocation, userStates, userLocalities]);

    // Every course of the active type the user may see, before the list filters:
    // the comprehensive report applies its own.
    const typeReportCourses = useMemo(() => {
        return coursesForActiveType.filter(c => {
            if (c.inRecycleBin || c.isDeleted === true || c.isDeleted === "true") return false;
            if (!courseVisibleToUser(c, { manageLocation, userStates, userLocalities })) return false;
            return true;
        });
    }, [coursesForActiveType, userStates, userLocalities, manageLocation]);

    const dashboardCourses = useMemo(() => {
        return (allCourses || []).filter(c => {
            if (c.inRecycleBin || c.isDeleted === true || c.isDeleted === "true") return false;
            
            if (!courseVisibleToUser(c, { manageLocation, userStates, userLocalities })) return false;
            return true;
        });
    }, [allCourses, userStates, userLocalities, manageLocation]);

    const dashboardParticipants = useMemo(() => {
        return (globalParticipants || []).filter(p => {
            if (p.isDeleted === true || p.isDeleted === "true") return false;
            
            if (manageLocation === 'user_state' || manageLocation === 'user_locality') {
                if (!userStates || userStates.length === 0 || !userStates.includes(p.state)) return false;
            }
            if (manageLocation === 'user_locality') {
                if (!userLocalities || userLocalities.length === 0 || !userLocalities.includes(p.locality)) return false;
            }
            return true;
        });
    }, [globalParticipants, userStates, userLocalities, manageLocation]);

   const courseKPIs = useMemo(() => {
        return { 
            totalCourses: dashboardCourses.length, 
            totalImnciCourses: dashboardCourses.filter(c => c.course_type === 'IMNCI').length, 
            totalEtatCourses: dashboardCourses.filter(c => c.course_type === 'ETAT').length, 
            totalEmoncCourses: dashboardCourses.filter(c => c.course_type === 'EmONC').length 
        };
    }, [dashboardCourses]);

    const coursesByState = useMemo(() => {
        const data = {};
        const allStatesInFilter = [...new Set(dashboardCourses.map(c => c.state))].sort();
        const allCourseTypesInFilter = [...new Set(dashboardCourses.map(c => c.course_type))].sort();
        const totalCounts = {};

        dashboardCourses.forEach(c => {
            const state = c.state;
            const type = c.course_type;
            if (!data[state]) data[state] = {};
            data[state][type] = (data[state][type] || 0) + 1;
            totalCounts[state] = (totalCounts[state] || 0) + 1;
        });

        const tableBody = allStatesInFilter.map(state => {
            const row = [state];
            allCourseTypesInFilter.forEach(type => row.push(data[state]?.[type] || 0));
            row.push(totalCounts[state] || 0);
            return row;
        });

        const columnTotals = ["Total"];
        allCourseTypesInFilter.forEach(type => {
            columnTotals.push(Object.values(data).reduce((acc, stateData) => acc + (stateData[type] || 0), 0));
        });
        columnTotals.push(columnTotals.slice(1).reduce((acc, sum) => acc + sum, 0));

        return { headers: ["State", ...allCourseTypesInFilter, "Total"], body: tableBody, totals: columnTotals };
    }, [dashboardCourses]);

    const isCourseActive = useMemo(() => {
        if (selectedCourse?.approvalStatus === 'pending') return false; 
        if (selectedCourse?.approvalStatus === 'rejected') return false;
        if (!selectedCourse?.start_date || !selectedCourse?.course_duration || selectedCourse.course_duration <= 0) return false;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const startDate = new Date(selectedCourse.start_date);
        startDate.setHours(0, 0, 0, 0);
        const endDate = new Date(startDate);
        endDate.setDate(startDate.getDate() + selectedCourse.course_duration);
        return today >= startDate && today < endDate;
    }, [selectedCourse]);

    const can = (key) => !!permissions[key];
    const canAccessRecycleBin = can('canManageCourseBin');
    const canManageInactive = can('canManageInactiveCourses');
    const canManageFinalReports = can('canManageFinalReports');

    // The Certificates tabs (in a course, and Certificate Approvals across
    // courses) follow the Manage Certificates permission; approving, signing
    // and the shared templates follow Approve Certificates. Both are set in
    // Admin > Manage Role Permissions (Courses module), not by role name.
    const canManageCourseCertificates = !!(canManageCertificates || canApproveCertificates);

    // Final reports, for the course list's status labels and the Final Reports
    // dashboard. Federal managers and super users only. They come from the
    // shared cache: memory, then the device, then only the reports changed
    // since the last sync. Changes made in the app are merged in as they happen.
    const canSeeFinalReports = canManageFinalReports;
    useEffect(() => { if (canSeeFinalReports) fetchFinalReports(); }, [canSeeFinalReports, fetchFinalReports]);
    const finalReportsByCourse = useMemo(() => {
        if (!canSeeFinalReports || !finalReports) return null;
        const map = {};
        finalReports.forEach(r => { if (r.courseId && r.isDeleted !== true) map[r.courseId] = r; });
        return map;
    }, [canSeeFinalReports, finalReports]);

    const handleRefresh = async () => {
        setIsRefreshing(true);
        try {
            // 'sync': straight to the server, but only for what changed.
            await Promise.all([fetchCourses(true), fetchParticipants(true), canSeeFinalReports ? fetchFinalReports('sync') : null]);
        } finally { setIsRefreshing(false); }
    };

    const handleOpenCourse = (id) => {
        onOpen(id);
        onSetSelectedParticipantId(null);
        setActiveCoursesTab('participants'); 
    };

    const handleOpenTestForm = async (courseId) => {
        if (onOpen) await onOpen(courseId); 
        onSetSelectedParticipantId(null); 
        setActiveCoursesTab('enter-test-scores'); 
    };

    const handleOpenTestFormForParticipant = (participantId) => {
        onSetSelectedParticipantId(participantId);
        setActiveCoursesTab('enter-test-scores');
    };

    const handleOpenAddForm = () => { setCourseToEdit(null); setActiveCoursesTab('add-course'); };
    const handleOpenEditForm = (course) => { setCourseToEdit(course); setActiveCoursesTab('edit-course'); };
    const handleCancelCourseForm = () => { setCourseToEdit(null); setActiveCoursesTab('courses'); };

    const handleSaveCourseAndReturn = async (courseData) => {
        setIsProcessing(true);
        try {
            const payload = { ...courseData };
            
            if (!payload.id) {
                if (currentUserRole) {
                    payload.creatorRole = currentUserRole;
                }
                // People who approve courses do not need their own approved.
                if (canApproveCourses) {
                    payload.approvalStatus = 'approved';
                }
            }

            const editingExisting = !!payload.id;
            let needsBaselineCalculation = false;

            if (payload.course_type === 'IMNCI') {
                if (!editingExisting && !payload.coverageSnapshot) {
                    needsBaselineCalculation = true;
                } else if (editingExisting && courseToEdit) {
                    const oldStatesStr = JSON.stringify([...(courseToEdit.states || [])].sort());
                    const newStatesStr = JSON.stringify([...(payload.states || [])].sort());
                    const oldLocsStr = JSON.stringify([...(courseToEdit.localities || [])].sort());
                    const newLocsStr = JSON.stringify([...(payload.localities || [])].sort());

                    if (oldStatesStr !== newStatesStr || oldLocsStr !== newLocsStr) {
                        needsBaselineCalculation = true;
                    } else if (!payload.coverageSnapshot) {
                        needsBaselineCalculation = true;
                    }
                }
            }

            if (needsBaselineCalculation && healthFacilities) {
                const calculateBaseline = (facilitiesFilter, levelName) => {
                    const phcFacilities = healthFacilities
                        .filter(facilitiesFilter)
                        .filter(f => f['هل_المؤسسة_تعمل'] === 'Yes')
                        .filter(f => ['وحدة صحة الاسرة', 'مركز صحة الاسرة'].includes(f['نوع_المؤسسةالصحية']))
                        .filter(countsForCoverage);

                    const totalPhc = phcFacilities.length;
                    let currentImnciPhcs = 0;
                    phcFacilities.forEach(f => {
                        if (f['وجود_العلاج_المتكامل_لامراض_الطفولة'] === 'Yes') currentImnciPhcs++;
                    });
                    const covBefore = totalPhc > 0 ? (currentImnciPhcs / totalPhc) * 100 : 0;
                    
                    return {
                        name: levelName,
                        totalPhc,
                        phcWithImnciBefore: currentImnciPhcs,
                        covBefore,
                        newPhc: 0,
                        covAfter: covBefore,
                        increase: 0
                    };
                };

                const stateCoverage = payload.states.map(s => calculateBaseline(f => f['الولاية'] === s, s));
                const localityCoverage = payload.localities.map(l => calculateBaseline(f => f['المحلية'] === l, l));

                payload.coverageSnapshot = {
                    totalBudget: Number(payload.course_budget) || 0,
                    costPerParticipant: 0,
                    costPerNewFacility: 0,
                    totalNewFacilities: 0,
                    newImciFacilitiesList: [],
                    stateCoverage,
                    localityCoverage,
                    baselineLockedAt: new Date().toISOString()
                };
            }

            await upsertCourse(payload, currentUserIdentifier);
            await fetchCourses(true); 
            
            if (navigator.onLine) {
                try {
                    const isUpdate = !!courseToEdit;
                    const submitterRole = currentUserRole ? currentUserRole.replace(/_/g, ' ') : 'User';
                    const submitterName = user?.displayName || user?.email || 'A user';
                    const actionText = isUpdate ? 'updated the' : 'added a new';
                    const notifTitle = isUpdate ? 'Course Updated' : 'New Course Added';
                    const notifBody = `${submitterName} (${submitterRole}) has ${actionText} ${payload.course_type} course in ${payload.state} - ${payload.locality}.`;

                    // Only the managers of the course's states and localities;
                    // federal managers get the daily summary (scopedNotify.js).
                    await sendScopedNotification({
                        category: 'course',
                        title: notifTitle,
                        message: notifBody,
                        states: payload.states?.length ? payload.states : payload.state,
                        localities: payload.localities?.length ? payload.localities : payload.locality,
                        actionView: 'courses',
                        actionParams: { courseId: payload.id },
                        sites: EMONC_COURSE_TYPES.includes(payload.course_type) ? ['main', 'emonc'] : ['main'],
                    });
                    
                } catch (fcmError) {
                    console.warn("FCM Error", fcmError);
                }
            }

            setActiveCoursesTab('courses'); 
            setCourseToEdit(null);
            setToast({ show: true, message: t('course_page.toast.saved', 'Course saved successfully!'), type: 'success' });
        } catch (error) {
            await alertDialog(t('course_page.toast.not_saved', 'The course was not saved: {{message}}', { message: error.message }), { title: t('course_page.toast.could_not_save', 'Could not save course') });
        } finally {
            setIsProcessing(false);
        }
    };

    const handleCourseDeleteAction = async (courseId) => {
        const courseToUpdate = allCourses.find(c => c.id === courseId);
        if (!courseToUpdate) return;
        
        setIsProcessing(true);
        try {
            await upsertCourse({ ...courseToUpdate, deletionRequested: false, inRecycleBin: true }, currentUserIdentifier);
            setToast({ show: true, message: t('course_page.toast.moved_to_deleted', 'Course moved to Deleted Courses.'), type: 'success' });
            await fetchCourses(true); 
        } catch (error) {
            setToast({ show: true, message: t('course_page.toast.deletion_process_failed', 'Failed to process deletion: {{message}}', { message: error.message }), type: 'error' });
        } finally {
            setIsProcessing(false);
        }
    };

    const handlePermanentDelete = async (courseId) => { 
        if (await confirmDialog(t('course_page.toast.confirm_permanent_delete', 'Delete this course? It and its participants are hidden everywhere. A federal manager can remove it for good from Deleted Items.'))) {
            setIsProcessing(true);
            try {
                await deleteCourse(courseId, currentUserIdentifier);
                await fetchCourses(true); 
                setToast({ show: true, message: t('course_page.toast.deleted', 'Course deleted. It is now in Deleted Items.'), type: 'success' });
            } catch (error) {
                setToast({ show: true, message: t('course_page.toast.deletion_failed', 'Deletion failed: {{message}}', { message: error.message }), type: 'error' });
            } finally {
                setIsProcessing(false);
            }
        }
    };

    const handleApproveCourse = async (courseId) => {
        const courseToUpdate = allCourses.find(c => c.id === courseId);
        if (courseToUpdate) {
            setIsProcessing(true);
            try {
                await upsertCourse({ ...courseToUpdate, approvalStatus: 'approved' }, currentUserIdentifier);
                await fetchCourses(true); 
                setToast({ show: true, message: t('course_page.toast.approved', 'Course approved successfully!'), type: 'success' });
            } catch (error) {
                setToast({ show: true, message: t('course_page.toast.approval_failed', 'Approval failed: {{message}}', { message: error.message }), type: 'error' });
            } finally {
                setIsProcessing(false);
            }
        }
    };

    const handleRejectCourse = async (courseId) => {
        if (await confirmDialog(t('course_page.toast.confirm_reject', 'Are you sure you want to reject this course? It will be moved to the Deleted Courses bin.'))) {
            const courseToUpdate = allCourses.find(c => c.id === courseId);
            if (courseToUpdate) {
                setIsProcessing(true);
                try {
                    await upsertCourse({ ...courseToUpdate, approvalStatus: 'rejected', inRecycleBin: true }, currentUserIdentifier);
                    await fetchCourses(true); 
                    setToast({ show: true, message: t('course_page.toast.rejected', 'Course rejected and moved to Deleted Courses.'), type: 'info' });
                } catch (error) {
                    setToast({ show: true, message: t('course_page.toast.rejection_failed', 'Rejection failed: {{message}}', { message: error.message }), type: 'error' });
                } finally {
                    setIsProcessing(false);
                }
            }
        }
    };

    const handleRejectDelete = async (course) => {
        setIsProcessing(true);
        try {
            await upsertCourse({ ...course, deletionRequested: false }, currentUserIdentifier);
            await fetchCourses(true); 
            setToast({ show: true, message: t('course_page.toast.deletion_request_rejected', 'Deletion request rejected.'), type: 'success' });
        } catch (error) {
            setToast({ show: true, message: t('course_page.toast.reject_deletion_failed', 'Failed to reject deletion: {{message}}', { message: error.message }), type: 'error' });
        } finally {
            setIsProcessing(false);
        }
    };
    
    const handleRestoreCourse = async (course) => { 
        if (await confirmDialog(t('course_page.toast.confirm_restore', 'Are you sure you want to restore the course: {{type}}?', { type: course.course_type }))) {
            setIsProcessing(true);
            try {
                await upsertCourse({ ...course, inRecycleBin: false }, currentUserIdentifier); 
                await fetchCourses(true); 
                setToast({ show: true, message: t('course_page.toast.restored', 'Course restored successfully!'), type: 'success' });
            } catch (error) {
                setToast({ show: true, message: t('course_page.toast.restore_failed', 'Failed to restore course: {{message}}', { message: error.message }), type: 'error' });
            } finally {
                setIsProcessing(false);
            }
        }
    };

    const handleSaveParticipantTest = async (payload) => {
        setIsProcessing(true);
        try {
            if (!payload.deleted) {
                await upsertParticipantTest(payload);
            }
            if (onBatchUpdate) onBatchUpdate();
        } catch (error) {
            setToast({ show: true, message: t('course_page.toast.test_save_failed', 'Failed to save test score: {{message}}', { message: error.message }), type: 'error' });
        } finally {
            setIsProcessing(false);
        }
    };

    const globalTabs = ['courses', 'add-course', 'edit-course', 'dashboard', 'final-reports', 'deleted-courses', 'course-approvals', 'certificate-approvals', 'advanced-actions', 'edit-tests', 'edit-monitoring-lists'];

    // The dashboards show the course package picked on the Courses tab.
    // Memoised: these feed big dashboards, and new arrays every render would
    // make them recompute on every keystroke elsewhere on the page.
    const packageCourses = useMemo(() => (activeCourseType ? dashboardCourses.filter(c => c.course_type === activeCourseType) : dashboardCourses), [dashboardCourses, activeCourseType]);
    const packageParticipants = useMemo(() => {
        if (!activeCourseType) return dashboardParticipants;
        const ids = new Set(packageCourses.map(c => c.id));
        return dashboardParticipants.filter(p => ids.has(p.courseId));
    }, [dashboardParticipants, packageCourses, activeCourseType]);
    const finalReportCourses = useMemo(() => packageCourses.filter(c => c.approvalStatus !== 'rejected'), [packageCourses]);
    const isGlobalView = globalTabs.includes(activeCoursesTab);

    // Page tabs. Each `go` keeps the side effects the old tab buttons had.
    const pendingApprovalCount = allCourses.filter(c => c.approvalStatus === 'pending' && !c.inRecycleBin).length;
    const deletedCount = allCourses.filter(c => c.inRecycleBin || c.deletionRequested).length;
    const openTab = (id) => () => { setActiveCoursesTab(id); onSetSelectedParticipantId(null); };
    const showTestScores = !isGlobalView && selectedCourse && ['ICCM', 'EENC', 'EmONC', 'Small & Sick Newborn', 'IMNCI', 'ETAT', 'Program Management', 'Comprehensive Package For Community Midwives'].includes(selectedCourse.course_type);
    const showExercises = !isGlobalView && selectedCourse && selectedCourse.course_type === 'IMNCI' && courseHasKind(selectedCourse, 'online');
    const showOsce = !isGlobalView && selectedCourse && selectedCourse.course_type === 'Comprehensive Package For Community Midwives';
    const isMentorship = !isGlobalView && selectedCourse && hasMentorshipForm(selectedCourse, currentParticipant);
    const courseTabs = [
        // Inside a course this tab reads "Back to Courses"; the Android app's top-bar arrow does that.
        (isGlobalView || !IS_NATIVE) && { id: 'courses', label: isGlobalView ? t('course_page.tabs.courses', 'Courses') : t('course_page.tabs.back_to_courses', '← Back to Courses'), short: isGlobalView ? t('course_page.tabs.courses', 'Courses') : t('ui.short.back', 'Back'), go: openTab('courses') },
        isGlobalView && { id: 'dashboard', label: activeCourseType ? t('course_page.tabs.type_dashboard', '{{type}} Dashboard', { type: activeCourseType }) : t('course_page.tabs.courses_dashboard', 'Courses Dashboard'), short: t('ui.short.dashboard', 'Dashboard'), go: openTab('dashboard') },
        isGlobalView && canSeeFinalReports && { id: 'final-reports', label: t('course_page.tabs.final_reports', 'Final Reports'), short: t('ui.short.reports', 'Reports'), go: openTab('final-reports') },
        isGlobalView && canApproveCourses && { id: 'course-approvals', label: t('course_page.approvals.title', 'Course Approvals'), short: t('ui.short.approvals', 'Approvals'), count: pendingApprovalCount, go: openTab('course-approvals') },
        isGlobalView && canManageCourseCertificates && { id: 'certificate-approvals', label: t('course_page.tabs.certificate_approvals', 'Certificate Approvals'), short: t('ui.short.certificates', 'Certificates'), go: openTab('certificate-approvals') },
        isGlobalView && canAccessRecycleBin && { id: 'deleted-courses', label: t('course_page.tabs.deleted_items', 'Deleted Items'), short: t('ui.short.deleted', 'Deleted'), count: deletedCount, go: openTab('deleted-courses') },
        !isGlobalView && selectedCourse && { id: 'participants', label: t('course_page.tabs.participants', 'Participants'), short: t('ui.short.participants', 'Participants'), go: openTab('participants') },
        ...(!isGlobalView && selectedCourse ? (selectedCourse.course_type === 'EmONC' ? [
            { id: 'monitoring-maternal', label: t('course_page.tabs.maternal_monitor', 'Maternal Monitor'), short: t('ui.short.maternal', 'Maternal'), disabled: !currentParticipant, go: () => { setEmoncModule('maternal'); setActiveCoursesTab('monitoring'); } },
            { id: 'monitoring-neonatal', label: t('course_page.tabs.neonatal_monitor', 'Neonatal Monitor'), short: t('ui.short.neonatal', 'Neonatal'), disabled: !currentParticipant, go: () => { setEmoncModule('neonatal'); setActiveCoursesTab('monitoring'); } },
        ] : showOsce ? [
            // The midwives course has no observation grid; its skills are checked with the OSCE checklists.
            { id: 'osce', label: t('course_page.tabs.osce', 'OSCE Checklists'), short: t('ui.short.osce', 'OSCE'), go: () => setActiveCoursesTab('osce') },
        ] : [
            { id: 'monitoring', label: isMentorship ? t('course_page.tabs.mentorship_practice', 'Mentorship Practice') : t('course_page.tabs.monitoring', 'Monitoring'), short: isMentorship ? t('ui.short.practice', 'Practice') : t('ui.short.monitor', 'Monitor'), disabled: !currentParticipant, go: () => setActiveCoursesTab('monitoring') },
        ]) : []),
        !isGlobalView && selectedCourse && { id: 'reports', label: t('course_page.tabs.individual_report', 'Individual Participant Report'), short: t('ui.short.report', 'Report'), go: () => setActiveCoursesTab('reports') },
        showTestScores && { id: 'enter-test-scores', label: t('course_page.tabs.test_scores', 'Test Scores'), short: t('ui.short.tests', 'Tests'), go: () => setActiveCoursesTab('enter-test-scores') },
        showExercises && { id: 'exercises', label: t('course_page.tabs.exercises', 'Exercises'), short: t('ui.short.exercises', 'Exercises'), go: () => setActiveCoursesTab('exercises') },
        // Training link activity (src/training/): who practised and what they did.
        !isGlobalView && selectedCourse?.training && canManageCourse && !isTrainingMode() && { id: 'training-activity', label: t('course_page.tabs.training', 'Training link'), short: t('ui.short.training', 'Training'), go: openTab('training-activity') },
        !isGlobalView && selectedCourse && canManageCourseCertificates && { id: 'course-certificates', label: <>{t('course_page.tabs.certificates', 'Certificates')}{selectedCourse.isCertificateApproved && <span className="ms-2 bg-green-100 text-green-800 text-xs px-2 py-0.5 rounded-full">{t('course_page.status.approved', 'Approved')}</span>}</>, short: t('ui.short.certificates', 'Certificates'), go: openTab('course-certificates') },
    ];
    // Everything that manages courses, gathered in one tab. Each tool keeps its own permission.
    const courseTool = isCourseActive ? canEditDeleteActiveCourse : canEditDeleteInactiveCourse;
    const advancedSections = [
        { id: 'courses', title: t('course_page.advanced.courses', 'Courses'), actions: [
            canAddCourse && { id: 'add', needsPackage: true, icon: Plus, label: t('course_page.buttons.add_course', 'Add New Course'), onClick: handleOpenAddForm },
            canManageSubCourses && { id: 'sub', needsPackage: true, icon: ListTree, label: t('course_page.sub_courses.manage', 'Manage Sub-courses'), onClick: () => setShowSubCourses(true) },
            canApproveCourses && { id: 'approve', icon: CheckCircle, label: t('course_page.approvals.title', 'Course Approvals'), hint: t('course_page.advanced.waiting', '{{n}} waiting', { n: pendingApprovalCount }), onClick: openTab('course-approvals') },
            canManageCourseCertificates && { id: 'certificates', icon: Award, label: t('course_page.tabs.certificate_approvals', 'Certificate Approvals'), onClick: openTab('certificate-approvals') },
            canSeeFinalReports && { id: 'final', icon: FileSignature, label: t('course_page.tabs.final_reports', 'Final Reports'), onClick: openTab('final-reports') },
            canAccessRecycleBin && { id: 'deleted', icon: Trash2, label: t('course_page.tabs.deleted_items', 'Deleted Items'), hint: String(deletedCount), onClick: openTab('deleted-courses') },
            can('canUseCourseSyncTool') && { id: 'sync', icon: AlertTriangle, label: t('course_page.buttons.total_sync', 'Total Sync Tool'), onClick: () => setShowMigrationModal(true) },
        ].filter(Boolean) },
        { id: 'forms', title: t('course_page.advanced.forms', 'Tests and monitoring'), actions: canManageSubCourses ? [
            { id: 'tests', icon: FileText, label: t('course_page.forms.tests_title', 'Pre-test and post-test questions'), onClick: openTab('edit-tests') },
            { id: 'lists', icon: ListChecks, label: t('course_page.forms.lists_title', 'Monitoring lists'), onClick: openTab('edit-monitoring-lists') },
        ] : [] },
        { id: 'open', title: t('course_page.advanced.open_course', 'Open course: {{name}}', { name: selectedCourse ? [selectedCourse.course_type, courseLocationText(selectedCourse)].filter(Boolean).join(' · ') : '' }), actions: selectedCourse && canManageCourse ? [
            { id: 'participants', icon: Users, label: t('course_page.tabs.participants', 'Participants'), hint: t('course_page.advanced.participants_hint', 'Add, import or copy'), onClick: openTab('participants') },
            courseTool && { id: 'edit', icon: Edit, label: t('course_page.advanced.edit_course', 'Edit course'), onClick: () => handleOpenEditForm(selectedCourse) },
            onOpenAttendanceManager && { id: 'attendance', icon: CalendarDays, label: t('course_page.advanced.attendance', 'Attendance'), onClick: () => onOpenAttendanceManager(selectedCourse.id) },
            canManageCourseCertificates && { id: 'course-certificates', icon: Award, label: t('course_page.tabs.certificates', 'Certificates'), onClick: openTab('course-certificates') },
        ].filter(Boolean) : [] },
    ];
    if (advancedSections.some(s => s.actions.length)) {
        courseTabs.push({ id: 'advanced-actions', label: t('course_page.advanced.title', 'Advanced course actions'), short: t('course_page.advanced.short', 'Advanced'), go: openTab('advanced-actions') });
    }
    // The app's round "Add" button (bottom corner) adds a course while the course list is open.
    usePageAddButton(t('course_page.buttons.add_course', 'Add New Course'), handleOpenAddForm,
        canAddCourse && activeCoursesTab === 'courses' && !!activeCourseType && !showTypeReport && !isProcessing);
    const activeCourseTabId =
        ['courses', 'add-course', 'edit-course'].includes(activeCoursesTab) ? 'courses'
        : ['participants', 'participant-form', 'participant-migration'].includes(activeCoursesTab) ? 'participants'
        : ['edit-tests', 'edit-monitoring-lists'].includes(activeCoursesTab) ? 'advanced-actions'
        : activeCoursesTab === 'monitoring' && selectedCourse?.course_type === 'EmONC' ? `monitoring-${emoncModule}`
        : activeCoursesTab === 'monitoring' && showOsce ? 'osce'
        : activeCoursesTab;

    return (
        <Card>
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: '' })} />}
            <PageTabs
                className="md:mb-0"
                tabs={courseTabs}
                active={activeCourseTabId}
                onChange={async (id) => {
                    const tab = courseTabs.find(x => x && x.id === id);
                    if (!tab || isProcessing || tab.disabled) return;
                    if (listUnsaved.current && !await confirmDialog(t('course_page.forms.confirm_discard', 'Discard the changes you have not saved?'))) return;
                    tab.go();
                }}
            />
            
            {canManageSubCourses && activeCourseType && (
                <SubCourseManager key={activeCourseType} isOpen={showSubCourses} onClose={() => setShowSubCourses(false)} courseType={activeCourseType} />
            )}

            <div className="p-4">
                {activeCoursesTab === 'advanced-actions' && (
                    <Suspense fallback={<PageSkeleton />}>
                        <AdvancedCourseActions sections={advancedSections} packages={coursePackages(t)} courseType={activeCourseType} onCourseType={setActiveCourseType} disabled={isProcessing} />
                    </Suspense>
                )}
                {['edit-tests', 'edit-monitoring-lists'].includes(activeCoursesTab) && canManageSubCourses && (
                    <Suspense fallback={<PageSkeleton />}>
                        <CourseFormsEditor key={activeCoursesTab} type={activeCoursesTab === 'edit-tests' ? 'test' : 'monitoring'} onBack={openTab('advanced-actions')} onDirty={noteUnsaved} />
                    </Suspense>
                )}

                {activeCoursesTab === 'courses' && (
                    <>
                        {!activeCourseType ? (
                            <Landing active={activeCourseType} onPick={(type) => setActiveCourseType(type)} counts={packageCounts} />
                        ) : showTypeReport ? (
                            <Suspense fallback={<PageSkeleton />}>
                                <CourseTypeReportView
                                    courseType={activeCourseType}
                                    courses={typeReportCourses}
                                    participants={dashboardParticipants}
                                    healthFacilities={healthFacilities || []}
                                    initialFilters={{ state: filterState, locality: filterLocality, subType: filterSubCourse, project: filterProject }}
                                    onOpenCourseReport={onOpenReport}
                                    onBack={() => setShowTypeReport(false)}
                                />
                            </Suspense>
                        ) : (
                            <div>
                                <PullToRefresh onRefresh={handleRefresh} disabled={isRefreshing || isProcessing} />
                                <FilterPanel className="mb-4" activeCount={[filterState, filterLocality, filterSubCourse, filterProject].filter(v => v && v !== 'All').length}>
                                    <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                                        <FormGroup label={t('course_page.filters.by_state', 'Filter by State')}><Select disabled={isProcessing} value={filterState} onChange={(e) => setFilterState(e.target.value)}>{filterStateOptions.map(s => <option key={s} value={s}>{s === 'All' ? t('course_page.filters.all', 'All') : s}</option>)}</Select></FormGroup>
                                        <FormGroup label={t('course_page.filters.by_locality', 'Filter by Locality')}><Select disabled={isProcessing || filterLocalityOptions.length <= 1} value={filterLocality} onChange={(e) => setFilterLocality(e.target.value)}>{filterLocalityOptions.map(l => <option key={l} value={l}>{l === 'All' ? t('course_page.filters.all', 'All') : l}</option>)}</Select></FormGroup>
                                        <FormGroup label={t('course_page.filters.by_subcourse', 'Filter by Sub-course')}><Select disabled={isProcessing || filterSubCourseOptions.length <= 1} value={filterSubCourse} onChange={(e) => setFilterSubCourse(e.target.value)}>{filterSubCourseOptions.map(s => <option key={s} value={s}>{s === 'All' ? t('course_page.filters.all', 'All') : subCourseLabel(s, activeCourseType)}</option>)}</Select></FormGroup>
                                        <FormGroup label={t('course_page.filters.by_project', 'Filter by Project')}><Select disabled={isProcessing || filterProjectOptions.length <= 1} value={filterProject} onChange={(e) => setFilterProject(e.target.value)}>{filterProjectOptions.map(p => <option key={p} value={p}>{p === 'All' ? t('course_page.filters.all', 'All') : p}</option>)}</Select></FormGroup>
                                    </div>
                                </FilterPanel>
                                
                                {coursesLoading ? <SkeletonTable /> : <CoursesTable
                                    toolbarExtra={
                                        <>
                                            <CoursePageMoreMenu
                                                disabled={isProcessing}
                                                items={[
                                                    { label: t('course_page.buttons.comprehensive_report', 'Comprehensive {{type}} Report', { type: activeCourseType }), icon: ClipboardList, onClick: () => setShowTypeReport(true) },
                                                    { label: t('course_page.buttons.change_package', 'Change Course Package'), icon: Archive, onClick: () => setActiveCourseType(null) },
                                                    canManageSubCourses && { label: t('course_page.sub_courses.manage', 'Manage Sub-courses'), icon: ClipboardList, onClick: () => setShowSubCourses(true) },
                                                    { label: isRefreshing ? t('course_page.buttons.refreshing', 'Refreshing…') : t('course_page.buttons.refresh', 'Refresh Data'), icon: RefreshCw, onClick: handleRefresh, disabled: isRefreshing },
                                                    can('canUseCourseSyncTool') && { label: t('course_page.buttons.total_sync', 'Total Sync Tool'), icon: AlertTriangle, onClick: () => setShowMigrationModal(true), danger: true },
                                                ].filter(Boolean)}
                                            />
                                        </>
                                    }
                                    courses={courses} onOpen={handleOpenCourse} onEdit={handleOpenEditForm} onDelete={handleCourseDeleteAction} 
                                    onOpenReport={onOpenReport} onOpenTestForm={handleOpenTestForm} onOpenAttendanceManager={onOpenAttendanceManager} 
                                    canEditDeleteActiveCourse={canEditDeleteActiveCourse} canEditDeleteInactiveCourse={canEditDeleteInactiveCourse}
                                    userStates={userStates} userLocalities={userLocalities} onAddFinalReport={onAddFinalReport} canManageFinalReport={canManageFinalReports}
                                    canManageFinalReportDocument={canSeeFinalReports}
                                    finalReportsByCourse={finalReportsByCourse}
                                    isProcessing={isProcessing}
                                />}
                            </div>
                        )}
                    </>
                )}

                {activeCoursesTab === 'dashboard' && (
                    <div className="mt-4">
                        {isLoading?.healthFacilities ? (
                            <PageSkeleton />
                        ) : (
                            <CompiledReportView 
                                allCourses={packageCourses} 
                                allParticipants={packageParticipants} 
                                allHealthFacilities={healthFacilities || []} 
                                courseType={activeCourseType || null}
                            />
                        )}
                    </div>
                )}

                {activeCoursesTab === 'final-reports' && canSeeFinalReports && (
                    <div className="mt-4">
                        <Suspense fallback={<PageSkeleton />}>
                            <FinalReportsDashboard
                                courseType={activeCourseType || null}
                                courses={finalReportCourses}
                                reportsByCourse={finalReportsByCourse || {}}
                                loading={!finalReports}
                                onOpenFullReport={canManageFinalReports ? onAddFinalReport : undefined}
                            />
                        </Suspense>
                    </div>
                )}

                {activeCoursesTab === 'course-approvals' && canApproveCourses && (
                    <CourseApprovalsView 
                        courses={allCourses} 
                        onApproveCourse={handleApproveCourse}
                        onRejectCourse={handleRejectCourse}
                        isProcessing={isProcessing}
                    />
                )}

                {activeCoursesTab === 'certificate-approvals' && canManageCourseCertificates && (
                    <CertificateApprovalsView 
                        allCourses={allCourses} 
                        courseType={activeCourseType || null}
                        setToast={setToast} 
                        canApproveCertificates={canApproveCertificates}
                    />
                )}

                {/* Per-course certificate management. Scoped to just this course, so
                    the same approve / customise / designer tools work without leaving
                    the course. Guarded twice: the tab is hidden without permission and
                    the panel itself refuses to render, so a stale activeCoursesTab
                    value can't expose it. */}
                {activeCoursesTab === 'training-activity' && selectedCourse && canManageCourse && !isTrainingMode() && (
                    <Suspense fallback={<Card className="p-6 text-center text-sm text-gray-500">…</Card>}>
                        <TrainingActivityView course={selectedCourse} />
                    </Suspense>
                )}

                {activeCoursesTab === 'course-certificates' && selectedCourse && (
                    canManageCourseCertificates ? (
                        <CertificateApprovalsView
                            allCourses={[selectedCourse]}
                            setToast={setToast}
                            canApproveCertificates={canApproveCertificates}
                            singleCourseMode
                        />
                    ) : (
                        <Card className="p-6 text-center text-sm text-gray-600">
                            {t('course_page.no_cert_permission', 'You do not have permission to manage certificates for this course.')}
                        </Card>
                    )
                )}

                {activeCoursesTab === 'deleted-courses' && (
                    <>
                        <DeletedCoursesView courses={allCourses.filter(c => c.inRecycleBin || c.deletionRequested)} onRestore={handleRestoreCourse} onPermanentDelete={handlePermanentDelete} isProcessing={isProcessing} />
                        <div className="mt-8 border-t border-gray-200 pt-6">
                            <h3 className="text-lg font-semibold text-gray-800 mb-3">{t('course_page.deleted.records', 'Deleted course records')}</h3>
                            <Suspense fallback={<PageSkeleton />}>
                                <DeletedItemsPanel types={['courses', 'participants', 'participantTests', 'cases', 'observations', 'finalReports', 'exerciseAttempts', 'exerciseDefinitions']} />
                            </Suspense>
                        </div>
                    </>
                )}
                
                {(activeCoursesTab === 'add-course' || activeCoursesTab === 'edit-course') && (
                    <CourseForm 
                        courseType={activeCourseType} 
                        initialData={courseToEdit} 
                        onCancel={handleCancelCourseForm} 
                        onSave={handleSaveCourseAndReturn} 
                        facilitatorsList={facilitatorsList} 
                        fundersList={funders || []} 
                        federalCoordinatorsList={federalCoordinators || []} 
                        stateCoordinatorsList={stateCoordinators || []} 
                        localityCoordinatorsList={localityCoordinators || []} 
                        userStates={userStates} 
                        userLocalities={userLocalities} 
                        canSaveIncompleteCourse={can('canSaveIncompleteCourse')}
                    />
                )}
                
                {loadingDetails && (!globalTabs.includes(activeCoursesTab)) ? <div className="mt-4"><PageSkeleton /></div> : (
    <>
        {/* --- PARTICIPANTS TABLE --- */}
{['participants', 'participant-form', 'participant-migration'].includes(activeCoursesTab) && selectedCourse && (
    <ParticipantsView
        key={selectedCourse.id}
        course={selectedCourse} 
        participants={participants} 
        onOpen={(id) => { 
            onSetSelectedParticipantId(id); 
            setActiveCoursesTab('monitoring'); // Fix: Force to monitoring tab
            setEmoncModule('maternal'); // Fix: Always start on Maternal to ensure state clears
        }}
        onOpenReport={onOpenParticipantReport} 
        onBatchUpdate={onBatchUpdate} 
        onOpenTestFormForParticipant={handleOpenTestFormForParticipant}
        isCourseActive={isCourseActive} 
        canAddParticipant={canManageCourse} 
        canImportParticipants={can('canImportParticipants')}
        canCleanParticipantData={can('canCleanParticipantData')} 
        canBulkEditParticipants={can('canBulkEditParticipants')}
        canManageCourseBin={canAccessRecycleBin}
        canAddMonitoring={(canManageCourse && isCourseActive) || canManageInactive || canEditDeleteInactiveCourse}
        canEditDeleteParticipantActiveCourse={canManageCourse} 
        canEditDeleteParticipantInactiveCourse={canEditDeleteInactiveCourse}
        canManageCertificates={canManageCourseCertificates}
        copySourceCourses={copySourceCourses}
    />
)}

{activeCoursesTab === 'participants' && !selectedCourse && activeCoursesTab !== 'courses' && <EmptyState message={t('course_page.select_course_participants', "Please select a course from the 'Courses' tab to view participants.")} />}

{/* --- SPLIT SCREEN MONITORS VIEW OR STANDALONE --- */}
{activeCoursesTab === 'monitoring' && !showOsce && selectedCourse && currentParticipant && (
    <Suspense fallback={<PageSkeleton />}>
        {selectedCourse.course_type === 'EmONC' ? (
            emoncModule === 'maternal' ? (
                <MaternalEmergencyMonitoring 
                    course={selectedCourse} 
                    participant={currentParticipant} 
                    participants={participants}
                    onChangeParticipant={(id) => onSetSelectedParticipantId(id)}
                    onCancel={() => setActiveCoursesTab('participants')} 
                    switchModule={(mod) => setEmoncModule(mod)} 
                />
            ) : (
                <NeonatalEmergencyMonitoring 
                    course={selectedCourse} 
                    participant={currentParticipant} 
                    participants={participants}
                    onChangeParticipant={(id) => onSetSelectedParticipantId(id)}
                    onCancel={() => setActiveCoursesTab('participants')} 
                    switchModule={(mod) => setEmoncModule(mod)} 
                />
            )
        ) : hasMentorshipForm(selectedCourse, currentParticipant) ? (
            <MentorshipMonitoringView
                course={selectedCourse}
                participant={currentParticipant}
                participants={participants}
                onChangeParticipant={(id) => onSetSelectedParticipantId(id)}
            />
        ) : (
            <ObservationView 
                course={selectedCourse} 
                participant={currentParticipant} 
                participants={participants} 
                onChangeParticipant={(id) => onSetSelectedParticipantId(id)} 
            />
        )}
    </Suspense>
)}




        {activeCoursesTab === 'reports' && selectedCourse && <Suspense fallback={<PageSkeleton />}><ReportsView course={selectedCourse} participants={withoutPractice(participants)} allObs={withoutPractice(liveAllObs) || undefined} allCases={withoutPractice(liveAllCases) || undefined} allTests={withoutPractice(participantTests)} /></Suspense>}
        
        {activeCoursesTab === 'enter-test-scores' && selectedCourse && (
            <CourseTestForm
                course={selectedCourse} participants={participants} participantTests={participantTests} initialParticipantId={selectedParticipantId}
                onSaveTest={handleSaveParticipantTest} 
                onCancel={() => setActiveCoursesTab(selectedParticipantId ? 'participants' : 'courses')}
                onSave={() => { setActiveCoursesTab('participants'); onBatchUpdate(); }} 
                canManageTests={canManageCourse || canManageInactive} 
                onSaveParticipant={async (participantData, facilityUpdateData) => {
                    const savedParticipant = await saveParticipantAndSubmitFacilityUpdate(participantData, facilityUpdateData, currentUserIdentifier);
                    if (facilityUpdateData) setToast({ show: true, message: t('course_page.toast.facility_update_submitted', 'Facility update submitted for approval.'), type: 'info' });
                    return savedParticipant;
                }}
            />
        )}

        {(activeCoursesTab === 'osce' || (activeCoursesTab === 'monitoring' && showOsce)) && selectedCourse && (
            <Suspense fallback={<PageSkeleton />}>
                <CpcmOsceView
                    participants={participants}
                    selectedParticipantId={selectedParticipantId}
                    canEdit={canManageCourse || canManageInactive}
                    assessorName={currentUserIdentifier}
                    onSaved={onBatchUpdate}
                />
            </Suspense>
        )}

        {activeCoursesTab === 'exercises' && selectedCourse && (
            <CourseExercisesView
                course={selectedCourse}
                participants={participants}
                selectedParticipantId={selectedParticipantId}
            />
        )}

        {activeCoursesTab === 'exercises' && !selectedCourse && (
            <EmptyState message={t('course_page.select_course_exercises', "Please select a course from the 'Courses' tab to open the exercises.")} />
        )}
    </>
)}





            </div>

            {/* RENDER THE MODAL COMPONENT */}
            <FacilitatorIdMigrationModal 
                isOpen={showMigrationModal} 
                onClose={() => setShowMigrationModal(false)} 
                onComplete={handleRefresh} 
            />
        </Card>
    );
}

const MultiSelectDropdown = ({ options, selectedValues, onChange, placeholder, disabled }) => {
    const [isOpen, setIsOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (ref.current && !ref.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [ref]);

    const toggleSelection = (value) => {
        if (selectedValues.includes(value)) {
            onChange(selectedValues.filter(v => v !== value));
        } else {
            onChange([...selectedValues, value]);
        }
    };

    const displayNames = selectedValues.map(val => {
        const opt = options.find(o => o.value === val);
        return opt ? opt.label : val;
    }).join('، ');

    return (
        <div className="relative" ref={ref}>
            <div 
                className={`border border-gray-300 rounded-md p-2 text-sm w-full bg-white flex justify-between items-center min-h-[42px] cursor-pointer ${disabled ? 'bg-gray-100 cursor-not-allowed' : 'hover:border-sky-400'}`}
                onClick={() => !disabled && setIsOpen(!isOpen)}
            >
                <span className="truncate text-gray-700">{selectedValues.length > 0 ? displayNames : placeholder}</span>
                <svg className={`w-4 h-4 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
            </div>
            {isOpen && !disabled && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-xl max-h-60 overflow-y-auto">
                    {options.map(opt => (
                        <label key={opt.value} className="flex items-center p-2 hover:bg-sky-50 cursor-pointer border-b border-gray-100 last:border-0 m-0">
                            <input type="checkbox" checked={selectedValues.includes(opt.value)} onChange={() => toggleSelection(opt.value)} className="ms-3 h-4 w-4 text-sky-600 rounded border-gray-300 focus:ring-sky-500 cursor-pointer" />
                            <span className="text-sm text-gray-700 font-medium">{opt.label}</span>
                        </label>
                    ))}
                    {options.length === 0 && <div className="p-3 text-gray-500 text-sm text-center">لا توجد خيارات</div>}
                </div>
            )}
        </div>
    );
};

const SearchableSelect = ({ label, options, value, onChange, onOpenNewForm, placeholder, disabled }) => {
    const { t } = useTranslation();
     const [isOpen, setIsOpen] = useState(false);
    const [inputValue, setInputValue] = useState(value || '');
    const ref = useRef(null);

    useEffect(() => {
        setInputValue(value || '');
    }, [value]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (ref.current && !ref.current.contains(event.target)) {
                setIsOpen(false);
                setInputValue(value || '');
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [ref, value]);

    const filteredOptions = useMemo(() => {
        if (!inputValue) return options;
        return options.filter(opt => textIncludes(opt.name, inputValue));
    }, [options, inputValue]);

    const isNewEntry = inputValue && !options.some(opt => lowerText(opt.name) === lowerText(inputValue));

    const handleSelect = (option) => {
        onChange(option.name);
        setInputValue(option.name);
        setIsOpen(false);
    };

    const handleAddNew = () => {
        if (onOpenNewForm) {
            onOpenNewForm(inputValue);
            setIsOpen(false);
        }
    };

    return (
        <div className="relative" ref={ref}>
            <Input
                type="text"
                value={inputValue}
                onChange={(e) => {
                    setInputValue(e.target.value);
                    setIsOpen(true);
                    if (e.target.value === '') {
                        onChange('');
                    }
                }}
                onFocus={() => setIsOpen(true)}
                placeholder={placeholder}
                disabled={disabled}
            />
            {isOpen && !disabled && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-60 overflow-y-auto">
                    {onOpenNewForm && (
                        <div
                            className={`p-2 cursor-pointer font-medium text-indigo-600 hover:bg-gray-100 ${isNewEntry ? 'border-b' : ''}`}
                            onClick={handleAddNew}
                        >
                           {t('course_page.select.add_value', '+ Add "{{value}}"', { value: isNewEntry ? inputValue : t('course_page.select.new_label', 'New {{label}}', { label: label ? label.replace(':', '') : '' }) })}
                        </div>
                    )}
                    {filteredOptions.length > 0 ? (
                        filteredOptions.map(opt => (
                            <div
                                key={opt.id}
                                className="p-2 cursor-pointer hover:bg-gray-100"
                                onClick={() => handleSelect(opt)}
                            >
                                {opt.name}
                            </div>
                        ))
                    ) : (
                        <div className="p-2 text-gray-500">{t('course_page.select.no_results', 'No results found.')}</div>
                    )}
                </div>
            )}
        </div>
    );
};

export function CourseForm({ 
    courseType, initialData, facilitatorsList, fundersList, onCancel, onSave, 
    federalCoordinatorsList = [], stateCoordinatorsList = [], localityCoordinatorsList = [],
    userStates, userLocalities, canSaveIncompleteCourse = false
}) {
    // --- BINDING LATEST NAMES ---
    const getFacName = (id, oldName) => {
        if (id && facilitatorsList) {
            const f = facilitatorsList.find(fac => fac.id === id);
            if (f) return f.name;
        }
        return oldName || '';
    };
    
    // --- Helper Component for Mandatory Fields ---
    const ReqLabel = ({ text, required = true }) => (
        <span className="flex items-center gap-1">
            {text} {required && <span className="text-red-500 font-bold text-lg leading-none">*</span>}
        </span>
    );

    const availableStates = useMemo(() => {
        const allStates = Object.keys(STATE_LOCALITIES).sort((a, b) => STATE_LOCALITIES[a].ar.localeCompare(STATE_LOCALITIES[b].ar));
        if (!userStates || userStates.length === 0) {
            return allStates;
        }
        return allStates.filter(s => userStates.includes(s));
    }, [userStates]);

    const [isSaving, setIsSaving] = useState(false);

    const [courseLevel, setCourseLevel] = useState(initialData?.course_level || (isFederalCourse(initialData) ? COURSE_LEVELS.FEDERAL : COURSE_LEVELS.STATE));

    const [states, setStates] = useState(initialData?.states || (initialData?.state ? initialData.state.split(',').map(s=>s.trim()) : (userStates && userStates.length === 1 ? [userStates[0]] : [])));
    
    const availableLocalities = useMemo(() => {
        if (!states || states.length === 0) return [];
        let allLocalities = [];
        states.forEach(s => {
            if (STATE_LOCALITIES[s]) {
                allLocalities = [...allLocalities, ...(STATE_LOCALITIES[s].localities || [])];
            }
        });
        const uniqueLocalities = Array.from(new Map(allLocalities.map(item => [item.en, item])).values()).sort((a,b) => a.ar.localeCompare(b.ar));
        
        if (!userLocalities || userLocalities.length === 0) {
            return uniqueLocalities;
        }
        return uniqueLocalities.filter(l => userLocalities.includes(l.en) || userLocalities.includes(l.ar));
    }, [states, userLocalities]);

    const [localities, setLocalities] = useState(initialData?.localities || (initialData?.locality ? initialData.locality.split(',').map(l=>l.trim()) : (userLocalities && userLocalities.length === 1 ? [userLocalities[0]] : [])));
    
    const [hall, setHall] = useState(initialData?.hall || '');
    const [hallEnglish, setHallEnglish] = useState(initialData?.hall_english || '');
    const [startDate, setStartDate] = useState(initialData?.start_date || '');
    const [courseDuration, setCourseDuration] = useState(initialData?.course_duration || 7);
    const [coordinator, setCoordinator] = useState(initialData?.coordinator || '');
    const [participantsCount, setParticipantsCount] = useState(initialData?.participants_count || 0);
    const [courseBudget, setCourseBudget] = useState(initialData?.course_budget || '');
    const [supporter, setSupporter] = useState(initialData?.funded_by || '');
    const [stateCoordinator, setStateCoordinator] = useState(initialData?.state_coordinator || '');
    const [localityCoordinator, setLocalityCoordinator] = useState(initialData?.locality_coordinator || '');
    const [courseProject, setCourseProject] = useState(initialData?.course_project || '');
    const [implementedBy, setImplementedBy] = useState(initialData?.implemented_by || '');

    const [director, setDirector] = useState(() => getFacName(initialData?.directorId, initialData?.director));
    const [clinical, setClinical] = useState(() => getFacName(initialData?.clinical_instructorId, initialData?.clinical_instructor));

    const [directorImciSubType, setDirectorImciSubType] = useState(initialData?.director_imci_sub_type || '');
    const [clinicalImciSubType, setClinicalImciSubType] = useState(initialData?.clinical_instructor_imci_sub_type || '');

    // The package's sub-courses, from the database.
    const subCourseTypes = useSubCourses()(courseType);
    const canManageSubCourses = useCanManageSubCourses();
    const [showSubCourses, setShowSubCourses] = useState(false);

    const COURSE_GROUPS = ['Group A', 'Group B', 'Group C', 'Group D'];

    const isImnci = courseType === 'IMNCI';
    const isInfectionControl = courseType === 'IPC';
    const isIccm = courseType === 'ICCM';
    const isCpcm = courseType === 'Comprehensive Package For Community Midwives';
    const isSmallAndSick = courseType === 'Small & Sick Newborn';
    const isEmonc = courseType === 'EmONC';
    const isEtat = courseType === 'ETAT';
    const isProgramManagement = courseType === 'Program Management';

    // iCCM and the midwives package usually have a single sub-course: it is
    // filled in without asking, and the pickers appear once there is a choice.
    const isSingleSubCourse = (isIccm || isCpcm) && subCourseTypes.length <= 1;
    const directorSubCourse = directorImciSubType || subCourseTypes[0] || '';
    const clinicalSubCourse = clinicalImciSubType || subCourseTypes[0] || '';
    const facilitatorSubCourse = (assignment) => assignment.imci_sub_type || ((isIccm || isCpcm) ? subCourseTypes[0] : '') || '';

    const [groups, setGroups] = useState(initialData?.facilitatorAssignments?.length > 0 ? [...new Set(initialData.facilitatorAssignments.map(a => a.group))] : ['Group A', 'Group B']);

    const [facilitatorGroups, setFacilitatorGroups] = useState(() => {
        if (initialData?.facilitatorAssignments?.length > 0) {
            const groupsMap = {};
            initialData.facilitatorAssignments.forEach(assignment => {
                if (!groupsMap[assignment.group]) {
                    groupsMap[assignment.group] = [];
                }
                groupsMap[assignment.group].push({
                    name: getFacName(assignment.facilitatorId, assignment.name), 
                    imci_sub_type: assignment.imci_sub_type,
                    facilitatorId: assignment.facilitatorId 
                });
            });
            const initialGroups = [...new Set(initialData.facilitatorAssignments.map(a => a.group))];
            initialGroups.forEach(group => {
                if (!groupsMap[group]) {
                    groupsMap[group] = [];
                }
            });
            return groupsMap;
        }
        return {
            'Group A': [{ imci_sub_type: '', name: '' }, { imci_sub_type: '', name: '' }],
            'Group B': [{ imci_sub_type: '', name: '' }, { imci_sub_type: '', name: '' }]
        };
    });

    const [error, setError] = useState('');

    // The whole facilitator list is offered for every role: the people
    // tagged for this package come first, but nobody is hidden — a package
    // with nobody tagged yet used to offer an empty search, so no director
    // or facilitator could be chosen and the course could not be created.
    const directorOptions = useMemo(() => facilitatorOptionsFor(facilitatorsList, (f) => {
        const fCourses = Array.isArray(f.courses) ? f.courses : [];
        if (isProgramManagement) return true;
        if (isCpcm) {
            return fCourses.includes('ICCM') || fCourses.includes('IMNCI') || fCourses.includes('Comprehensive Package For Community Midwives');
        }
        if (isSmallAndSick) {
            return fCourses.includes('SSNC') || fCourses.includes('Small & Sick Newborn');
        }
        return f.directorCourse === 'Yes';
    }), [facilitatorsList, isCpcm, isSmallAndSick, isProgramManagement]);

    const clinicalInstructorOptions = useMemo(() => facilitatorOptionsFor(facilitatorsList,
        (f) => f.isClinicalInstructor === 'Yes' || f.directorCourse === 'Yes'), [facilitatorsList]);

    const facilitatorOptions = useMemo(() => facilitatorOptionsFor(facilitatorsList, (f) => {
        const fCourses = Array.isArray(f.courses) ? f.courses : [];
        if (isProgramManagement) return true;
        if (isIccm || isCpcm) return fCourses.includes('ICCM') || fCourses.includes('IMNCI') || fCourses.includes('Comprehensive Package For Community Midwives');
        if (isInfectionControl) return fCourses.includes('IPC');
        if (isSmallAndSick) return fCourses.includes('SSNC') || fCourses.includes('Small & Sick Newborn');
        if (isEmonc) return fCourses.includes('EmONC') || fCourses.includes('EENC');
        return fCourses.includes(courseType);
    }), [facilitatorsList, courseType, isInfectionControl, isIccm, isCpcm, isProgramManagement, isSmallAndSick, isEmonc]);

    const federalCoordinatorOptions = useMemo(() => {
        return federalCoordinatorsList.map(c => ({ id: c.id, name: c.name }));
    }, [federalCoordinatorsList]);

    const stateCoordinatorOptions = useMemo(() => {
        const sortedList = [...stateCoordinatorsList].sort((a, b) => {
            const aIsMatch = states.includes(a.state);
            const bIsMatch = states.includes(b.state);
            if (aIsMatch && !bIsMatch) return -1;
            if (!aIsMatch && bIsMatch) return 1;
            return a.name.localeCompare(b.name);
        });
        return sortedList.map(c => ({ id: c.id, name: `${c.name} (${c.state})` }));
    }, [stateCoordinatorsList, states]);

    const localityCoordinatorOptions = useMemo(() => {
        const sortedList = [...localityCoordinatorsList].sort((a, b) => {
            const aIsExact = states.includes(a.state) && localities.includes(a.locality);
            const bIsExact = states.includes(b.state) && localities.includes(b.locality);
            if (aIsExact && !bIsExact) return -1;
            if (!aIsExact && bIsExact) return 1;

            const aIsStateMatch = states.includes(a.state);
            const bIsStateMatch = states.includes(b.state);
            if (aIsStateMatch && !bIsStateMatch) return -1;
            if (!aIsStateMatch && bIsStateMatch) return 1;

            return a.name.localeCompare(b.name);
        });
        return sortedList.map(c => ({ id: c.id, name: `${c.name} (${c.locality}, ${c.state})` }));
    }, [localityCoordinatorsList, states, localities]);

    const funderOptions = useMemo(() => {
        return (fundersList || []).map(f => ({ id: f.id, name: f.orgName }));
    }, [fundersList]);

    const projectOptions = useMemo(() => {
        if (!fundersList) return [];
        const allProjects = fundersList.flatMap(partner => partner.projects || []);
        const uniqueProjects = [...new Set(allProjects)].sort();
        return uniqueProjects.map(proj => ({ id: proj, name: proj }));
    }, [fundersList]);

    const addFacilitatorToGroup = (groupName) => {
        setFacilitatorGroups(prev => ({
            ...prev,
            [groupName]: [...prev[groupName], { imci_sub_type: '', name: '' }]
        }));
    };

    const removeFacilitatorFromGroup = (groupName, index) => {
        setFacilitatorGroups(prev => ({
            ...prev,
            [groupName]: prev[groupName].filter((_, i) => i !== index)
        }));
    };

    const updateFacilitatorAssignment = (groupName, index, field, value) => {
        setFacilitatorGroups(prev => ({
            ...prev,
            [groupName]: prev[groupName].map((item, i) => (i === index ? { ...item, [field]: value } : item))
        }));
    };

    const addGroup = () => {
        const nextGroupIndex = groups.length;
        if (nextGroupIndex < COURSE_GROUPS.length) {
            const newGroup = COURSE_GROUPS[nextGroupIndex];
            setGroups(prev => [...prev, newGroup]);
            setFacilitatorGroups(prev => ({
                ...prev,
                [newGroup]: [{ imci_sub_type: '', name: '' }]
            }));
        }
    };

    const removeGroup = (groupName) => {
        setGroups(prev => prev.filter(g => g !== groupName));
        setFacilitatorGroups(prev => {
            const newGroups = { ...prev };
            delete newGroups[groupName];
            return newGroups;
        });
    };

    // ---- Language: the form follows the app language (it was Arabic only). ----
    const { i18n: formI18n } = useTranslation();
    const isAr = String(formI18n.language || 'ar').startsWith('ar');
    const L = (ar, en) => (isAr ? ar : en);

    // ---- Which required fields are still empty, per section. ----
    const hasFacilitator = groups.some(g => (facilitatorGroups[g] || []).some(a => a.name));
    const missing = {
        states: states.length === 0,
        localities: localities.length === 0,
        hall: !hall || !hall.trim(),
        startDate: !startDate,
        courseDuration: !courseDuration || courseDuration <= 0,
        participantsCount: !participantsCount || participantsCount <= 0,
        coordinator: !coordinator,
        supporter: !supporter,
        implementedBy: !implementedBy,
        director: !isInfectionControl && !director,
        facilitators: !isInfectionControl && !isSmallAndSick && !hasFacilitator,
    };
    const SECTION_FIELDS = {
        basics: ['states', 'localities', 'hall', 'startDate', 'courseDuration', 'participantsCount'],
        coordination: ['coordinator', 'supporter', 'implementedBy'],
        leadership: ['director'],
        facilitators: ['facilitators'],
    };
    const missingIn = (sec) => SECTION_FIELDS[sec].filter(f => missing[f]).length;
    const [showErrors, setShowErrors] = useState(false);
    const err = (field) => showErrors && missing[field];
    // Adding: the first section open. Editing: all closed, each with a summary.
    // Steps: one part of the form at a time, with a step bar to jump around.
    useFullPageForm(true);
    const STEP_IDS = ['basics', 'coordination', ...(isInfectionControl ? [] : ['leadership']), 'facilitators', ...(initialData ? [] : ['review'])];
    const [stepId, setStepId] = useState('basics');
    const stepIndex = STEP_IDS.indexOf(stepId);
    const goStep = (id) => { setStepId(id); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    const goNext = () => goStep(STEP_IDS[Math.min(STEP_IDS.length - 1, stepIndex + 1)]);
    const goPrev = () => goStep(STEP_IDS[Math.max(0, stepIndex - 1)]);

    // Two people in the same course twice is almost always a slip.
    const duplicateFacilitators = useMemo(() => {
        const seen = {}; const dup = new Set();
        groups.forEach(g => (facilitatorGroups[g] || []).forEach(a => {
            if (!a.name) return;
            if (seen[a.name]) dup.add(a.name);
            seen[a.name] = true;
        }));
        return dup;
    }, [groups, facilitatorGroups]);

    // The last day, shown as soon as start date and duration are known.
    const endDateText = useMemo(() => {
        if (!startDate || !(courseDuration > 0)) return '';
        const start = new Date(startDate);
        if (Number.isNaN(start.getTime())) return '';
        const end = new Date(start.getTime() + (courseDuration - 1) * 86400000);
        return formatDateRange(start, end);
    }, [startDate, courseDuration]);

    // ---- Draft: a new course being typed survives the app closing. ----
    const draftKey = `courseFormDraft:${courseType || 'none'}`;
    const draftSnapshot = {
        courseLevel, states, localities, hall, hallEnglish, startDate, courseDuration, coordinator, participantsCount,
        courseBudget, supporter, stateCoordinator, localityCoordinator, courseProject, implementedBy, director, clinical,
        directorImciSubType, clinicalImciSubType, groups, facilitatorGroups
    };
    const [savedDraft, setSavedDraft] = useState(() => {
        if (initialData) return null;
        try { const raw = localStorage.getItem(draftKey); return raw ? JSON.parse(raw) : null; } catch { return null; }
    });
    const draftJson = JSON.stringify(draftSnapshot);
    useEffect(() => {
        if (initialData || savedDraft) return undefined; // don't overwrite a draft not yet restored/discarded
        const id = setTimeout(() => {
            try {
                const d = JSON.parse(draftJson);
                const touched = d.hall || d.startDate || d.coordinator || d.director || d.supporter || d.localities.length;
                if (touched) localStorage.setItem(draftKey, JSON.stringify({ ...d, savedAt: Date.now() }));
            } catch { /* storage unavailable */ }
        }, 800);
        return () => clearTimeout(id);
    }, [draftJson, draftKey, initialData, savedDraft]);
    const clearDraft = () => { try { localStorage.removeItem(draftKey); } catch { /* ignore */ } };
    const restoreDraft = () => {
        const d = savedDraft || {};
        setCourseLevel(d.courseLevel ?? courseLevel); setStates(d.states || []); setLocalities(d.localities || []);
        setHall(d.hall || ''); setHallEnglish(d.hallEnglish || ''); setStartDate(d.startDate || '');
        setCourseDuration(d.courseDuration || 7); setCoordinator(d.coordinator || ''); setParticipantsCount(d.participantsCount || 0);
        setCourseBudget(d.courseBudget || ''); setSupporter(d.supporter || ''); setStateCoordinator(d.stateCoordinator || '');
        setLocalityCoordinator(d.localityCoordinator || ''); setCourseProject(d.courseProject || ''); setImplementedBy(d.implementedBy || '');
        setDirector(d.director || ''); setClinical(d.clinical || '');
        if (d.directorImciSubType) setDirectorImciSubType(d.directorImciSubType);
        if (d.clinicalImciSubType) setClinicalImciSubType(d.clinicalImciSubType);
        if (Array.isArray(d.groups) && d.groups.length) setGroups(d.groups);
        if (d.facilitatorGroups) setFacilitatorGroups(d.facilitatorGroups);
        setSavedDraft(null);
    };
    const discardDraft = () => { clearDraft(); setSavedDraft(null); };


    const submit = async (confirmed = false) => {
        const allFacilitatorAssignments = groups.reduce((acc, group) => {
            const groupAssignments = facilitatorGroups[group].map(assignment => ({
                ...assignment,
                group: group
            // Keep every named facilitator: those without a sub-course used to
            // be dropped silently on save.
            })).filter(assignment => assignment.name);
            
            if (isIccm || isCpcm) {
                groupAssignments.forEach(a => { a.imci_sub_type = facilitatorSubCourse(a); });
            }
            
            return [...acc, ...groupAssignments];
        }, []);

        // --- VALIDATION: mark the fields, open their sections, jump to the first. ---
        const labels = {
            states: L('الولايات', 'States'), localities: L('المحليات', 'Localities'), hall: L('قاعة الدورة', 'Course hall'),
            startDate: L('تاريخ بداية الدورة', 'Start date'), courseDuration: L('مدة الدورة بالأيام', 'Duration (days)'),
            participantsCount: L('عدد المشاركين', 'Number of participants'), coordinator: L('المنسق الاتحادي للدورة', 'Federal coordinator'),
            supporter: L('بتمويل من', 'Funded by'), implementedBy: L('تنفيذ', 'Implemented by'), director: L('مدير الدورة', 'Course director'),
            facilitators: L('تعيين ميسر واحد على الأقل', 'At least one facilitator'),
        };
        const missingFields = Object.keys(missing).filter(k => missing[k]);
        // Save incomplete courses (Admin > Courses) may save with required fields still empty.
        if (missingFields.length > 0 && !canSaveIncompleteCourse) {
            setShowErrors(true);
            const firstMissing = Object.keys(SECTION_FIELDS).find(sec => STEP_IDS.includes(sec) && missingIn(sec) > 0);
            if (firstMissing) setStepId(firstMissing);
            setError(L('الرجاء إكمال الحقول الإلزامية التالية: ', 'Please complete: ') + missingFields.map(k => labels[k]).join(isAr ? '، ' : ', '));
            setTimeout(() => {
                const el = document.querySelector('[data-missing="true"]');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 80);
            return;
        }

        if (!courseType) {
            const typeError = L('تعذر تحديد نوع الدورة. الرجاء العودة لصفحة الدورات واختيار حزمة قبل إضافة دورة جديدة.', 'The course package is not known. Go back to Courses and choose a package first.');
            alertDialog(typeError, { title: L('تعذر حفظ الدورة', 'Course not saved') });
            setError(typeError);
            return;
        }

        // A new course gets one look at the summary before it is created.
        if (!initialData && !confirmed) { setError(''); goStep('review'); return; }

        const selectedDirectorObj = directorOptions.find(d => d.name === director);
        const directorId = selectedDirectorObj ? selectedDirectorObj.id : null;

        const selectedClinicalObj = clinicalInstructorOptions.find(c => c.name === clinical);
        const clinicalId = selectedClinicalObj ? selectedClinicalObj.id : null;

        const enrichedFacilitatorAssignments = allFacilitatorAssignments.map(assignment => {
            const facObj = facilitatorOptions.find(f => f.name === assignment.name);
            return {
                ...assignment,
                facilitatorId: facObj ? facObj.id : null
            };
        });

        const statesChanged = JSON.stringify(states.slice().sort()) !== JSON.stringify(initialData?.states?.slice().sort() || []);
        const localitiesChanged = JSON.stringify(localities.slice().sort()) !== JSON.stringify(initialData?.localities?.slice().sort() || []);

        const payload = {
            ...initialData, 
            ...(initialData?.id && { id: initialData.id }),
            state: states.join(', '), 
            locality: localities.join(', '),
            states: states,
            localities: localities,
            hall, hall_english: hallEnglish, coordinator, start_date: startDate,
            course_duration: courseDuration,
            participants_count: participantsCount, 
            
            director: director,
            directorId: directorId, 
            
            funded_by: supporter,
            implemented_by: implementedBy,
            course_budget: courseBudget,
            state_coordinator: stateCoordinator,
            locality_coordinator: localityCoordinator,
            course_project: courseProject,
            course_level: courseLevel,
            
            facilitators: enrichedFacilitatorAssignments.map(f => f.name),
            facilitatorIds: enrichedFacilitatorAssignments.map(f => f.facilitatorId).filter(Boolean),
            facilitatorAssignments: enrichedFacilitatorAssignments,
            
            course_type: courseType, 
            approvalStatus: initialData?.approvalStatus || 'pending', 
        };

        if (!statesChanged && !localitiesChanged) {
            if (initialData?.coverageSnapshot) payload.coverageSnapshot = initialData.coverageSnapshot;
            if (initialData?.baselineLockedAt) payload.baselineLockedAt = initialData.baselineLockedAt;
        } else {
            payload.coverageSnapshot = null;
            payload.baselineLockedAt = null;
        }

        if (isImnci || isIccm || isCpcm) {
            payload.clinical_instructor = clinical;
            payload.clinical_instructorId = clinicalId;
            payload.director_imci_sub_type = directorSubCourse;
            payload.clinical_instructor_imci_sub_type = clinicalSubCourse;
        }

        setIsSaving(true);
        try {
            await onSave(payload);
            clearDraft();
        } catch(e) {
            const message = e.message || L("حدث خطأ أثناء حفظ الدورة.", "The course could not be saved.");
            setError(message);
            alertDialog(message, { title: L('تعذر حفظ الدورة', 'Course not saved') });
            setIsSaving(false);
        }
    };

    const stateNames = states.map(st => (isAr ? STATE_LOCALITIES[st]?.ar : st) || st).join(isAr ? '، ' : ', ');
    const facilitatorCount = groups.reduce((n, g) => n + (facilitatorGroups[g] || []).filter(a => a.name).length, 0);
    const summaries = {
        basics: [stateNames, endDateText, participantsCount > 0 ? L(`${participantsCount} مشارك`, `${participantsCount} participants`) : ''].filter(Boolean).join(' · '),
        coordination: [coordinator, supporter].filter(Boolean).join(' · '),
        leadership: director || '',
        facilitators: L(`${groups.length} مجموعات · ${facilitatorCount} ميسرين`, `${groups.length} groups · ${facilitatorCount} facilitators`),
    };
    const sectionProps = (sec) => {
        const n = missingIn(sec);
        return {
            hidden: stepId !== sec,
            bare: true,
            missing: showErrors ? n : 0,
            missingLabel: L(`${n} ناقص`, `${n} missing`),
            complete: n === 0,
            summary: summaries[sec],
        };
    };
    const req = L('هذا الحقل مطلوب', 'This field is required');
    const searchPh = L('اكتب للبحث...', 'Type to search…');
    // A plain function, not a component, so typing never remounts the inputs.
    const fieldWrap = (name) => ({ 'data-missing': err(name) ? 'true' : undefined, className: err(name) ? 'rounded-lg ring-2 ring-red-300 ring-offset-2' : '' });

    return (
        <Card>
            <div className="p-3 md:p-6" dir={isAr ? 'rtl' : 'ltr'} style={{ textAlign: isAr ? 'right' : 'left' }}>
                <StepForm
                    title={initialData ? L('تعديل دورة', 'Edit course') : L('إضافة دورة', 'Add course')}
                    subtitle={`${L('الحزمة', 'Package')}: ${courseType || L('غير محدد', 'not set')}`}
                    backLabel={L('رجوع', 'Back')}
                    onBack={() => onCancel()}
                    current={stepId}
                    onStepChange={goStep}
                    steps={STEP_IDS.map(id => ({
                        id,
                        label: {
                            basics: L('الأساسيات', 'Basics'), coordination: L('التنسيق', 'Coordination'), leadership: L('القيادة', 'Leadership'),
                            facilitators: L('الميسرون', 'Facilitators'), review: L('مراجعة', 'Review'),
                        }[id],
                        missing: id === 'review' ? 0 : (showErrors ? missingIn(id) : 0),
                        complete: id === 'review' ? false : missingIn(id) === 0,
                    }))}
                    footer={
                        <FormActions edge>
                            {stepIndex === 0
                                ? <Button variant="secondary" onClick={() => { clearDraft(); onCancel(); }} disabled={isSaving}>{L('إلغاء', 'Cancel')}</Button>
                                : <Button variant="secondary" onClick={goPrev} disabled={isSaving}>{isAr ? '→' : '←'} {L('السابق', 'Back')}</Button>}
                            {initialData && (
                                <Button variant={stepIndex === STEP_IDS.length - 1 ? 'primary' : 'secondary'} onClick={() => submit(true)} disabled={isSaving}>
                                    {isSaving ? <Spinner size="sm" /> : L('حفظ الدورة', 'Save course')}
                                </Button>
                            )}
                            {stepId === 'review' ? (
                                <Button variant="success" onClick={() => submit(true)} disabled={isSaving}>
                                    {isSaving ? <Spinner size="sm" /> : `✓ ${L('حفظ الدورة', 'Save course')}`}
                                </Button>
                            ) : stepIndex < STEP_IDS.length - 1 && (
                                <Button onClick={goNext} disabled={isSaving}>{L('التالي', 'Next')} {isAr ? '←' : '→'}</Button>
                            )}
                        </FormActions>
                    }
                >

                {savedDraft && (
                    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                        <span className="flex-1 min-w-[12rem]">💾 {L('توجد مسودة غير مكتملة لدورة جديدة', 'There is an unfinished new-course draft')}{savedDraft.savedAt ? ` (${new Date(savedDraft.savedAt).toLocaleString()})` : ''}</span>
                        <Button size="sm" onClick={restoreDraft}>{L('استعادة', 'Restore')}</Button>
                        <Button size="sm" variant="secondary" onClick={discardDraft}>{L('تجاهل', 'Discard')}</Button>
                    </div>
                )}

                {error && <div className="p-3 mb-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">{error}</div>}

                <FormSection tone="sky" title={L('معلومات الدورة الأساسية', 'Course basics')} {...sectionProps('basics')}>
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <FormGroup label={<ReqLabel text={L('مستوى الدورة', 'Course level')} />}>
                            <Select disabled={isSaving} value={courseLevel} onChange={(e) => setCourseLevel(e.target.value)}>
                                <option value={COURSE_LEVELS.FEDERAL}>{L('اتحادية (مشاركون من كل الولايات)', 'Federal (participants from all states)')}</option>
                                <option value={COURSE_LEVELS.STATE}>{L('ولائية', 'State')}</option>
                                <option value={COURSE_LEVELS.LOCALITY}>{L('محلية', 'Locality')}</option>
                            </Select>
                            {courseLevel === COURSE_LEVELS.FEDERAL && (
                                <p className="mt-1 text-xs text-sky-700">
                                    {L('عند التسجيل، يمكن اختيار المشاركين من جميع الولايات. الولاية/المحلية أدناه هي مكان انعقاد الدورة فقط.', 'Participants can come from every state. The state and locality below are only where the course is held.')}
                                </p>
                            )}
                        </FormGroup>
                        <div {...fieldWrap('states')}>
                            <FormGroup label={<ReqLabel text={L('الولايات (يمكن اختيار أكثر من ولاية)', 'States (you can pick more than one)')} />}>
                                <MultiSelectDropdown
                                    disabled={isSaving}
                                    selectedValues={states}
                                    onChange={setStates}
                                    placeholder={L('— اختر الولايات —', '— Choose states —')}
                                    options={availableStates.map(st => ({ value: st, label: isAr ? STATE_LOCALITIES[st].ar : st }))}
                                />
                                <FieldError show={err('states')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <div {...fieldWrap('localities')}>
                            <FormGroup label={<ReqLabel text={L('المحليات (يمكن اختيار أكثر من محلية)', 'Localities (you can pick more than one)')} />}>
                                <MultiSelectDropdown
                                    disabled={isSaving || states.length === 0}
                                    selectedValues={localities}
                                    onChange={setLocalities}
                                    placeholder={L('— اختر المحليات —', '— Choose localities —')}
                                    options={availableLocalities.map(l => ({ value: l.en, label: isAr ? l.ar : l.en }))}
                                />
                                <FieldError show={err('localities')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <div {...fieldWrap('hall')}>
                            <FormGroup label={<ReqLabel text={L('قاعة الدورة', 'Course hall')} />}>
                                <Input disabled={isSaving} value={hall} onChange={(e) => setHall(e.target.value)} />
                                <FieldError show={err('hall')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <FormGroup label={L('قاعة الدورة (باللغة الإنجليزية - للشهادات)', 'Course hall in English (for certificates)')}>
                            <Input disabled={isSaving} value={hallEnglish} onChange={(e) => setHallEnglish(e.target.value)} dir="ltr" placeholder="Course Hall Name in English" />
                        </FormGroup>
                        <div {...fieldWrap('startDate')}>
                            <FormGroup label={<ReqLabel text={L('تاريخ بداية الدورة', 'Start date')} />}>
                                <Input disabled={isSaving} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                                <FieldError show={err('startDate')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <div {...fieldWrap('courseDuration')}>
                            <FormGroup label={<ReqLabel text={L('مدة الدورة بالأيام', 'Duration in days')} />}>
                                <Input disabled={isSaving} type="number" inputMode="decimal" value={courseDuration} onChange={(e) => setCourseDuration(Number(e.target.value))} />
                                <FieldError show={err('courseDuration')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        {endDateText && (
                            <div className="md:col-span-2 lg:col-span-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">
                                📅 {L('الدورة تنعقد', 'Course runs')} {endDateText}
                            </div>
                        )}
                        <div {...fieldWrap('participantsCount')}>
                            <FormGroup label={<ReqLabel text={L('عدد المشاركين', 'Number of participants')} />}>
                                <Input disabled={isSaving} type="number" inputMode="decimal" value={participantsCount} onChange={(e) => setParticipantsCount(Number(e.target.value))} />
                                <FieldError show={err('participantsCount')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <FormGroup label={L('ميزانية الدورة بالدولار الأمريكي', 'Course budget (USD)')}><Input disabled={isSaving} type="number" inputMode="decimal" value={courseBudget} onChange={(e) => setCourseBudget(Number(e.target.value))} /></FormGroup>
                    </div>
                </FormSection>

                <FormSection tone="green" title={L('التنسيق والتمويل', 'Coordination and funding')} {...sectionProps('coordination')}>
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div {...fieldWrap('coordinator')}>
                            <FormGroup label={<ReqLabel text={L('المنسق الاتحادي للدورة', 'Federal coordinator')} />}>
                                <SearchableSelect disabled={isSaving} value={coordinator} onChange={setCoordinator} options={federalCoordinatorOptions} placeholder={searchPh} label={L('المنسق الاتحادي للدورة', 'Federal coordinator')} />
                                <FieldError show={err('coordinator')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <FormGroup label={L('المنسق الولائي للدورة', 'State coordinator')}>
                            <SearchableSelect disabled={isSaving} value={stateCoordinator} onChange={setStateCoordinator} options={stateCoordinatorOptions} placeholder={searchPh} label={L('المنسق الولائي للدورة', 'State coordinator')} />
                        </FormGroup>
                        <FormGroup label={L('منسق الدورة بالمحلية', 'Locality coordinator')}>
                            <SearchableSelect disabled={isSaving} value={localityCoordinator} onChange={setLocalityCoordinator} options={localityCoordinatorOptions} placeholder={searchPh} label={L('منسق الدورة بالمحلية', 'Locality coordinator')} />
                        </FormGroup>
                        <div {...fieldWrap('supporter')}>
                            <FormGroup label={<ReqLabel text={L('بتمويل من', 'Funded by')} />}>
                                <SearchableSelect disabled={isSaving} value={supporter} onChange={setSupporter} options={funderOptions} placeholder={searchPh} label={L('بتمويل من', 'Funded by')} />
                                <FieldError show={err('supporter')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <div {...fieldWrap('implementedBy')}>
                            <FormGroup label={<ReqLabel text={L('تنفيذ', 'Implemented by')} />}>
                                <SearchableSelect disabled={isSaving} value={implementedBy} onChange={setImplementedBy} options={funderOptions} placeholder={searchPh} label={L('تنفيذ', 'Implemented by')} />
                                <FieldError show={err('implementedBy')}>{req}</FieldError>
                            </FormGroup>
                        </div>
                        <FormGroup label={L('مشروع الدورة', 'Project')}>
                            <SearchableSelect disabled={isSaving} value={courseProject} onChange={setCourseProject} options={projectOptions} placeholder={searchPh} label={L('مشروع الدورة', 'Project')} />
                        </FormGroup>
                    </div>
                </FormSection>

                {!isInfectionControl && (
                    <FormSection tone="amber" title={L('مهام القيادة', 'Course leadership')} {...sectionProps('leadership')}>
                        <div className="flex flex-col space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                                <div {...fieldWrap('director')}>
                                    <FormGroup label={<ReqLabel text={L('مدير الدورة', 'Course director')} required={!isInfectionControl} />}>
                                        <SearchableSelect disabled={isSaving} value={director} onChange={setDirector} options={directorOptions} placeholder={searchPh} label={L('مدير الدورة', 'Course director')} />
                                        <FieldError show={err('director')}>{req}</FieldError>
                                    </FormGroup>
                                </div>
                                {(isImnci || isIccm || isCpcm) && !isSingleSubCourse && (
                                    <FormGroup label={L('اسم الورشة الفرعية', 'Sub-course')}>
                                        <Select disabled={isSaving} value={directorSubCourse} onChange={(e) => setDirectorImciSubType(e.target.value)} className="w-full">
                                            {withSavedSubCourse(subCourseTypes, directorSubCourse).map(type => <option key={type} value={type}>{subCourseLabel(type, courseType)}</option>)}
                                        </Select>
                                    </FormGroup>
                                )}
                            </div>

                            {(isImnci || isIccm || isCpcm) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-end pt-4 border-t border-gray-100">
                                    <FormGroup label={L('المدرب السريري - اختياري', 'Clinical instructor (optional)')}>
                                        <SearchableSelect disabled={isSaving} value={clinical} onChange={setClinical} options={clinicalInstructorOptions} placeholder={searchPh} label={L('المدرب السريري - اختياري', 'Clinical instructor (optional)')} />
                                    </FormGroup>
                                    {!isSingleSubCourse && (
                                        <FormGroup label={L('اسم الورشة الفرعية', 'Sub-course')}>
                                            <Select disabled={isSaving} value={clinicalSubCourse} onChange={(e) => setClinicalImciSubType(e.target.value)} className="w-full">
                                                {withSavedSubCourse(subCourseTypes, clinicalSubCourse).map(type => <option key={type} value={type}>{subCourseLabel(type, courseType)}</option>)}
                                            </Select>
                                        </FormGroup>
                                    )}
                                </div>
                            )}
                        </div>
                    </FormSection>
                )}

                <FormSection tone="purple" title={L('مهام الميسرين / المدربين', 'Facilitators')} {...sectionProps('facilitators')}>
                    {canManageSubCourses && (
                        <div className="mb-3 flex justify-end">
                            <Button type="button" variant="secondary" disabled={isSaving} onClick={() => setShowSubCourses(true)}>
                                <Plus className="h-4 w-4 me-1" />{L('إضافة أو إزالة ورشة فرعية', 'Add or remove sub-courses')}
                            </Button>
                            <SubCourseManager isOpen={showSubCourses} onClose={() => setShowSubCourses(false)} courseType={courseType} />
                        </div>
                    )}
                    <div data-missing={err('facilitators') ? 'true' : undefined}>
                        <FieldError show={err('facilitators')}>{L('عيّن ميسراً واحداً على الأقل', 'Assign at least one facilitator')}</FieldError>
                    </div>
                    <div className="space-y-4">
                        {groups.map(groupName => (
                            <div key={groupName} className="p-4 border border-indigo-100 rounded-xl bg-white">
                                <h4 className="text-sm font-bold mb-3 text-indigo-700 bg-indigo-50 inline-block px-3 py-1 rounded-lg border border-indigo-200">{groupName}</h4>
                                {facilitatorGroups[groupName]?.map((assignment, index) => (
                                    <div key={index} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-3 items-end pb-3 border-b border-gray-50 last:border-0">
                                        <FormGroup label={<ReqLabel text={L('اسم الميسر', 'Facilitator')} required={!isInfectionControl && !isSmallAndSick} />} className={isSingleSubCourse ? "lg:col-span-2" : ""}>
                                            <SearchableSelect
                                                disabled={isSaving}
                                                value={assignment.name}
                                                onChange={(value) => updateFacilitatorAssignment(groupName, index, 'name', value)}
                                                options={facilitatorOptions}
                                                placeholder={searchPh}
                                                label={L('اسم الميسر', 'Facilitator')}
                                            />
                                            {assignment.name && duplicateFacilitators.has(assignment.name) && (
                                                <p className="text-xs font-semibold text-amber-700">⚠ {L('هذا الميسر مضاف أكثر من مرة في هذه الدورة', 'This facilitator is listed more than once in this course')}</p>
                                            )}
                                        </FormGroup>
                                        {!isSingleSubCourse && (
                                            <FormGroup label={L('اسم الورشة الفرعية', 'Sub-course')}>
                                                <Select
                                                    disabled={isSaving}
                                                    value={facilitatorSubCourse(assignment)}
                                                    onChange={(e) => updateFacilitatorAssignment(groupName, index, 'imci_sub_type', e.target.value)}
                                                    className="w-full"
                                                >
                                                    <option value="">{L('— اختر الورشة الفرعية —', '— Choose sub-course —')}</option>
                                                    {withSavedSubCourse(subCourseTypes, facilitatorSubCourse(assignment)).map(type => (
                                                        <option key={type} value={type}>{subCourseLabel(type, courseType)}</option>
                                                    ))}
                                                </Select>
                                            </FormGroup>
                                        )}
                                        <div className="flex items-end pb-1">
                                            <Button type="button" variant="danger" disabled={isSaving || facilitatorGroups[groupName]?.length <= 1} onClick={() => removeFacilitatorFromGroup(groupName, index)}>{L('إزالة', 'Remove')}</Button>
                                        </div>
                                    </div>
                                ))}
                                <div className="flex justify-end mt-2">
                                    <Button type="button" variant="secondary" disabled={isSaving} onClick={() => addFacilitatorToGroup(groupName)} className="bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border-indigo-200">{L('إضافة ميسر آخر لهذه المجموعة', 'Add another facilitator to this group')}</Button>
                                </div>
                            </div>
                        ))}
                    </div>
                    {groups.length < COURSE_GROUPS.length && (
                        <div className="flex justify-start mt-3">
                            <Button type="button" variant="secondary" disabled={isSaving} onClick={addGroup} className="font-bold border-dashed border-2">{L('إضافة مجموعة أخرى', 'Add another group')}</Button>
                        </div>
                    )}
                </FormSection>

                {stepId === 'review' && (
                    <section className="mb-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                        <h3 className="mb-3 text-base font-bold text-slate-900">{L('راجع الدورة قبل الحفظ', 'Check the course before saving')}</h3>
                        {canSaveIncompleteCourse && Object.values(missing).some(Boolean) && (
                            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                                {L('بعض الحقول الإلزامية فارغة. يمكنك الحفظ لأن لديك صلاحية حفظ الدورات غير المكتملة.', 'Some required fields are empty. You can still save because you may save incomplete courses.')}
                            </p>
                        )}
                    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-2">
                        {[
                            ['basics', L('الأساسيات', 'Basics'), [
                                [L('المكان', 'Place'), stateNames],
                                [L('القاعة', 'Hall'), hall],
                                [L('التاريخ', 'Dates'), endDateText],
                                [L('المشاركون', 'Participants'), participantsCount],
                            ]],
                            ['coordination', L('التنسيق والتمويل', 'Coordination and funding'), [
                                [L('المنسق الاتحادي', 'Federal coordinator'), coordinator],
                                [L('التمويل', 'Funded by'), supporter],
                                [L('التنفيذ', 'Implemented by'), implementedBy],
                            ]],
                            !isInfectionControl && ['leadership', L('القيادة', 'Leadership'), [
                                [L('مدير الدورة', 'Director'), director],
                                [L('المدرب السريري', 'Clinical instructor'), clinical],
                            ]],
                            ['facilitators', L('الميسرون', 'Facilitators'), [
                                [L('المجموعات', 'Groups'), summaries.facilitators],
                            ]],
                        ].filter(Boolean).map(([sec, title, rows]) => (
                            <div key={sec} className="rounded-xl border border-slate-200 p-3 text-sm">
                                <div className="mb-1 flex items-center justify-between font-bold text-slate-900">
                                    <span>{title}</span>
                                    <button type="button" className="text-xs font-bold text-sky-700 hover:underline" onClick={() => goStep(sec)}>{L('تعديل', 'Edit')}</button>
                                </div>
                                {rows.filter(([, v]) => v !== '' && v != null).map(([k, v]) => (
                                    <div key={k} className="flex justify-between gap-3 py-0.5 text-slate-600"><span>{k}</span><b className="text-slate-900 text-end">{v}</b></div>
                                ))}
                            </div>
                        ))}
                    </div>
                    </section>
                )}
                </StepForm>
            </div>
        </Card>
    );
}

// Reads the EmONC module out of the URL query string. Tolerant of the longer
// labels the test links use ('Emergency Newborn Care') as well as the short form.
const getModuleFromUrl = () => {
    try {
        const raw = (new URLSearchParams(window.location.search).get('module') || '').toLowerCase();
        if (raw.includes('neonat') || raw.includes('newborn')) return 'neonatal';
        if (raw.includes('matern') || raw.includes('obstetric')) return 'maternal';
    } catch (e) { /* no window / malformed query - fall through */ }
    return 'maternal';
};

// Did the link actually NAME a module, or are we only falling back to maternal?
//
// The two are not the same thing, and treating them alike is what let a link
// sent to the maternal observers open the newborn checklists. A link that names
// its module is locked to it: the person holding it was given one job, and the
// entry they make is filed under that module.
const urlNamesModule = () => {
    try {
        const raw = (new URLSearchParams(window.location.search).get('module') || '').toLowerCase();
        return /neonat|newborn|matern|obstetric/.test(raw);
    } catch (e) { return false; }
};

export function PublicCourseMonitoringView({ course, allParticipants }) {
    const { t } = useTranslation();
    const [selectedParticipantId, setSelectedParticipantId] = useState(
        allParticipants && allParticipants.length > 0 ? allParticipants[0].id : null
    );
    // The shared monitoring link carries ?module=maternal or ?module=neonatal so the
    // observer opens straight onto the right checklists. Anything unrecognised
    // (or a link with no module at all) falls back to maternal, as before.
    const [emoncModule, setEmoncModule] = useState(() => getModuleFromUrl());
    // Locked when the link named one, so the switch is not offered at all.
    const moduleLocked = useMemo(() => urlNamesModule(), []);
    
    const currentParticipant = allParticipants?.find(p => p.id === selectedParticipantId);

    if (!course) return <EmptyState message={t('course_page.monitoring.course_unavailable', 'Course data unavailable.')} />;

    return (
        <div className="space-y-6 max-w-5xl mx-auto p-4">
            {/* A mentorship course goes straight to the form. The practice tab
                carries its own participant picker in the session setup, so this
                header would only repeat the course type and push the form down
                the page. Every other course type keeps it. */}
            {!hasMentorshipForm(course, currentParticipant) && (
                <Card>
                    <div className="p-6 border-b border-gray-100 flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                        <div>
                             <div className="flex items-center gap-3 mb-2">
                                <div className="p-2 bg-sky-100 rounded-lg">
                                    <Eye className="w-6 h-6 text-sky-600" />
                                </div>
                                <h1 className="text-2xl font-bold text-gray-900">{t('course_page.share.course_monitoring', 'Course Monitoring')}</h1>
                             </div>
                             <div className="text-gray-600">
                                <span className="font-semibold text-gray-900">{course.course_type}</span>
                                <span className="mx-2">•</span>
                                {/* The operational guide course gathers several localities; its link shows the state only. */}
                                <span>{isOperationalGuideCourse(course) ? courseStateText(course) : courseLocationText(course)}</span>
                             </div>
                        </div>
                    
                        {allParticipants && allParticipants.length > 0 && (
                            <div className="w-full sm:w-auto">
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('course_page.monitoring.select_participant', 'Select Participant')}</label>
                                <Select value={selectedParticipantId || ''} onChange={(e) => setSelectedParticipantId(e.target.value)} className="min-w-[200px]">
                                    {allParticipants.map(p => <option key={p.id} value={p.id}>{p.name} — {p.group}</option>)}
                                </Select>
                            </div>
                        )}
                    </div>
                </Card>
            )}

            <Suspense fallback={<PageSkeleton />}>
                {allParticipants && allParticipants.length > 0 ? (
                    currentParticipant ? (
                        course.course_type === 'EmONC' ? (
                             emoncModule === 'maternal' ? (
                                  <MaternalEmergencyMonitoring 
                                      course={course} 
                                      participant={currentParticipant} 
                                      participants={allParticipants}
                                      onChangeParticipant={setSelectedParticipantId}
                                      onCancel={() => {}} 
                                      switchModule={moduleLocked ? null : setEmoncModule}
                                      isPublicView={true}
                                  />
                             ) : (
                                  <NeonatalEmergencyMonitoring 
                                      course={course} 
                                      participant={currentParticipant} 
                                      participants={allParticipants}
                                      onChangeParticipant={setSelectedParticipantId}
                                      onCancel={() => {}} 
                                      switchModule={moduleLocked ? null : setEmoncModule}
                                      isPublicView={true}
                                  />
                             )
                        ) : hasMentorshipForm(course, currentParticipant) ? (
                            <MentorshipMonitoringView
                                course={course}
                                participant={currentParticipant}
                                participants={allParticipants}
                                onChangeParticipant={setSelectedParticipantId}
                                isPublicView={true}
                            />
                        ) : (
                            <ObservationView 
                                course={course} 
                                participant={currentParticipant} 
                                participants={allParticipants}
                                onChangeParticipant={setSelectedParticipantId}
                                isPublicView={true}
                            />
                        )
                    ) : (
                         <div className="p-4"><SkeletonTable /></div>
                    )
                ) : (
                    <EmptyState message={t('course_page.monitoring.no_participants', 'No participants found for this course.')} />
                )}
            </Suspense>
        </div>
    );
}

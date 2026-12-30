// src/components/Participants.jsx
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { subCourseKindOf, subCourseLabel, storedSubCourseName } from '../utils/subCourseKinds.js';
import { useTranslation } from 'react-i18next';
import * as XLSX from 'xlsx'; 

// --- Icons ---
import { Mail, MessageCircle, Share2, Lock, RefreshCw, Search, Printer, ArrowLeft, Save, X, Building2, Users, CheckCircle, AlertTriangle, UserPlus, Download, Settings } from 'lucide-react'; 

// --- Firebase Imports ---
import { db } from '../firebase';
import { doc, getDoc, updateDoc, onSnapshot } from 'firebase/firestore';

import {
    Card, PageHeader, Button, FormGroup, Input, Select, Textarea, Table, EmptyState, Modal, Spinner, Toast, FilterPanel, PageActions, FormActions, FormSection, FieldError, StepForm, useFullPageForm
} from "./CommonComponents";
import {
    STATE_LOCALITIES, JOB_TITLES_ETAT, JOB_TITLES_EMONC, JOB_TITLES_SSNC,
    subCourseOfGroup, certificateApprovalState, staleCertificateParticipants, isWithinCoursePeriod,
    participantNameOnly, hasArabicScript,
    certificateApprovedFor, certificateSubCourseOf
} from './constants.js';
import { ParticipantExercisesModal } from './imnci';
import {
    importParticipants,
    bulkMigrateFromMappings,
    getHealthFacilityById,
    sendCertificateEmails,
    saveParticipantAndSubmitFacilityUpdate,
    deleteParticipant,
    saveFacilitySnapshot,
    listPendingFacilitySubmissions,
    requestParticipantReadd,
    approveParticipantReadd,
    listParticipantReaddRequests,
    submitFacilityDataForApproval
} from '../data.js';
import { ReaddRequestModal, DeletedParticipantsPanel } from './ParticipantReadd';
import CopyParticipantsModal from './CopyParticipantsModal';
import { useDataCache } from '../DataContext';
import { useAuth } from '../hooks/useAuth'; 
import { useSubCourses } from '../hooks/useSubCourses';

// --- Import Certificate Generators ---
import { startCertificateDownload, certificatePdfBase64, CertificateDesigner } from './CertificateGenerator';
import { confirmDialog, alertDialog } from './dialogs';
import { publicBaseUrl } from '../utils/publicLink';
import { whatsappLink } from '../utils/whatsapp';
import { textIncludes } from '../utils/textSearch';
import { participantPlace, participantPlaceLabel } from '../utils/participantAffiliation';
import { withoutPractice, isPracticeParticipant } from '../utils/practiceParticipants';
import { sharePdf, certificateFileName } from '../utils/sharePdf';
import { Capacitor } from '@capacitor/core';
import { useRememberedState } from '../utils/rememberedState';
import { useLeaveGuard, leaveForm } from '../utils/leaveGuard';
import { usePageAddButton } from '../utils/pageChrome';


// ====================================================================
// ===== 1. CUSTOM UI COMPONENTS ======================================
// ====================================================================

const MultiSelectDropdown = ({ options, selected, onChange, label, placeholder, getLabel = (o) => o }) => {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (ref.current && !ref.current.contains(event.target)) setIsOpen(false);
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [ref]);

    const toggleOption = (option) => {
        if (selected.includes(option)) {
            onChange(selected.filter(item => item !== option));
        } else {
            onChange([...selected, option]);
        }
    };

    const displayValue = selected.length === 0 
        ? placeholder 
        : selected.length === 1 
            ? selected[0] 
            : t('participants_page.multiselect.n_selected', '{{count}} selected', { count: selected.length });

    return (
        <div className="relative flex flex-col gap-1" ref={ref}>
            <label className="font-semibold text-gray-700 text-xs ">{label}</label>
            <div 
                className="border border-gray-300 rounded px-3 py-1.5 bg-white text-sm cursor-pointer min-w-0 md:min-w-[160px] flex justify-between items-center hover:border-blue-400"
                onClick={() => setIsOpen(!isOpen)}
            >
                <span className="truncate me-2 text-gray-700">{displayValue}</span>
                <span className="text-gray-500 text-xs">▼</span>
            </div>
            {isOpen && (
                <div className="absolute top-full left-0 z-20 mt-1 w-full md:min-w-[220px] bg-white border border-gray-300 rounded-md shadow-lg max-h-60 overflow-y-auto">
                    {selected.length > 0 && (
                        <div 
                            className="p-2 border-b border-gray-200 cursor-pointer bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-red-600 text-center"
                            onClick={() => { onChange([]); setIsOpen(false); }}
                        >
                            {t('participants_page.multiselect.clear', 'Clear Selection')}
                        </div>
                    )}
                    {options.length > 0 ? options.map((opt, i) => (
                        <label key={i} className="flex items-center p-2.5 hover:bg-blue-50 cursor-pointer text-sm border-b border-gray-50 last:border-none">
                            <input 
                                type="checkbox" 
                                className="me-3 rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                                checked={selected.includes(opt)}
                                onChange={() => toggleOption(opt)}
                            />
                            <span className="text-gray-700 select-none truncate" title={getLabel(opt)}>{getLabel(opt)}</span>
                        </label>
                    )) : (
                        <div className="p-3 text-sm text-gray-500 text-center">{t('participants_page.multiselect.no_options', 'No options available')}</div>
                    )}
                </div>
            )}
        </div>
    );
};

// ====================================================================
// ===== 2. MODAL & HELPER COMPONENTS =================================
// ====================================================================

const CertificateLanguageModal = ({ isOpen, onClose, onConfirm, title }) => {
    const { t } = useTranslation();
    const [language, setLanguage] = useState('en');
    
    useEffect(() => {
        if (isOpen) setLanguage('en');
    }, [isOpen]);

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={title || t('participants_page.cert.select_language_title', 'Select Certificate Language')}>
            <div className="p-4 space-y-4">
                <FormGroup label={t('participants_page.cert.select_language', 'Select Language')}>
                    <Select value={language} onChange={(e) => setLanguage(e.target.value)}>
                        <option value="en">{t('participants_page.common.english', 'English')}</option>
                        <option value="ar">{t('participants_page.common.arabic', 'Arabic (عربي)')}</option>
                    </Select>
                </FormGroup>
                <div className="flex justify-end gap-2 mt-4 pt-4 border-t">
                    <Button variant="secondary" onClick={onClose}>{t('participants_page.common.cancel', 'Cancel')}</Button>
                    <Button variant="primary" onClick={() => onConfirm(language)}>{t('participants_page.common.continue', 'Continue')}</Button>
                </div>
            </div>
        </Modal>
    );
};

const certificateLink = (participantId, lang) => {
    return `${publicBaseUrl()}/public/certificate/download/${participantId}?lang=${lang}`;
};

const EmailCertificateModal = ({ isOpen, onClose, participants = [], isBulk = false, setToast, course, managerName, facilitators, coordinators }) => {
    const { t } = useTranslation();
    const [language, setLanguage] = useState('en');
    const [isSending, setIsSending] = useState(false);
    const [progress, setProgress] = useState({ current: 0, total: 0, errors: 0 });

    const [whatsappOpened, setWhatsappOpened] = useState({});

    useEffect(() => {
        if (isOpen) {
            setLanguage('en');
            setIsSending(false);
            setProgress({ current: 0, total: participants.length, errors: 0 });
            setWhatsappOpened({});
        }
    }, [isOpen, participants]);

    // WhatsApp cannot be sent from the server without Meta's business API, so
    // each button opens WhatsApp with the number and message filled in and the
    // user presses send. Only the link can go this way, not the PDF.
    const whatsappMessage = (p) => {
        const params = { name: p.name || '', course: course?.course_type || '', link: certificateLink(p.id, language) };
        return language === 'ar'
            ? `مرحباً ${params.name}،\nتهانينا على إكمال دورة ${params.course}. يمكنك تنزيل شهادتك من الرابط التالي:\n${params.link}`
            : `Dear ${params.name},\nCongratulations on completing the ${params.course} course. You can download your certificate here:\n${params.link}`;
    };

    const openWhatsapp = (p) => {
        const url = whatsappLink(p.phone, whatsappMessage(p));
        if (!url) return;
        window.open(url, Capacitor.isNativePlatform() ? '_system' : '_blank');
        setWhatsappOpened((prev) => ({ ...prev, [p.id]: true }));
    };

    const [sharingId, setSharingId] = useState(null);

    // Shares the certificate PDF itself; the user picks WhatsApp and the chat
    // in the phone's share sheet.
    const shareCertificatePdf = async (p) => {
        if (!course) return;
        if (certificateApprovalState(p, course).state === 'stale') {
            setToast({ show: true, message: t('participants_page.email.held', 'Details changed after approval; the certificate must be approved again.'), type: 'error' });
            return;
        }
        if (certificateApprovalState(p, course, language).state === 'pending') {
            setToast({ show: true, message: t('participants_page.cert.not_in_scope', "This certificate is not approved in this language or for this participant's sub-course yet."), type: 'error' });
            return;
        }
        setSharingId(p.id);
        try {
            const pdf = await certificatePdfBase64(course, p, managerName, language, facilitators, coordinators);
            if (!pdf) throw new Error(t('participants_page.whatsapp.pdf_failed', 'Could not create the certificate PDF.'));
            const result = await sharePdf(pdf, certificateFileName(p.name), { title: p.name, text: whatsappMessage(p) });
            if (result === 'shared') setWhatsappOpened((prev) => ({ ...prev, [p.id]: true }));
            if (result === 'downloaded') {
                setToast({ show: true, message: t('participants_page.whatsapp.downloaded', 'This device cannot share files, so the PDF was downloaded. Attach it in WhatsApp.'), type: 'info' });
            }
        } catch (error) {
            setToast({ show: true, message: error?.message || t('participants_page.whatsapp.pdf_failed', 'Could not create the certificate PDF.'), type: 'error' });
        } finally {
            setSharingId(null);
        }
    };

    const whatsappSection = !isSending && (
        <div className="border-t pt-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 mb-1">
                <MessageCircle className="w-4 h-4 text-green-600" />
                {t('participants_page.whatsapp.title', 'Send on WhatsApp')}
            </div>
            <p className="text-xs text-gray-500 mb-2">
                {t('participants_page.whatsapp.hint_both', 'Share PDF sends the certificate file: choose WhatsApp, then the chat. The WhatsApp button opens the participant\'s chat with the certificate link ready.')}
            </p>
            <ul className="max-h-48 overflow-y-auto divide-y border rounded">
                {participants.map((p) => {
                    const hasNumber = !!whatsappLink(p.phone, '');
                    return (
                        <li key={p.id} className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm">
                            <span className="truncate">
                                {p.name}
                                <span className="block text-xs text-gray-400" dir="ltr">{p.phone || t('participants_page.whatsapp.no_phone', 'No phone number')}</span>
                            </span>
                            <div className="flex gap-1 shrink-0">
                            <Button
                                variant="secondary"
                                onClick={() => shareCertificatePdf(p)}
                                disabled={!course || sharingId !== null}
                                className="shrink-0 !py-1 !px-2 text-xs"
                            >
                                {sharingId === p.id ? <span className="inline-block w-3.5 h-3.5 me-1 align-middle animate-spin rounded-full border-2 border-gray-400 border-t-transparent" /> : <Share2 className="w-3.5 h-3.5 me-1 inline" />}
                                {t('participants_page.whatsapp.share_pdf', 'Share PDF')}
                            </Button>
                            <Button
                                variant={whatsappOpened[p.id] ? 'secondary' : 'success'}
                                onClick={() => openWhatsapp(p)}
                                disabled={!hasNumber}
                                className="shrink-0 !py-1 !px-2 text-xs"
                            >
                                {whatsappOpened[p.id] ? <CheckCircle className="w-3.5 h-3.5 me-1 inline" /> : <MessageCircle className="w-3.5 h-3.5 me-1 inline" />}
                                {whatsappOpened[p.id] ? t('participants_page.whatsapp.opened', 'Opened') : t('participants_page.whatsapp.send', 'WhatsApp')}
                            </Button>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );

    const handleSend = async () => {
        setIsSending(true);
        const total = participants.length;
        setProgress({ current: 0, total, errors: 0, failures: [] });

        // Certificates changed since approval are not sent: what would be
        // attached is not what was signed.
        const held = participants.filter((p) => course && certificateApprovalState(p, course).state === 'stale');
        // Not approved in this language, or their sub-course is not approved yet.
        const notApproved = participants.filter((p) => course && !held.includes(p) && certificateApprovalState(p, course, language).state === 'pending');
        const sendable = participants.filter((p) => !held.includes(p) && !notApproved.includes(p));
        const makePdf = course
            ? (p) => certificatePdfBase64(course, p, managerName, language, facilitators, coordinators)
            : null;

        let results = held.map((p) => ({
            id: p.id, name: p.name, ok: false,
            error: t('participants_page.email.held', 'Details changed after approval; the certificate must be approved again.'),
        })).concat(notApproved.map((p) => ({
            id: p.id, name: p.name, ok: false,
            error: t('participants_page.cert.not_in_scope', "This certificate is not approved in this language or for this participant's sub-course yet."),
        })));
        try {
            results = results.concat(await sendCertificateEmails(sendable, language, {
                makePdf,
                onProgress: (current) => setProgress((prev) => ({ ...prev, current: held.length + notApproved.length + current })),
            }));
        } catch (error) {
            results = participants.map((p) => ({ id: p.id, name: p.name, ok: false, error: error?.message || 'Sending failed.' }));
        }
        const failures = results.filter((r) => !r.ok);
        const errorCount = failures.length;

        setIsSending(false);
        setProgress({ current: total, total, errors: errorCount, failures });

        if (errorCount === 0) {
            setToast({ show: true, message: t('participants_page.email.sent', 'Emails sent to {{count}} participants.', { count: total }), type: 'success' });
            onClose();
        } else if (errorCount < total) {
            setToast({ show: true, message: t('participants_page.email.partial', 'Queued emails. {{count}} failed (missing email or error).', { count: errorCount }), type: 'warning' });
        } else {
            setToast({ show: true, message: failures[0]?.error || t('participants_page.email.failed', 'Failed to send emails. Check if participants have email addresses.'), type: 'error' });
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={isBulk ? t('participants_page.email.title_bulk', 'Email All Certificates') : t('participants_page.email.title_single', 'Email Certificate')}>
            <div className="p-4 space-y-4">
                {!isSending && progress.current === 0 ? (
                    <>
                        <p className="text-sm text-gray-600">
                            {isBulk 
                                ? t('participants_page.email.intro_bulk_pdf', 'You are about to email {{count}} participants their certificate as a PDF attachment. Keep this window open while they are sent.', { count: participants.length }) 
                                : t('participants_page.email.intro_single_pdf', 'Email {{name}} their certificate as a PDF attachment.', { name: participants[0]?.name })
                            }
                        </p>
                        {isBulk && (
                            <div className="bg-yellow-50 border border-yellow-200 p-3 rounded text-xs text-yellow-800">
                                <strong>{t('participants_page.email.note', 'Note:')}</strong> {t('participants_page.email.note_text', 'Only participants with a saved email address will receive the link.')}
                            </div>
                        )}

                        <FormGroup label={t('participants_page.cert.select_language_title', 'Select Certificate Language')}>
                            <Select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={isSending}>
                                <option value="en">{t('participants_page.common.english', 'English')}</option>
                                <option value="ar">{t('participants_page.common.arabic', 'Arabic (عربي)')}</option>
                            </Select>
                        </FormGroup>
                    </>
                ) : (
                    <div className="text-center py-6">
                        {isSending ? <Spinner size="lg" /> : (progress.errors > 0 ? <div className="text-orange-600 text-xl font-bold">{t('participants_page.email.completed_issues', 'Completed with Issues')}</div> : <div className="text-green-600 text-xl font-bold">{t('participants_page.email.done', 'Done!')}</div>)}
                        <p className="mt-4 text-gray-700">
                            {t('participants_page.email.processing', 'Processing: {{current}} / {{total}}', { current: progress.current, total: progress.total })}
                        </p>
                        {progress.errors > 0 && (
                            <p className="text-red-600 text-sm mt-2">
                                {t('participants_page.email.skipped', '{{count}} skipped (missing email or error)', { count: progress.errors })}
                            </p>
                        )}
                        {progress.failures?.length > 0 && (
                            <ul className="mt-3 max-h-40 overflow-y-auto text-start text-xs text-red-700 space-y-1 bg-red-50 border border-red-100 rounded p-2">
                                {progress.failures.map((f) => (
                                    <li key={f.id}><strong>{f.name || f.id}:</strong> {f.error}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}

                {whatsappSection}

                <div className="flex justify-end gap-2 mt-4 pt-4 border-t">
                    <Button variant="secondary" onClick={onClose} disabled={isSending}>{t('participants_page.common.close', 'Close')}</Button>
                    {!isSending && progress.current === 0 && (
                        <Button onClick={handleSend} variant="primary" disabled={isSending}>
                            {isBulk ? t('participants_page.email.send_all', 'Send All Emails') : t('participants_page.email.send', 'Send Email')}
                        </Button>
                    )}
                </div>
            </div>
        </Modal>
    );
};

const ShareCoursePageModal = ({ isOpen, onClose, courseId, courseName }) => {
    const { t } = useTranslation();
    const [link, setLink] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (isOpen && courseId) {
            setLink(`${publicBaseUrl()}/public/course/certificates/${courseId}`);
            setCopied(false);
        }
    }, [isOpen, courseId]);

    const handleCopy = () => {
        navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('participants_page.share_course.title', 'Share Public Certificates Page')}>
            <div className="p-4 space-y-4">
                <p className="text-sm text-gray-600">
                    {t('participants_page.share_course.text_before', 'Share this link with participants or stakeholders. They will be able to view the list of all participants in the')} <strong>{courseName}</strong> {t('participants_page.share_course.text_after', 'course and download certificates individually.')}
                </p>
                
                <div className="mt-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('participants_page.share_course.link_label', 'Public Page Link')}</label>
                    <div className="flex gap-2">
                        <Input readOnly value={link} className="bg-gray-50 text-sm text-gray-600" />
                        <Button onClick={handleCopy} variant={copied ? "success" : "primary"}>
                            {copied ? t('participants_page.common.copied', 'Copied!') : t('participants_page.common.copy_link', 'Copy Link')}
                        </Button>
                    </div>
                </div>

                <div className="flex justify-end mt-4 pt-4 border-t">
                    <Button variant="secondary" onClick={onClose}>{t('participants_page.common.close', 'Close')}</Button>
                </div>
            </div>
        </Modal>
    );
};

const ShareCertificateModal = ({ isOpen, onClose, participantName, participantId }) => {
    const { t } = useTranslation();
    const [language, setLanguage] = useState('en');
    const [generatedLink, setGeneratedLink] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (isOpen && participantId) {
            setLanguage('en'); 
            setCopied(false);
            const link = certificateLink(participantId, 'en');
            setGeneratedLink(link);
        }
    }, [isOpen, participantId]);

    const handleLanguageChange = (e) => {
        const newLang = e.target.value;
        setLanguage(newLang);
        const link = certificateLink(participantId, newLang);
        setGeneratedLink(link);
    };

    const handleCopy = () => {
        navigator.clipboard.writeText(generatedLink);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('participants_page.share_cert.title', 'Share Certificate Link')}>
            <div className="p-4 space-y-4">
                <p className="text-sm text-gray-600">
                    {t('participants_page.share_cert.intro', 'Generate a direct download link for')} <strong>{participantName}</strong>. 
                </p>

                <FormGroup label={t('participants_page.cert.select_language_title', 'Select Certificate Language')}>
                    <Select value={language} onChange={handleLanguageChange}>
                        <option value="en">{t('participants_page.common.english', 'English')}</option>
                        <option value="ar">{t('participants_page.common.arabic', 'Arabic (عربي)')}</option>
                    </Select>
                </FormGroup>

                <div className="mt-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('participants_page.share_cert.link_label', 'Direct Download Link')}</label>
                    <div className="flex gap-2">
                        <Input readOnly value={generatedLink} className="bg-gray-50 text-sm" />
                        <Button onClick={handleCopy} variant={copied ? "success" : "primary"}>
                            {copied ? t('participants_page.common.copied', 'Copied!') : t('participants_page.common.copy_link', 'Copy Link')}
                        </Button>
                    </div>
                </div>

                <div className="flex justify-end mt-4 pt-4 border-t">
                    <Button variant="secondary" onClick={onClose}>{t('participants_page.common.close', 'Close')}</Button>
                </div>
            </div>
        </Modal>
    );
};

const ParticipantCertificateActionModal = ({ isOpen, onClose, participant, onDownload, onEmail, onShare, onCustomize }) => {
    const { t } = useTranslation();
    if (!isOpen || !participant) return null;
    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('participants_page.cert_action.title', 'Certificate: {{name}}', { name: participant.name })}>
            <div className="p-4 flex flex-col gap-3">
                <p className="text-sm text-gray-600 mb-4">{t('participants_page.cert_action.intro', "Choose an action for this participant's certificate.")}</p>
                <Button variant="primary" className="w-full justify-start bg-emerald-600 hover:bg-emerald-700 border-transparent focus:ring-emerald-500" onClick={() => { onClose(); onDownload(); }}>
                    <Printer className="w-4 h-4 me-3" /> {t('participants_page.cert_action.download_pdf', 'Download as PDF')}
                </Button>
                <Button variant="secondary" className="w-full justify-start text-gray-700" onClick={() => { onClose(); onEmail(); }} disabled={!participant.email}>
                    <Mail className="w-4 h-4 me-3" /> {t('participants_page.cert_action.share_email', 'Share by Email')} {!participant.email && <span className="text-xs text-red-500 ms-1">{t('participants_page.cert_action.no_email', '(No email saved)')}</span>}
                </Button>
                <Button variant="secondary" className="w-full justify-start text-gray-700" onClick={() => { onClose(); onShare(); }}>
                    <RefreshCw className="w-4 h-4 me-3" /> {t('participants_page.cert_action.share_link', 'Share Direct Link')}
                </Button>
                <Button variant="secondary" className="w-full justify-start text-gray-700" onClick={() => { onClose(); onCustomize(); }}>
                    <Settings className="w-4 h-4 me-3" /> {t('participants_page.cert_action.customize', 'Customize for this participant')}
                </Button>
            </div>
        </Modal>
    );
};

const SearchableSelect = ({ options, value, onChange, placeholder, disabled }) => {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const [inputValue, setInputValue] = useState('');
    const ref = useRef(null);

    useEffect(() => {
        const selectedOption = options.find(opt => opt.id === value);
        setInputValue(selectedOption ? selectedOption.name : '');
    }, [value, options]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (ref.current && !ref.current.contains(event.target)) {
                setIsOpen(false);
                const selectedOption = options.find(opt => opt.id === value);
                setInputValue(selectedOption ? selectedOption.name : '');
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [ref, value, options]);

    const filteredOptions = useMemo(() => {
        if (!inputValue) return options;
        const selectedOption = options.find(opt => opt.id === value);
        if (selectedOption && selectedOption.name === inputValue) {
            return options;
        }

        return options.filter(opt => textIncludes(opt.name, inputValue));
    }, [options, inputValue, value]);

    const handleSelect = (option) => {
        onChange(option.id);
        setInputValue(option.name);
        setIsOpen(false);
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
                        <div className="p-2 text-gray-500">{t('participants_page.common.no_results', 'No results found.')}</div>
                    )}
                </div>
            )}
        </div>
    );
};

const NewParticipantForm = ({ initialName, jobTitleOptions, onCancel, onSave, isSaving }) => {
    const { t } = useTranslation();
    const [name, setName] = useState(initialName || '');
    const [phone, setPhone] = useState('');
    const [job, setJob] = useState('');
    const [otherJobTitle, setOtherJobTitle] = useState('');
    const [error, setError] = useState('');

    const handleSave = () => {
        const finalJobTitle = job === 'Other' ? otherJobTitle : job;
        if (!name || !finalJobTitle || !phone) {
            setError(t('participants_page.new_participant.fill_all', 'Please fill in all fields.'));
            return;
        }
        setError('');
        onSave({
            name,
            job_title: finalJobTitle,
            phone,
        });
    };

    return (
        <Modal isOpen={true} onClose={isSaving ? null : onCancel} title={t('participants_page.new_participant.title', 'Add New Participant Details')}>
            <Card>
                <div className="p-6">
                    <p className="text-sm text-gray-600 mb-4">{t('participants_page.new_participant.intro', "This person was not found in the facility's staff list. Please provide their details.")}</p>
                    {error && <div className="p-3 my-4 rounded-md bg-red-50 border border-red-200 text-red-800 text-sm">{error}</div>}
                    <div className="space-y-4 pt-6">
                        <FormGroup label={t('participants_page.fields.participant_name', 'Participant Name')}>
                            <Input disabled={isSaving} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('participants_page.fields.full_name', 'Full Name')} />
                        </FormGroup>
                        <FormGroup label={t('participants_page.fields.job_title', 'Job Title')}>
                            <Select disabled={isSaving} value={job} onChange={(e) => setJob(e.target.value)}>
                                <option value="">{t('participants_page.fields.select_job', '— Select Job —')}</option>
                                {jobTitleOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                                <option value="Other">{t('participants_page.fields.other', 'Other')}</option>
                            </Select>
                        </FormGroup>
                        {job === 'Other' && (
                            <FormGroup label={t('participants_page.fields.specify_job', 'Specify Job Title')}>
                                <Input disabled={isSaving} value={otherJobTitle} onChange={(e) => setOtherJobTitle(e.target.value)} placeholder={t('participants_page.fields.please_specify', 'Please specify')} />
                            </FormGroup>
                        )}
                        <FormGroup label={t('participants_page.fields.phone_number', 'Phone Number')}>
                            <Input disabled={isSaving} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('participants_page.fields.phone_number', 'Phone Number')} />
                        </FormGroup>
                    </div>
                    <div className="flex gap-2 justify-end mt-6 border-t pt-6">
                        <Button variant="secondary" onClick={onCancel} disabled={isSaving}>{t('participants_page.common.cancel', 'Cancel')}</Button>
                        <Button onClick={handleSave} disabled={isSaving}>
                            {isSaving ? <Spinner size="sm" /> : t('participants_page.common.continue', 'Continue')}
                        </Button>
                    </div>
                </div>
            </Card>
        </Modal>
    );
};

const ParticipantDataCleanupModal = ({ isOpen, onClose, participants, facilitiesList, onSave, courseType, setToast }) => {
    const { t } = useTranslation();
    const [isLoading, setIsLoading] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const subCoursesOf = useSubCourses();
    const [selectedFieldKey, setSelectedFieldKey] = useState('');
    const [nonStandardValues, setNonStandardValues] = useState([]);
    const [mappings, setMappings] = useState({});

    const jobTitleOptions = useMemo(() => {
        if (courseType === 'ETAT') return JOB_TITLES_ETAT;
        if (courseType === 'EENC' || courseType === 'EmONC') return JOB_TITLES_EMONC; // FIXED
        if (courseType === 'SSNC' || courseType === 'Small & Sick Newborn') return JOB_TITLES_SSNC;
        if (courseType === 'ICCM' || courseType === 'Comprehensive Package For Community Midwives') return ["قابلة مجتمع", "زائرة صحية", "طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
        return ["طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
    }, [courseType]);

    const CLEANABLE_FIELDS_CONFIG = useMemo(() => {
        const config = {
            'state': {
                label: t('participants_page.fields.state', 'State'),
                standardValues: Object.keys(STATE_LOCALITIES).sort(),
                getOptionLabel: (opt) => STATE_LOCALITIES[opt]?.ar || opt
            },
            'locality': {
                label: t('participants_page.fields.locality', 'Locality'),
                standardValues: Object.values(STATE_LOCALITIES).flatMap(s => s.localities.map(l => l.en)).sort(),
                getOptionLabel: (opt) => {
                    for (const stateKey in STATE_LOCALITIES) {
                        const locality = STATE_LOCALITIES[stateKey].localities.find(l => l.en === opt);
                        if (locality) return `${locality.ar} (${STATE_LOCALITIES[stateKey].ar})`;
                    }
                    return opt;
                }
            },
            'job_title': {
                label: t('participants_page.fields.job_title', 'Job Title'),
                standardValues: jobTitleOptions,
                getOptionLabel: (opt) => opt
            },
            'group': {
                label: t('participants_page.fields.group', 'Group'),
                standardValues: ['Group A', 'Group B', 'Group C', 'Group D'],
                getOptionLabel: (opt) => opt
            },
        };

        if (courseType === 'IMNCI' || courseType === 'ICCM' || courseType === 'Comprehensive Package For Community Midwives') {
            config['imci_sub_type'] = {
                label: t('participants_page.fields.course_sub_type', 'Course Sub-type'),
                standardValues: subCoursesOf(courseType),
                getOptionLabel: (opt) => subCourseLabel(opt, courseType)
            };
            if (courseType === 'IMNCI') {
                config['facility_type'] = {
                    label: t('participants_page.fields.facility_type', 'Facility Type'),
                    standardValues: ["مركز صحة الاسرة", "مستشفى ريفي", "وحدة صحة الاسرة", "مستشفى"],
                    getOptionLabel: (opt) => opt
                };
            }
        }

        if (courseType === 'ETAT') {
            config['hospital_type'] = {
                label: t('participants_page.fields.hospital_type_etat', 'Hospital Type (ETAT)'),
                standardValues: ['Pediatric Hospital', 'Pediatric Department in General Hospital', 'Rural Hospital', 'other'],
                getOptionLabel: (opt) => opt
            };
        }

        if (courseType === 'EENC' || courseType === 'EmONC' || courseType === 'SSNC' || courseType === 'Small & Sick Newborn') {
            config['hospital_type'] = {
                label: t('participants_page.fields.hospital_type_course', 'Hospital Type ({{course}})', { course: courseType }),
                standardValues: ['Comprehensive EmONC', 'Basic EmONC', 'other'],
                getOptionLabel: (opt) => opt
            };
        }

        return config;
    }, [jobTitleOptions, courseType, t, subCoursesOf]);

    useEffect(() => {
        if (!isOpen) setSelectedFieldKey('');
        setNonStandardValues([]);
        setMappings({});
    }, [isOpen]);

    useEffect(() => {
        if (selectedFieldKey) {
            setIsLoading(true);
            const config = CLEANABLE_FIELDS_CONFIG[selectedFieldKey];
            const standardValuesSet = new Set(config.standardValues);
            const values = new Set();

            (participants || []).forEach(p => {
                const value = p[selectedFieldKey];
                if (value) {
                    if (!standardValuesSet.has(value)) {
                        values.add(value);
                    }
                }
            });

            setNonStandardValues(Array.from(values).sort());
            setMappings({});
            setIsLoading(false);
        }
    }, [selectedFieldKey, participants, CLEANABLE_FIELDS_CONFIG]);

    const handleMappingChange = (oldValue, newValue) => {
        setMappings(prev => ({ ...prev, [oldValue]: newValue }));
    };

    const handleApplyFixes = async () => {
        if (Object.keys(mappings).length === 0) {
            onClose();
            return;
        }
        setIsUpdating(true);

        const participantsToUpdate = participants
            .filter(p => {
                const originalValue = p[selectedFieldKey];
                return originalValue !== null && originalValue !== undefined && Object.keys(mappings).includes(String(originalValue));
            })
            .map(p => ({
                ...p,
                id: p.id,
                [selectedFieldKey]: mappings[String(p[selectedFieldKey])]
            }));

        const facilitiesToUpsert = [];
        
        if (['IMNCI', 'EENC', 'EmONC', 'ETAT', 'SSNC', 'Small & Sick Newborn', 'IPC'].includes(courseType)) {
            const facilityUpdatesMap = new Map();
            
            const staffField = courseType === 'ETAT' ? 'critical_staff' : 
                               (courseType === 'SSNC' || courseType === 'Small & Sick Newborn' || courseType === 'IPC') ? 'neonatal_staff' : 
                               (courseType === 'EENC' || courseType === 'EmONC') ? 'eenc_staff' : 
                               'imnci_staff';

            participantsToUpdate.forEach(p => {
                const facilityKey = p.facilityId || `${p.state}-${p.locality}-${p.center_name}`;
                
                const existingFacility = facilitiesList?.find(f => 
                    (p.facilityId && f.id === p.facilityId) || 
                    (!p.facilityId && f['اسم_المؤسسة'] === p.center_name && f['المحلية'] === p.locality && f['الولاية'] === p.state)
                );

                const existingPayload = facilityUpdatesMap.get(facilityKey) || (existingFacility ? { ...existingFacility } : {
                    id: p.facilityId || undefined,
                    'اسم_المؤسسة': p.center_name,
                    'الولاية': p.state,
                    'المحلية': p.locality
                });

                if (selectedFieldKey === 'facility_type') {
                    existingPayload['نوع_المؤسسةالصحية'] = p.facility_type;
                }

                let staffList = [];
                try {
                    staffList = existingPayload[staffField] ? (typeof existingPayload[staffField] === 'string' ? JSON.parse(existingPayload[staffField]) : JSON.parse(JSON.stringify(existingPayload[staffField]))) : [];
                    if (!Array.isArray(staffList)) staffList = [];
                } catch (e) { staffList = []; }

                if (!staffList.some(s => s.name === p.name)) {
                    staffList.push({
                        name: p.name,
                        job_title: p.job_title,
                        is_trained: p.trained_before ? 'Yes' : 'No',
                        training_date: p.last_imci_training || p.last_eenc_training || p.last_etat_training || '',
                        phone: p.phone || ''
                    });
                }
                
                existingPayload[staffField] = staffList;
                facilityUpdatesMap.set(facilityKey, existingPayload);
            });
            facilitiesToUpsert.push(...Array.from(facilityUpdatesMap.values()));
        }

        try {
            await onSave(participantsToUpdate, facilitiesToUpsert);
            setToast({ show: true, message: t('participants_page.cleanup.success', 'Data cleaned successfully!'), type: 'success' });
            onClose();
        } catch (error) {
            console.error("Failed to update participants:", error);
            setToast({ show: true, message: t('participants_page.cleanup.failed', 'Failed to clean data: {{error}}', { error: error.message }), type: 'error' });
        } finally {
            setIsUpdating(false);
        }
    };

    const renderSelectionScreen = () => (
        <div>
            <p className="text-sm text-gray-600 mb-4">
                {t('participants_page.cleanup.intro', 'This tool helps standardize data for all participants in the current course. Select a field to find and correct non-standard entries.')}
            </p>
            <FormGroup label={t('participants_page.cleanup.select_field', 'Select a data field to clean')}>
                <Select value={selectedFieldKey} onChange={(e) => setSelectedFieldKey(e.target.value)} disabled={isUpdating}>
                    <option value="">{t('participants_page.common.choose_field', '-- Choose field --')}</option>
                    {Object.entries(CLEANABLE_FIELDS_CONFIG).map(([key, config]) => (
                        <option key={key} value={key}>{config.label}</option>
                    ))}
                </Select>
            </FormGroup>
        </div>
    );

    const renderMappingScreen = () => {
        const config = CLEANABLE_FIELDS_CONFIG[selectedFieldKey];
        return (
            <div>
                {isLoading && <div className="text-center"><Spinner /></div>}
                {!isLoading && nonStandardValues.length === 0 && (
                    <div className="p-4 text-center text-gray-500 bg-gray-50 rounded-md">
                        {t('participants_page.cleanup.all_standard', 'All values for "{{field}}" are already standardized for this course.', { field: config.label })}
                    </div>
                )}
                {!isLoading && nonStandardValues.length > 0 && (
                    <div>
                        <p className="mb-4 text-sm text-gray-700">
                            {t('participants_page.cleanup.found', 'Found')} <strong>{nonStandardValues.length}</strong> {t('participants_page.cleanup.non_standard_for', 'non-standard value(s) for')} <strong>{config.label}</strong>. {t('participants_page.cleanup.map_hint', 'Map them to a standard value to clean up your data.')}
                        </p>
                        <div className="space-y-3 max-h-80 overflow-y-auto p-2 border rounded bg-gray-50">
                            {nonStandardValues.map(value => (
                                <div key={String(value)} className="grid grid-cols-1 md:grid-cols-2 items-center gap-2 p-2 bg-white rounded border">
                                    <span className="bg-yellow-50 text-yellow-800 p-2 rounded text-sm truncate" title={String(value)}>
                                        {t('participants_page.cleanup.current', 'Current: "{{value}}"', { value: String(value) })}
                                    </span>
                                    <Select disabled={isUpdating} value={mappings[String(value)] || ''} onChange={(e) => handleMappingChange(String(value), e.target.value)}>
                                        <option value="">{t('participants_page.cleanup.map_to', '-- Map to standard value --')}</option>
                                        {config.standardValues.map(opt => <option key={opt} value={opt}>{config.getOptionLabel ? config.getOptionLabel(opt) : opt}</option>)}
                                    </Select>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                <div className="flex justify-between items-center mt-6">
                    <Button variant="secondary" onClick={() => setSelectedFieldKey('')} disabled={isUpdating}>{t('participants_page.cleanup.back', 'Back to Selection')}</Button>
                    <Button onClick={handleApplyFixes} disabled={isUpdating || nonStandardValues.length === 0}>
                        {isUpdating ? <Spinner size="sm"/> : t('participants_page.cleanup.apply', 'Apply Fixes for {{count}} Value(s)', { count: Object.keys(mappings).length })}
                    </Button>
                </div>
            </div>
        );
    };

    return (
        <Modal isOpen={isOpen} onClose={isUpdating ? null : onClose} title={t('participants_page.cleanup.title', 'Clean Participant Data')}>
            <div className="p-4">
                {!selectedFieldKey ? renderSelectionScreen() : renderMappingScreen()}
            </div>
        </Modal>
    );
};

const BulkChangeModal = ({ isOpen, onClose, participants, facilitiesList, onSave, courseType, setToast }) => {
    const { t } = useTranslation();
    const [isUpdating, setIsUpdating] = useState(false);
    const [selectedFieldKey, setSelectedFieldKey] = useState('');
    const [fromValue, setFromValue] = useState('');
    const [toValue, setToValue] = useState('');

    const jobTitleOptions = useMemo(() => {
        if (courseType === 'ETAT') return JOB_TITLES_ETAT;
        if (courseType === 'EENC' || courseType === 'EmONC') return JOB_TITLES_EMONC; // FIXED
        if (courseType === 'SSNC' || courseType === 'Small & Sick Newborn') return JOB_TITLES_SSNC;
        if (courseType === 'ICCM' || courseType === 'Comprehensive Package For Community Midwives') return ["قابلة مجتمع", "زائرة صحية", "طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
        return ["طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
    }, [courseType]);

    const CHANGEABLE_FIELDS_CONFIG = useMemo(() => ({
        'job_title': {
            label: t('participants_page.fields.job_title', 'Job Title'),
            options: jobTitleOptions,
        },
        'group': {
            label: t('participants_page.fields.group', 'Group'),
            options: ['Group A', 'Group B', 'Group C', 'Group D'],
        },
    }), [jobTitleOptions, t]);

    useEffect(() => {
        if (!isOpen) {
            setSelectedFieldKey('');
            setFromValue('');
            setToValue('');
        }
    }, [isOpen]);

    const handleApplyChange = async () => {
        if (!selectedFieldKey || !fromValue || !toValue || fromValue === toValue) {
            return;
        }

        setIsUpdating(true);
        const affectedParticipants = participants.filter(p => p[selectedFieldKey] === fromValue);
        
        const participantsToUpdate = affectedParticipants.map(p => ({
            ...p,
            id: p.id,
            [selectedFieldKey]: toValue,
        }));

        const facilitiesToUpsert = [];
        
        if (['IMNCI', 'EENC', 'EmONC', 'ETAT', 'SSNC', 'Small & Sick Newborn', 'IPC'].includes(courseType)) {
            const facilityUpdatesMap = new Map();
            
            const staffField = courseType === 'ETAT' ? 'critical_staff' : 
                               (courseType === 'SSNC' || courseType === 'Small & Sick Newborn' || courseType === 'IPC') ? 'neonatal_staff' : 
                               (courseType === 'EENC' || courseType === 'EmONC') ? 'eenc_staff' : 
                               'imnci_staff';

            participantsToUpdate.forEach(p => {
                const facilityKey = p.facilityId || `${p.state}-${p.locality}-${p.center_name}`;
                
                const existingFacility = facilitiesList?.find(f => 
                    (p.facilityId && f.id === p.facilityId) || 
                    (!p.facilityId && f['اسم_المؤسسة'] === p.center_name && f['المحلية'] === p.locality && f['الولاية'] === p.state)
                );

                const existingPayload = facilityUpdatesMap.get(facilityKey) || (existingFacility ? { ...existingFacility } : {
                    id: p.facilityId || undefined,
                    'اسم_المؤسسة': p.center_name,
                    'الولاية': p.state,
                    'المحلية': p.locality
                });

                let staffList = [];
                try {
                    staffList = existingPayload[staffField] ? (typeof existingPayload[staffField] === 'string' ? JSON.parse(existingPayload[staffField]) : JSON.parse(JSON.stringify(existingPayload[staffField]))) : [];
                    if (!Array.isArray(staffList)) staffList = [];
                } catch (e) { staffList = []; }

                if (!staffList.some(s => s.name === p.name)) {
                    staffList.push({
                        name: p.name,
                        job_title: p.job_title, 
                        is_trained: p.trained_before ? 'Yes' : 'No',
                        training_date: p.last_imci_training || p.last_eenc_training || p.last_etat_training || '',
                        phone: p.phone || ''
                    });
                }

                existingPayload[staffField] = staffList;
                facilityUpdatesMap.set(facilityKey, existingPayload);
            });
            facilitiesToUpsert.push(...Array.from(facilityUpdatesMap.values()));
        }

        try {
            if (participantsToUpdate.length > 0) {
                await onSave(participantsToUpdate, facilitiesToUpsert);
                setToast({ show: true, message: t('participants_page.bulk_change.success', 'Successfully updated {{count}} participants!', { count: participantsToUpdate.length }), type: 'success' });
            }
            onClose();
        } catch (error) {
            console.error("Failed to bulk update participants:", error);
            setToast({ show: true, message: t('participants_page.bulk_change.failed', 'Update failed: {{error}}', { error: error.message }), type: 'error' });
        } finally {
            setIsUpdating(false);
        }
    };

    const currentConfig = CHANGEABLE_FIELDS_CONFIG[selectedFieldKey];
    const affectedParticipantsCount = useMemo(() => {
        if (!selectedFieldKey || !fromValue) return 0;
        return participants.filter(p => p[selectedFieldKey] === fromValue).length;
    }, [participants, selectedFieldKey, fromValue]);

    return (
        <Modal isOpen={isOpen} onClose={isUpdating ? null : onClose} title={t('participants_page.bulk_change.title', 'Bulk Change Participant Data')}>
            <div className="p-4 space-y-4">
                <p className="text-sm text-gray-600">
                    {t('participants_page.bulk_change.intro', 'This tool allows you to change a value for a specific field across all participants in this course.')}
                </p>
                <FormGroup label={t('participants_page.bulk_change.select_field', 'Select a field to change')}>
                    <Select disabled={isUpdating} value={selectedFieldKey} onChange={(e) => {
                        setSelectedFieldKey(e.target.value);
                        setFromValue('');
                        setToValue('');
                    }}>
                        <option value="">{t('participants_page.common.choose_field', '-- Choose field --')}</option>
                        {Object.entries(CHANGEABLE_FIELDS_CONFIG).map(([key, config]) => (
                            <option key={key} value={key}>{config.label}</option>
                        ))}
                    </Select>
                </FormGroup>

                {currentConfig && (
                    <>
                        <FormGroup label={t('participants_page.bulk_change.from', 'Change from value:')}>
                            <Select disabled={isUpdating} value={fromValue} onChange={(e) => setFromValue(e.target.value)}>
                                <option value="">{t('participants_page.bulk_change.select_original', '-- Select original value --')}</option>
                                {currentConfig.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                            </Select>
                        </FormGroup>
                        <FormGroup label={t('participants_page.bulk_change.to', 'Change to value:')}>
                            <Select disabled={isUpdating} value={toValue} onChange={(e) => setToValue(e.target.value)}>
                                <option value="">{t('participants_page.bulk_change.select_new', '-- Select new value --')}</option>
                                {currentConfig.options.filter(opt => opt !== fromValue).map(opt => <option key={opt} value={opt}>{opt}</option>)}
                            </Select>
                        </FormGroup>
                    </>
                )}

                {affectedParticipantsCount > 0 && toValue && (
                     <div className="p-3 text-sm text-blue-800 bg-blue-50 border border-blue-200 rounded-md">
                        {t('participants_page.bulk_change.summary_1', 'This will change the')} <strong>{currentConfig.label}</strong> {t('participants_page.bulk_change.summary_from', 'from')} "<strong>{fromValue}</strong>" {t('participants_page.bulk_change.summary_to', 'to')} "<strong>{toValue}</strong>" {t('participants_page.bulk_change.summary_for', 'for')} <strong>{affectedParticipantsCount}</strong> {t('participants_page.bulk_change.summary_participants', 'participant(s).')}
                    </div>
                )}

                <div className="flex justify-end items-center mt-6 pt-4 border-t">
                    <Button variant="secondary" onClick={onClose} className="me-2" disabled={isUpdating}>{t('participants_page.common.cancel', 'Cancel')}</Button>
                    <Button
                        onClick={handleApplyChange}
                        disabled={isUpdating || !selectedFieldKey || !fromValue || !toValue || fromValue === toValue || affectedParticipantsCount === 0}
                    >
                        {isUpdating ? <Spinner size="sm"/> : t('participants_page.bulk_change.apply', 'Apply Change')}
                    </Button>
                </div>
            </div>
        </Modal>
    );
};

const ExcelImportModal = ({ isOpen, onClose, onImport, course, participants, facilitiesList, setToast }) => {
    const { t } = useTranslation();
    const subCoursesOf = useSubCourses();
    const [excelData, setExcelData] = useState([]);
    const [headers, setHeaders] = useState([]);
    const [fieldMappings, setFieldMappings] = useState({});
    const [currentPage, setCurrentPage] = useState(0);
    const [error, setError] = useState('');
    const fileInputRef = useRef(null);

    const [isValidating, setIsValidating] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [validationIssues, setValidationIssues] = useState([]);
    const [userCorrections, setUserCorrections] = useState({});

    const jobTitleOptions = useMemo(() => {
        if (course.course_type === 'ETAT') return JOB_TITLES_ETAT;
        if (course.course_type === 'EmONC' || course.course_type === 'EENC') return JOB_TITLES_EMONC; // FIXED
        if (course.course_type === 'SSNC' || course.course_type === 'Small & Sick Newborn') return JOB_TITLES_SSNC;
        if (course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives') return ["قابلة مجتمع", "زائرة صحية", "طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
        return ["طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
    }, [course.course_type]);

    useEffect(() => {
        if (isOpen) {
            setCurrentPage(0);
            setError('');
            setExcelData([]);
            setHeaders([]);
            setFieldMappings({});
            setValidationIssues([]);
            setUserCorrections({});
            setIsValidating(false);
            setIsImporting(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    }, [isOpen]);

    const allFields = useMemo(() => [
        { key: 'id', label: 'ID (for updates)' },
        { key: 'name', label: 'Name', required: true },
        { key: 'group', label: 'Group' },
        { key: 'email', label: 'Email' },
        { key: 'state', label: 'State', required: true },
        { key: 'locality', label: 'Locality', required: true },
        { key: 'center_name', label: (course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives') ? 'Village Name' : (course.course_type === 'Program Management' ? 'Department' : 'Health Facility Name'), required: true },
        { key: 'job_title', label: 'Job Title', required: true },
        { key: 'phone', label: 'Phone Number' },
        { key: 'pre_test_score', label: 'Pre-Test Score' },
        { key: 'post_test_score', label: 'Post-Test Score' },
        ...(course.course_type === 'IMNCI' ? [
            { key: 'imci_sub_type', label: 'IMCI Course Sub-type' },
            { key: 'facility_type', label: 'Facility Type' },
            { key: 'trained_before', label: 'Previously trained in IMCI?' },
            { key: 'last_imci_training', label: 'Date of last training' },
            { key: 'num_other_providers', label: 'Number of other providers' },
            { key: 'num_other_providers_imci', label: 'Number of providers trained in IMCI' },
            { key: 'has_nutrition_service', label: 'Has therapeutic nutrition service?' },
            { key: 'nearest_nutrition_center', label: 'Nearest therapeutic nutrition center?' },
            { key: 'has_immunization_service', label: 'Has immunization service?' },
            { key: 'nearest_immunization_center', label: 'Nearest immunization center?' },
            { key: 'has_ors_room', label: 'Has ORS corner service?' },
            { key: 'has_growth_monitoring', label: 'Has Growth Monitoring Service?' }
        ] : []),
        ...((course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives') ? [
            { key: 'trained_before', label: `Previously trained in ${course.course_type}?` },
            { key: 'last_imci_training', label: 'Date of last training' },
            { key: 'nearest_health_facility', label: 'Nearest Health Facility' },
            { key: 'hours_to_facility', label: 'Hours to Facility (on foot)' },
        ] : []),
        ...(course.course_type === 'ETAT' ? [ { key: 'hospital_type', label: 'Hospital Type' }, { key: 'trained_etat_before', label: 'Previously trained on ETAT?' }, ] : []),
        ...(course.course_type === 'EENC' || course.course_type === 'EmONC' || course.course_type === 'SSNC' || course.course_type === 'Small & Sick Newborn' ? [ { key: 'hospital_type', label: 'Hospital Type' }, { key: 'trained_eenc_before', label: `Previously trained on ${course.course_type}?` }, ] : [])
    ], [course.course_type]);

    const handleDownloadTemplate = () => {
        const templateData = participants.map(p => {
            const row = {};
            allFields.forEach(field => {
                row[field.label] = p[field.key] || '';
            });
            return row;
        });

        const headerLabels = allFields.map(f => f.label);
        const worksheet = XLSX.utils.json_to_sheet(templateData, { header: headerLabels });
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Participants");
        XLSX.writeFile(workbook, `Participant_Template_${course.course_type}.xlsx`);
    };

    const findBestMatch = (value, options) => {
        if (!value || !options || options.length === 0) return { match: null, isPerfect: false };
        const cleanValue = String(value).trim().toLowerCase();
        for (const option of options) {
            if (String(option).trim().toLowerCase() === cleanValue) return { match: option, isPerfect: true };
        }
        for (const option of options) {
            if (String(option).toLowerCase().includes(cleanValue) || cleanValue.includes(String(option).toLowerCase())) return { match: option, isPerfect: false };
        }
        return { match: null, isPerfect: false };
    };

    const handleFileUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = new Uint8Array(event.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
                if (jsonData.length < 1) { setError(t('participants_page.import.empty_file', 'Excel file appears to be empty.')); return; }
                setHeaders(jsonData[0].map(h => String(h).trim()));
                setExcelData(jsonData.slice(1));
                setCurrentPage(1);
                setError('');
            } catch (err) { setError(t('participants_page.import.read_error', 'Error reading Excel file: ') + err.message); }
        };
        reader.readAsArrayBuffer(file);
    };

    const handleMappingChange = useCallback((appField, excelHeader) => {
        setFieldMappings(prev => ({ ...prev, [appField]: excelHeader }));
    }, []);

    const handleValidate = async () => {
        const requiredFields = allFields.filter(f => f.required).map(f => f.key);
        for (const field of requiredFields) {
            if (!fieldMappings[field]) {
                setError(t('participants_page.import.required_unmapped', 'The required field "{{field}}" must be mapped.', { field: field.label }));
                return;
            }
        }
        setError('');
        setIsValidating(true);

        const validationConfig = {
            state: { options: Object.keys(STATE_LOCALITIES) },
            job_title: { options: jobTitleOptions },
        };
        if (course.course_type === 'IMNCI') {
            validationConfig.imci_sub_type = { options: subCoursesOf('IMNCI') };
        }

        const issues = {};

        excelData.forEach(row => {
            Object.entries(validationConfig).forEach(([fieldKey, config]) => {
                const header = fieldMappings[fieldKey];
                if (!header) return;
                let cellValue = row[headers.indexOf(header)];
                // A sheet may use a sub-course's new name; records keep the original.
                if (fieldKey === 'imci_sub_type' && cellValue) cellValue = storedSubCourseName(cellValue, course.course_type);
                if (cellValue !== null && cellValue !== undefined && cellValue !== '') {
                    const result = findBestMatch(cellValue, config.options);
                    if (!result.isPerfect) {
                        if (!issues[fieldKey]) issues[fieldKey] = { columnName: header, options: config.options, invalidValues: new Set() };
                        issues[fieldKey].invalidValues.add(String(cellValue).trim());
                    }
                }
            });
        });

        const issuesArray = Object.entries(issues).map(([key, issue]) => ({ ...issue, key, invalidValues: Array.from(issue.invalidValues).sort() }));
        if (issuesArray.length > 0) {
            const initialCorrections = {};
            issuesArray.forEach(issue => {
                issue.invalidValues.forEach(val => {
                    const bestMatch = findBestMatch(val, issue.options);
                    if (bestMatch.match) initialCorrections[val] = bestMatch.match;
                });
            });
            setUserCorrections(initialCorrections);
        }
        setValidationIssues(issuesArray);
        setIsValidating(false);
        setCurrentPage(2);
    };

    const handleCorrectionChange = (invalidValue, correctedValue) => {
        setUserCorrections(prev => ({ ...prev, [invalidValue]: correctedValue }));
    };

    const startImportProcess = async () => {
        setIsImporting(true);
        const participantsToImport = [];
        const facilityUpdatesMap = new Map();

        excelData.forEach(row => {
            const participant = {};
            allFields.forEach(field => {
                const excelHeader = fieldMappings[field.key];
                if (excelHeader) {
                    const cellValue = row[headers.indexOf(excelHeader)];
                    if (cellValue !== undefined && cellValue !== null && cellValue !== '') {
                        participant[field.key] = userCorrections[String(cellValue).trim()] ?? cellValue;
                        if (field.key === 'imci_sub_type') participant[field.key] = storedSubCourseName(participant[field.key], course.course_type);
                    }
                }
            });

            const centerNameLabel = (course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives') ? 'Village Name' : (course.course_type === 'Program Management' ? 'Department' : 'Health Facility Name');
            if (!participant.name || !participant.state || !participant.locality || !participant.center_name) {
                const missing = [];
                if (!participant.name) missing.push("Name");
                if (!participant.state) missing.push("State");
                if (!participant.locality) missing.push("Locality");
                if (!participant.center_name) missing.push(centerNameLabel);
                
                console.warn(`Skipping row due to missing required fields: ${missing.join(', ')}`, row);
                return;
            }

            if (course.course_type === 'ICCM') {
                 participant.imci_sub_type = subCourseOfGroup(course, participant.group) || 'ICCM Community Module';
            } else if (course.course_type === 'Comprehensive Package For Community Midwives') {
                 participant.imci_sub_type = subCourseOfGroup(course, participant.group) || 'CPCM Community Module';
            }
            
            if (course.course_type === 'Program Management') {
                 participant.department = participant.center_name;
                 participant.center_name = 'N/A';
            }

            participantsToImport.push(participant);

            if (course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives' || course.course_type === 'Program Management') {
                return;
            }

            const facilityKey = `${participant.state}-${participant.locality}-${participant.center_name}`;
            
            const existingFacility = facilitiesList?.find(f => f['اسم_المؤسسة'] === participant.center_name && f['الولاية'] === participant.state && f['المحلية'] === participant.locality);
            const existingPayload = facilityUpdatesMap.get(facilityKey) || (existingFacility ? { ...existingFacility } : {});

            const newStaffMember = {
                name: participant.name,
                job_title: participant.job_title,
                is_trained: 'Yes',
                training_date: course.start_date || '',
                phone: participant.phone || '',
            };

            const staffField = course.course_type === 'ETAT' ? 'critical_staff' : 
                               (course.course_type === 'SSNC' || course.course_type === 'Small & Sick Newborn' || course.course_type === 'IPC') ? 'neonatal_staff' : 
                               (course.course_type === 'EENC' || course.course_type === 'EmONC') ? 'eenc_staff' : 
                               'imnci_staff';

            let staffList = [];
            try {
                staffList = existingPayload[staffField] ? (typeof existingPayload[staffField] === 'string' ? JSON.parse(existingPayload[staffField]) : JSON.parse(JSON.stringify(existingPayload[staffField]))) : [];
                if (!Array.isArray(staffList)) staffList = [];
            } catch (e) { staffList = []; }

            if (!staffList.some(s => s.name === newStaffMember.name)) {
                staffList.push(newStaffMember);
            }

            const payload = {
                ...existingPayload,
                'اسم_المؤسسة': participant.center_name,
                'الولاية': participant.state,
                'المحلية': participant.locality,
                'هل_المؤسسة_تعمل': 'Yes',
                date_of_visit: new Date().toISOString().split('T')[0],
                [staffField]: staffList,
            };

            if (course.course_type === 'IMNCI') {
                payload['وجود_العلاج_المتكامل_لامراض_الطفولة'] = 'Yes';
                payload['وجود_كتيب_لوحات'] = 'Yes';
                payload['وجود_سجل_علاج_متكامل'] = 'Yes';
                payload['نوع_المؤسسةالصحية'] = participant.facility_type;
                payload['nutrition_center_exists'] = participant.has_nutrition_service ? 'Yes' : 'No';
                payload['nearest_nutrition_center'] = participant.nearest_nutrition_center || '';
                payload['immunization_office_exists'] = participant.has_immunization_service ? 'Yes' : 'No';
                payload['nearest_immunization_center'] = participant.nearest_immunization_center || '';
                payload['غرفة_إرواء'] = participant.has_ors_room ? 'Yes' : 'No';
                payload['growth_monitoring_service_exists'] = participant.has_growth_monitoring ? 'Yes' : 'No';
                payload['العدد_الكلي_لكوادر_طبية_العاملة_أطباء_ومساعدين'] = participant.num_other_providers ?? staffList.length;
                payload['العدد_Kلي_للكودار_ المدربة_على_العلاج_المتكامل'] = participant.num_other_providers_imci ?? staffList.filter(s => s.is_trained === 'Yes').length;
            } else if (course.course_type === 'EENC' || course.course_type === 'EmONC') {
                payload['eenc_provides_essential_care'] = 'Yes';
            } else if (course.course_type === 'ETAT') {
                payload['etat_has_service'] = 'Yes';
            } else if (course.course_type === 'SSNC' || course.course_type === 'Small & Sick Newborn' || course.course_type === 'IPC') {
                payload['neonatal_level_secondary'] = 'Yes';
            }

            facilityUpdatesMap.set(facilityKey, payload);
        });

        const facilitiesToUpsert = Array.from(facilityUpdatesMap.values());

        try {
            await onImport({ participantsToImport, facilitiesToUpsert });
            setToast({ show: true, message: t('participants_page.import.success', 'Successfully imported {{count}} records.', { count: participantsToImport.length }), type: 'success' });
            onClose();
        } catch (error) {
            setError(error.message || t('participants_page.import.error_generic', 'An error occurred during import.'));
            alertDialog(t('participants_page.import.failed_msg', 'Import failed. Fix the problem below and import again.\n\n{{error}}', { error: error.message }), { title: t('participants_page.import.failed_title', 'Could not import participants') });
        } finally {
            setIsImporting(false);
        }
    };

    const renderValidationScreen = () => {
        const allCorrectionsMade = validationIssues.every(issue => issue.invalidValues.every(val => userCorrections[val]));
        return (
            <div>
                <h3 className="text-lg font-semibold mb-2">{t('participants_page.import.review_title', 'Review & Confirm Import')}</h3>
                <p className="text-sm text-gray-600 mb-4">
                    {t('participants_page.import.found', 'Found')} <strong>{excelData.length}</strong> {t('participants_page.import.to_import', 'participants to import.')}
                    {course.course_type === 'IMNCI' && t('participants_page.import.facility_note', ' This will create or update facility records accordingly.')}
                </p>
                {validationIssues.length > 0 && (
                    <div className="mb-4">
                        <h4 className="font-semibold text-gray-800 mb-2">{t('participants_page.import.mismatches', 'Data Mismatches Found')}</h4>
                        <div className="space-y-3 max-h-60 overflow-y-auto p-2 border rounded bg-gray-50">
                            {validationIssues.map(issue => (
                                <div key={issue.key}>
                                    <h5 className="font-semibold text-sm text-gray-700">{t('participants_page.import.mismatches_for', 'Mismatches for Column:')} <span className="font-bold">"{issue.columnName}"</span></h5>
                                    {issue.invalidValues.map(val => (
                                        <div key={val} className="grid grid-cols-1 md:grid-cols-2 items-center gap-2 mt-1 p-2 bg-white rounded border">
                                            <span className="bg-red-50 text-red-800 p-1 rounded text-xs truncate" title={val}>{t('participants_page.import.your_value', 'Your value: "{{value}}"', { value: val })}</span>
                                            <Select disabled={isImporting} value={userCorrections[val] || ''} onChange={(e) => handleCorrectionChange(val, e.target.value)}>
                                                <option value="">{t('participants_page.import.choose_correct', '-- Choose correct option --')}</option>
                                                {issue.options.map(opt => <option key={opt} value={opt}>{STATE_LOCALITIES[opt]?.ar || opt}</option>)}
                                            </Select>
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                         {!allCorrectionsMade && <p className="text-right text-sm text-red-600 mt-1">{t('participants_page.import.resolve_all', 'Please resolve all mismatches to proceed.')}</p>}
                    </div>
                )}

                <div className="flex justify-end mt-6 space-x-2">
                    <Button variant="secondary" onClick={() => setCurrentPage(1)} disabled={isImporting}>{t('participants_page.import.back_mapping', 'Back to Mapping')}</Button>
                    <Button onClick={startImportProcess} disabled={!allCorrectionsMade || isImporting}>
                        {isImporting ? <Spinner size="sm" /> : t('participants_page.import.apply_import', 'Apply Corrections & Import')}
                    </Button>
                </div>
            </div>
        );
    };

    return (
        <Modal isOpen={isOpen} onClose={isImporting ? null : onClose} title={t('participants_page.import.title', 'Import Participants from Excel')}>
            <div className="p-4">
                {error && <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">{error}</div>}

                {currentPage === 0 && (
                    <div>
                        <p className="mb-4">
                            {t('participants_page.import.intro', 'Download an Excel template to get started, or upload your own file. The template will include existing participant data for easy editing.')}
                        </p>
                        <Button variant="secondary" onClick={handleDownloadTemplate} className="mb-4">
                            {t('participants_page.import.download_template', 'Download Template')}
                        </Button>
                        <hr className="my-4"/>
                        <p className="mb-2">
                            {t('participants_page.import.upload_hint', 'Upload your Excel file (first row must be headers).')}
                        </p>
                        <input
                            type="file"
                            accept=".xlsx,.xls"
                            onChange={handleFileUpload}
                            ref={fileInputRef}
                            className="block w-full text-sm text-gray-500 file:me-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                        />
                    </div>
                )}

                {currentPage === 1 && (
                    <div>
                        <h4 className="font-medium mb-4">{t('participants_page.import.map_title', 'Map Excel columns to application fields')}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4 max-h-80 overflow-y-auto p-2 border rounded">
                            {allFields.map(field => (
                                <div key={field.key} className="flex items-center">
                                    <label className="w-1/2 font-medium text-sm capitalize">{field.label}{field.required && '*'}</label>
                                    <Select value={fieldMappings[field.key] || ''} onChange={(e) => handleMappingChange(field.key, e.target.value)} className="flex-1">
                                        <option value="">{t('participants_page.import.select_column', '-- Select Excel Column --')}</option>
                                        {headers.map(h => <option key={h} value={h}>{h}</option>)}
                                    </Select>
                                </div>
                            ))}
                        </div>
                        <div className="flex justify-end mt-6 space-x-2">
                            <Button variant="secondary" onClick={() => setCurrentPage(0)}>{t('participants_page.common.back', 'Back')}</Button>
                            <Button onClick={handleValidate} disabled={isValidating}>
                                {isValidating ? <Spinner size="sm" /> : t('participants_page.import.validate', 'Validate & Review')}
                            </Button>
                        </div>
                    </div>
                )}
                {currentPage === 2 && renderValidationScreen()}
            </div>
        </Modal>
    );
};

const CreatableNameInput = ({ value, onChange, options, onSelect, disabled }) => {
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
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [ref]);

    const filteredOptions = useMemo(() => {
        if (!inputValue) return options;
        return options.filter(opt => textIncludes(opt.name, inputValue));
    }, [options, inputValue]);

    const handleSelect = (option) => {
        onSelect(option);
        setIsOpen(false);
    };

    return (
        <div className="relative" ref={ref}>
            <Input
                type="text"
                value={inputValue}
                onChange={(e) => {
                    setInputValue(e.target.value);
                    onChange(e.target.value);
                }}
                onFocus={() => setIsOpen(true)}
                disabled={disabled}
                placeholder={disabled ? t('participants_page.name_input.select_facility_first', 'Select a facility first') : t('participants_page.name_input.type_search_add', 'Type to search or add new')}
            />
            {isOpen && !disabled && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-60 overflow-y-auto">
                    <div
                        className="p-2 cursor-pointer hover:bg-gray-100 font-semibold text-blue-600"
                        onClick={() => handleSelect(null)} 
                    >
                        {t('participants_page.name_input.add_new', '-- Add as New Participant --')}
                    </div>
                    {filteredOptions.length > 0 ? (
                        filteredOptions.map((opt, index) => (
                            <div
                                key={index} 
                                className="p-2 cursor-pointer hover:bg-gray-100"
                                onClick={() => handleSelect(opt)}
                            >
                                {opt.name} ({opt.job_title || t('participants_page.name_input.no_job_title', 'No Job Title')})
                            </div>
                        ))
                    ) : (
                        inputValue && <div className="p-2 text-gray-500">{t('participants_page.name_input.no_staff', 'No existing staff found matching "{{term}}".', { term: inputValue })}</div>
                    )}
                </div>
            )}
        </div>
    );
};

const FacilitySearchModal = ({ isOpen, onClose, facilities, onSelect }) => {
    const { t } = useTranslation();
    const [searchTerm, setSearchTerm] = useState('');
    const inputRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            setSearchTerm('');
            setTimeout(() => {
                if (inputRef.current) inputRef.current.focus();
            }, 100);
        }
    }, [isOpen]);

    const filteredFacilities = useMemo(() => {
        if (!facilities) return [];
        return facilities.filter(f => 
            f['اسم_المؤسسة'] && f['اسم_المؤسسة'].toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [facilities, searchTerm]);

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('participants_page.facility_search.title', 'Select Health Facility')}>
            <div className="p-4 h-[60vh] flex flex-col">
                <div className="mb-4">
                    <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Search className="h-5 w-5 text-gray-400" />
                        </div>
                        <Input
                            ref={inputRef}
                            type="text"
                            placeholder={t('participants_page.facility_search.placeholder', 'Type to search facilities...')}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10"
                        />
                    </div>
                </div>
                
                <div className="flex-1 overflow-y-auto border rounded-md bg-gray-50">
                    {filteredFacilities.length > 0 ? (
                        filteredFacilities.map(facility => (
                            <div
                                key={facility.id}
                                className="p-3 border-b bg-white cursor-pointer hover:bg-gray-100 transition-colors"
                                onClick={() => {
                                    onSelect(facility);
                                    onClose();
                                }}
                            >
                                <div className="font-medium text-gray-800">{facility['اسم_المؤسسة']}</div>
                            </div>
                        ))
                    ) : (
                        <div className="p-4 text-center text-gray-500">
                            {t('participants_page.facility_search.no_match', 'No facilities match "{{term}}".', { term: searchTerm })}
                        </div>
                    )}
                </div>
                
                <div className="mt-4 flex justify-end">
                    <Button variant="secondary" onClick={onClose}>{t('participants_page.common.cancel', 'Cancel')}</Button>
                </div>
            </div>
        </Modal>
    );
};

// ====================================================================
// ===== 3. EXPORTED COMPONENTS (Top Level) ===========================
// ====================================================================

export function ParticipantMigrationMappingView({ course, participants, onCancel, onSave, setToast }) {
    const { t } = useTranslation();
    const { healthFacilities } = useDataCache();
    const [facilitiesInLocation, setFacilitiesInLocation] = useState([]);
    const [mappings, setMappings] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    const [filterState, setFilterState] = useState(course.state || '');
    const [filterLocality, setFilterLocality] = useState(course.locality || '');

    const unmappedParticipants = useMemo(() => {
        return participants.filter(p => !p.facilityId && !p.id.startsWith('pending_'));
    }, [participants]);

    useEffect(() => {
        if (healthFacilities && filterState && filterLocality) {
            const facs = healthFacilities.filter(f => f['الولاية'] === filterState && f['المحلية'] === filterLocality);
            setFacilitiesInLocation(facs);
        } else {
            setFacilitiesInLocation([]);
        }
    }, [healthFacilities, filterState, filterLocality]);

    const handleMappingChange = (participantId, facilityId) => {
        setMappings(prev => ({
            ...prev,
            [participantId]: facilityId
        }));
    };

    const handleAutoMap = () => {
        const newMappings = { ...mappings };
        let matchCount = 0;

        unmappedParticipants.forEach(p => {
            if (!newMappings[p.id]) {
                const match = facilitiesInLocation.find(f => 
                    f['اسم_المؤسسة'] && p.center_name && 
                    f['اسم_المؤسسة'].trim().toLowerCase() === p.center_name.trim().toLowerCase()
                );
                if (match) {
                    newMappings[p.id] = match.id;
                    matchCount++;
                }
            }
        });

        setMappings(newMappings);
        setToast({ show: true, message: t('participants_page.migrate.auto_mapped', 'Auto-mapped {{count}} participants based on name match.', { count: matchCount }), type: 'info' });
    };

    const handleSubmit = async () => {
        const mappedEntries = Object.entries(mappings).filter(([_, facId]) => facId !== '');
        if (mappedEntries.length === 0) {
            setToast({ show: true, message: t('participants_page.migrate.no_mappings', 'No mappings selected.'), type: 'warning' });
            return;
        }

        const formattedMappings = mappedEntries.map(([participantId, facilityId]) => ({
            participantId,
            facilityId
        }));

        setIsSaving(true);
        try {
            await onSave(formattedMappings);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Card>
            <div className="p-6">
                <PageHeader title={t('participants_page.migrate.title', 'Bulk Migrate Participants to Facilities')} subtitle={t('participants_page.migrate.subtitle', 'Link legacy participants to official Health Facility records.')} />
                
                <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg mb-6">
                    <p className="text-sm text-blue-800">
                        {t('participants_page.migrate.intro', 'This tool connects existing participants to the central Health Facilities database.')} 
                        <strong> {unmappedParticipants.length}</strong> {t('participants_page.migrate.unlinked', 'participants in this course are currently unlinked.')}
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 p-4 bg-gray-50 rounded border">
                    <FormGroup label={t('participants_page.migrate.target_state', 'Target State')}>
                        <Select value={filterState} onChange={(e) => { setFilterState(e.target.value); setFilterLocality(''); }}>
                            <option value="">{t('participants_page.common.select_state', '-- Select State --')}</option>
                            {Object.keys(STATE_LOCALITIES).map(s => <option key={s} value={s}>{STATE_LOCALITIES[s].ar}</option>)}
                        </Select>
                    </FormGroup>
                    <FormGroup label={t('participants_page.migrate.target_locality', 'Target Locality')}>
                        <Select value={filterLocality} onChange={(e) => setFilterLocality(e.target.value)} disabled={!filterState}>
                            <option value="">{t('participants_page.common.select_locality', '-- Select Locality --')}</option>
                            {filterState && STATE_LOCALITIES[filterState]?.localities.map(l => <option key={l.en} value={l.en}>{l.ar}</option>)}
                        </Select>
                    </FormGroup>
                </div>

                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-gray-800">{t('participants_page.migrate.unmapped', 'Unmapped Participants')}</h3>
                    <Button variant="secondary" onClick={handleAutoMap} disabled={facilitiesInLocation.length === 0}>
                        {t('participants_page.migrate.auto_map', 'Auto-Map by Name')}
                    </Button>
                </div>

                <div className="max-h-[500px] overflow-y-auto border rounded">
                    <Table headers={[t('participants_page.fields.participant_name', 'Participant Name'), t('participants_page.migrate.col_current_name', 'Current Text Name'), t('participants_page.migrate.col_map_to', 'Map to Official Facility')]}>
                        {unmappedParticipants.map(p => (
                            <tr key={p.id} className="hover:bg-gray-50">
                                <td className="p-3 font-medium">{p.name}</td>
                                <td className="p-3 text-gray-500 text-sm">{p.center_name}</td>
                                <td className="p-3">
                                    <Select 
                                        value={mappings[p.id] || ''} 
                                        onChange={(e) => handleMappingChange(p.id, e.target.value)}
                                        disabled={facilitiesInLocation.length === 0}
                                        className={mappings[p.id] ? 'border-green-400 bg-green-50' : ''}
                                    >
                                        <option value="">{t('participants_page.migrate.do_not_map', '-- Do not map --')}</option>
                                        {facilitiesInLocation.map(f => (
                                            <option key={f.id} value={f.id}>{f['اسم_المؤسسة']}</option>
                                        ))}
                                    </Select>
                                </td>
                            </tr>
                        ))}
                        {unmappedParticipants.length === 0 && (
                            <tr><td colSpan="3" className="p-8 text-center text-gray-500">{t('participants_page.migrate.all_mapped', 'All participants are currently mapped to a facility!')}</td></tr>
                        )}
                    </Table>
                </div>

                <div className="flex justify-end gap-2 mt-6 pt-4 border-t">
                    <Button variant="secondary" onClick={onCancel} disabled={isSaving}>{t('participants_page.common.cancel', 'Cancel')}</Button>
                    <Button onClick={handleSubmit} disabled={isSaving || Object.keys(mappings).length === 0}>
                        {isSaving ? <Spinner size="sm" /> : t('participants_page.migrate.submit', 'Migrate {{count}} Participants', { count: Object.values(mappings).filter(Boolean).length })}
                    </Button>
                </div>
            </div>
        </Card>
    );
}

export function BulkEditParticipantsView({ participants, course, onCancel, onSave }) {
    const { t } = useTranslation();
    const [editedData, setEditedData] = useState({});
    const [isSaving, setIsSaving] = useState(false);

    const editableFields = [
        { key: 'name', label: t('participants_page.fields.name', 'Name'), type: 'text' },
        { key: 'phone', label: t('participants_page.fields.phone', 'Phone'), type: 'text' },
        { key: 'email', label: t('participants_page.fields.email', 'Email'), type: 'email' },
        { key: 'job_title', label: t('participants_page.fields.job_title', 'Job Title'), type: 'text' },
        { key: 'group', label: t('participants_page.fields.group', 'Group'), type: 'select', options: ['Group A', 'Group B', 'Group C', 'Group D'] },
        { key: 'pre_test_score', label: t('participants_page.fields.pre_test', 'Pre-Test'), type: 'number' },
        { key: 'post_test_score', label: t('participants_page.fields.post_test', 'Post-Test'), type: 'number' }
    ];

    const handleCellChange = (participantId, fieldKey, value) => {
        setEditedData(prev => ({
            ...prev,
            [participantId]: {
                ...(prev[participantId] || {}),
                [fieldKey]: value
            }
        }));
    };

    const handleSave = async () => {
        if (Object.keys(editedData).length === 0) {
            onCancel();
            return;
        }

        setIsSaving(true);
        const participantsToUpdate = [];

        Object.keys(editedData).forEach(participantId => {
            const originalParticipant = participants.find(p => p.id === participantId);
            if (originalParticipant) {
                participantsToUpdate.push({
                    ...originalParticipant,
                    ...editedData[participantId]
                });
            }
        });

        try {
            await onSave(participantsToUpdate, []); 
        } catch (error) {
            console.error("Bulk edit save failed:", error);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Card>
            <div className="p-4 sm:p-6">
                <PageHeader title={t('participants_page.bulk_edit.title', 'Bulk Edit Participants')} subtitle={t('participants_page.bulk_edit.subtitle', 'Edit multiple records at once for {{course}}', { course: course.course_type })} />
                
                <div className="bg-yellow-50 border border-yellow-200 p-3 rounded text-sm text-yellow-800 mb-4">
                    <strong>{t('participants_page.email.note', 'Note:')}</strong> {t('participants_page.bulk_edit.note', 'Facility mappings and complex IMNCI statistics cannot be edited here. Use the standard edit form for those fields.')}
                </div>

                <div className="overflow-x-auto border border-gray-200 rounded max-h-[60vh]">
                    <table className="w-full text-start border-collapse border border-slate-300 text-sm">
                        <thead className="bg-gray-100 sticky top-0 z-10 shadow-sm">
                            <tr>
                                {editableFields.map(f => (
                                    <th key={f.key} className="p-2 border font-semibold text-gray-700">{f.label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {participants.map(p => {
                                const rowEdits = editedData[p.id] || {};
                                return (
                                    <tr key={p.id} className="hover:bg-gray-50 border-b">
                                        {editableFields.map(f => {
                                            const val = rowEdits[f.key] !== undefined ? rowEdits[f.key] : (p[f.key] || '');
                                            const isEdited = rowEdits[f.key] !== undefined && rowEdits[f.key] !== p[f.key];

                                            return (
                                                <td key={f.key} className={`p-1 border ${isEdited ? 'bg-green-50' : ''}`}>
                                                    {f.type === 'select' ? (
                                                        <select 
                                                            className={`w-full p-1 border-gray-300 rounded text-sm ${isEdited ? 'border-green-400 focus:ring-green-500' : 'focus:ring-blue-500'}`}
                                                            value={val}
                                                            onChange={(e) => handleCellChange(p.id, f.key, e.target.value)}
                                                        >
                                                            <option value="">-</option>
                                                            {f.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                                                        </select>
                                                    ) : (
                                                        <input 
                                                            type={f.type} 
                                                            className={`w-full p-1 border-gray-300 rounded text-sm ${isEdited ? 'border-green-400 bg-green-50 focus:ring-green-500' : 'focus:ring-blue-500'}`}
                                                            value={val}
                                                            onChange={(e) => handleCellChange(p.id, f.key, e.target.value)}
                                                        />
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <div className="flex justify-end gap-2 mt-6 pt-4 border-t">
                    <Button variant="secondary" onClick={onCancel} disabled={isSaving}>{t('participants_page.common.cancel', 'Cancel')}</Button>
                    <Button onClick={handleSave} disabled={isSaving || Object.keys(editedData).length === 0}>
                        {isSaving ? <Spinner size="sm" /> : t('participants_page.bulk_edit.save', 'Save {{count}} Edited Rows', { count: Object.keys(editedData).length })}
                    </Button>
                </div>
            </div>
        </Card>
    );
}

export function ParticipantsView({
    course, participants, onOpen, onOpenReport, onBatchUpdate, onOpenTestFormForParticipant, 
    isCourseActive, canAddParticipant, canAddMonitoring,
    canEditDeleteParticipantActiveCourse, canEditDeleteParticipantInactiveCourse,
    canImportParticipants, canCleanParticipantData, canBulkEditParticipants, canManageCourseBin,
    canManageCertificates, copySourceCourses = []
}) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const currentUserIdentifier = user?.displayName || user?.email || 'Unknown';
    
    // --- PERMISSIONS ---
    // The props, or else the app's resolved profile (hooks/useCurrentProfile.js).
    const profilePerms = useCurrentProfile().permissions || {};
    // Each advanced tool is its own permission (Admin > Manage Role Permissions > Courses).
    const canImport = !!(canImportParticipants || profilePerms.canImportParticipants);
    const canClean = !!(canCleanParticipantData || profilePerms.canCleanParticipantData);
    const canBulkEdit = !!(canBulkEditParticipants || profilePerms.canBulkEditParticipants);
    const finalAdvancedPerm = canImport || canClean || canBulkEdit;
    const finalCertPerm = !!(canManageCertificates || profilePerms.canManageCertificates);
    // Deleted participants and re-add approvals: Deleted courses and participants.
    const finalFederalPerm = !!(canManageCourseBin || profilePerms.canManageCourseBin);

    // --- ONLINE EXERCISES ---
    const [exerciseModalParticipant, setExerciseModalParticipant] = useState(null);
    

    const { mergeIntoCache, removeFromCache, fetchParticipants, federalCoordinators, fetchFederalCoordinators, facilitators, fetchFacilitators, isLoading, healthFacilities, fetchHealthFacilities } = useDataCache();
    const isCacheLoading = isLoading?.federalCoordinators === true || isLoading?.courses === true || isLoading?.facilitators === true;

    // Load HealthFacilities immediately if we are viewing courses that require facility mapping.
    useEffect(() => {
        const requiresFacilities = ['IMNCI', 'EENC', 'EmONC', 'ETAT', 'SSNC', 'Small & Sick Newborn', 'IPC'].includes(course?.course_type);
        if (requiresFacilities && (!healthFacilities || healthFacilities.length === 0)) {
            fetchHealthFacilities();
        }
    }, [course?.course_type, healthFacilities, fetchHealthFacilities]);

    // --- NEW: 3-WAY MERGE FOR PENDING SUBMISSIONS IN BACKGROUND ---
    const [pendingFacSubs, setPendingFacSubs] = useState([]);

    useEffect(() => {
        listPendingFacilitySubmissions().then(setPendingFacSubs).catch(console.error);
    }, []);

    const mergedHealthFacilities = useMemo(() => {
        if (!healthFacilities) return [];
        const norm = (v) => (v === undefined || v === null) ? '' : String(v).trim();
        const facilityMap = new Map();
        
        healthFacilities.forEach(f => facilityMap.set(f.id, { ...f }));

        const sortedSubs = [...(pendingFacSubs || [])].sort((a,b) => (a.submittedAt?.toMillis?.() || 0) - (b.submittedAt?.toMillis?.() || 0));

        sortedSubs.forEach(s => {
            const matchEntry = Array.from(facilityMap.entries()).find(([id, f]) => f['اسم_المؤسسة'] === s['اسم_المؤسسة'] && f['الولاية'] === s['الولاية'] && f['المحلية'] === s['المحلية']);
            
            if (matchEntry) {
                const [id, match] = matchEntry;
                const merged = { ...match };
                
                Object.keys(s).forEach(k => {
                    if (!['_mergedSubmissionIds', 'submissionId', 'submittedAt', 'createdAt', 'lastSnapshotAt', 'updated_by', 'اخر تحديث', 'imnci_staff', 'eenc_staff', 'neonatal_staff', 'critical_staff', 'neonatal_level_of_care'].includes(k)) {
                        if (norm(s[k]) !== norm(match[k]) && s[k] !== undefined) merged[k] = s[k];
                    }
                });

                const STAFF_ARRAY_KEYS = ['imnci_staff', 'eenc_staff', 'neonatal_staff', 'critical_staff'];
                STAFF_ARRAY_KEYS.forEach(staffKey => {
                    let matchStaff = [];
                    try { matchStaff = Array.isArray(match[staffKey]) ? match[staffKey] : JSON.parse(match[staffKey] || '[]'); } catch(e){}
                    if(!Array.isArray(matchStaff)) matchStaff = [];
                    
                    const sStaff = Array.isArray(s[staffKey]) ? s[staffKey] : [];
                    const maxLen = Math.max(matchStaff.length, sStaff.length);
                    const mergedStaff = [];
                    
                    for(let i=0; i<maxLen; i++) {
                        const b = matchStaff[i] || {};
                        const cur = sStaff[i] || {};
                        const mergedMem = { ...b };
                        new Set([...Object.keys(b), ...Object.keys(cur)]).forEach(f => {
                            if(norm(cur[f]) !== norm(b[f]) && cur[f] !== undefined) mergedMem[f] = cur[f];
                        });
                        if(Object.keys(mergedMem).length > 0) mergedStaff.push(mergedMem);
                    }
                    merged[staffKey] = mergedStaff;
                });

                facilityMap.set(id, merged);
            } else {
                facilityMap.set(`pending_${s.submissionId || s.id}`, { ...s, id: `pending_${s.submissionId || s.id}` });
            }
        });

        return Array.from(facilityMap.values());
    }, [healthFacilities, pendingFacSubs]);


    const [activeScreen, setActiveScreen] = useState('list'); 
    const [editingParticipant, setEditingParticipant] = useState(null);
    // "Save and add another": what the next blank form starts with, and a key to give it a fresh start.
    const [formCarryOver, setFormCarryOver] = useState(null);
    const [participantFormKey, setParticipantFormKey] = useState(0);
    const [isProcessing, setIsProcessing] = useState(false);
    const [processingRowId, setProcessingRowId] = useState(null);
    const [toast, setToast] = useState({ show: false, message: '', type: '' });

    // A phone clash with a deleted participant opens the re-add popup.
    const [readdModal, setReaddModal] = useState({ isOpen: false, existing: null, participantData: null, facilityUpdateData: null });
    // 'active' = the participants list, 'deleted' = deleted participants and re-add requests.
    const [listTab, setListTab] = useState('active');
    const [pendingReaddCount, setPendingReaddCount] = useState(0);
    
    const [expandedParticipantId, setExpandedParticipantId] = useState(null);

    const [isBulkEditing, setIsBulkEditing] = useState(false); 
    useLeaveGuard(activeScreen === 'form' || activeScreen === 'migration' || isBulkEditing);
    // The app's round "Add" button (bottom corner) adds a participant while the list is open.
    usePageAddButton(t('participants_page.list.add_participant', 'Add Participant'),
        () => { setEditingParticipant(null); setActiveScreen('form'); },
        !!canAddParticipant && activeScreen === 'list' && listTab === 'active' && !isBulkEditing && !isProcessing);
    
    const [certLangModal, setCertLangModal] = useState({ isOpen: false, actionType: null, data: null });
    const [certActionModal, setCertActionModal] = useState({ isOpen: false, data: null });
    // The course is copied when the designer opens: live updates to the course
    // record would otherwise reset unsaved edits.
    const [certDesign, setCertDesign] = useState(null);

    const [syncPreviewModal, setSyncPreviewModal] = useState({ isOpen: false, facilitiesToUpsert: [], serviceType: '', staffField: '' });
    
    const [localApprovalStatus, setLocalApprovalStatus] = useState(course?.isCertificateApproved);
    const [localCourseData, setLocalCourseData] = useState(course);

    useEffect(() => {
        setLocalCourseData(course);
        setLocalApprovalStatus(course?.isCertificateApproved === true);
    }, [course]);

    const [isRefreshingApproval, setIsRefreshingApproval] = useState(false);

    // Whose certificates are held because their details moved after sign-off.
    const heldCertificates = useMemo(
        () => staleCertificateParticipants(withoutPractice(participants), localCourseData),
        [participants, localCourseData]
    );

    const [groupFilter, setGroupFilter] = useRememberedState(`participants.${course?.id}.group`, []);
    const [jobTitleFilter, setJobTitleFilter] = useRememberedState(`participants.${course?.id}.jobTitle`, []);
    const [facilityFilter, setFacilityFilter] = useRememberedState(`participants.${course?.id}.facility`, []);
    const [localityFilter, setLocalityFilter] = useRememberedState(`participants.${course?.id}.locality`, []);
    const [subTypeFilter, setSubTypeFilter] = useRememberedState(`participants.${course?.id}.subType`, []);

    const [importModalOpen, setImportModalOpen] = useState(false);
    const [copyModalOpen, setCopyModalOpen] = useState(false);
    const [isCleanupModalOpen, setIsCleanupModalOpen] = useState(false);
    const [isBulkChangeModalOpen, setIsBulkChangeModalOpen] = useState(false);
    const [shareModalOpen, setShareModalOpen] = useState(false);
    const [shareTarget, setShareTarget] = useState({ id: '', name: '' });
    const [sharePageModalOpen, setSharePageModalOpen] = useState(false); 
    const [emailModalOpen, setEmailModalOpen] = useState(false);
    const [emailTargets, setEmailTargets] = useState([]);
    const [isBulkEmail, setIsBulkEmail] = useState(false);

    const [isAdvancedActionsModalOpen, setIsAdvancedActionsModalOpen] = useState(false);
    const [isCertManagementModalOpen, setIsCertManagementModalOpen] = useState(false);

    useEffect(() => { 
        fetchFederalCoordinators(); 
        fetchFacilitators(); 
    }, [fetchFederalCoordinators, fetchFacilitators]);

    useEffect(() => {
        if (course?.id && fetchParticipants) {
            fetchParticipants(true);
        }
    }, [course?.id, fetchParticipants]);

    useEffect(() => {
        if (!course?.id) return;
        const courseRef = doc(db, 'courses', course.id);
        const unsubscribe = onSnapshot(courseRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                setLocalApprovalStatus(data.isCertificateApproved === true);
                setLocalCourseData({ id: docSnap.id, ...data }); 
            }
        });
        return () => unsubscribe();
    }, [course?.id]);

    const syncCourseCoverageSnapshot = async (updatedParticipantsList) => {
        if (!course?.coverageSnapshot || course.course_type !== 'IMNCI') return;

        const newPhcMap = new Map();
        updatedParticipantsList.forEach(p => {
            if (p.introduced_imci_to_facility) {
                let isHospital = false;
                const matchedFacility = mergedHealthFacilities?.find(f => f['مستشفى'] === p.center_name && f['المحلية'] === p.locality && f['الولاية'] === p.state);
                
                if (matchedFacility && matchedFacility['نوع_المؤسسةالصحية']) {
                    isHospital = ['مستشفى', 'مستشفى ريفي'].includes(matchedFacility['نوع_المؤسسةالصحية']);
                } else if (typeof p.center_name === 'string') {
                    isHospital = p.center_name.includes('مستشفى') || p.center_name.toLowerCase().includes('hospital');
                }

                if (!isHospital) {
                    newPhcMap.set(`${p.state}-${p.locality}-${p.center_name}`, true);
                }
            }
        });

        const uniqueNewPhcKeys = Array.from(newPhcMap.keys());
        const updatedSnapshot = JSON.parse(JSON.stringify(course.coverageSnapshot));
        let hasChanges = false;

        updatedSnapshot.localityCoverage?.forEach(l => {
            const count = uniqueNewPhcKeys.filter(key => key.includes(`-${l.name}-`)).length;
            if (l.newPhc !== count) {
                l.newPhc = count;
                l.covAfter = l.totalPhc > 0 ? ((l.phcWithImnciBefore + l.newPhc) / l.totalPhc) * 100 : 0;
                l.increase = l.covAfter - l.covBefore;
                hasChanges = true;
            }
        });

        updatedSnapshot.stateCoverage?.forEach(s => {
            const count = uniqueNewPhcKeys.filter(key => key.startsWith(`${s.name}-`)).length;
            if (s.newPhc !== count) {
                s.newPhc = count;
                s.covAfter = s.totalPhc > 0 ? ((s.phcWithImnciBefore + s.newPhc) / s.totalPhc) * 100 : 0;
                s.increase = s.covAfter - s.covBefore;
                hasChanges = true;
            }
        });

        if (hasChanges) {
            try {
                await updateDoc(doc(db, 'courses', course.id), { coverageSnapshot: updatedSnapshot });
            } catch (error) {
                console.error("Failed to sync coverage snapshot:", error);
            }
        }
    };

    const handlePrepareSyncPreview = () => {
        if (!participants || participants.length === 0) {
            setToast({ show: true, message: t('participants_page.sync.no_participants', 'No participants to sync.'), type: 'info' });
            return;
        }

        const facilityUpdatesMap = new Map();
        const courseType = course.course_type;

        const staffField = courseType === 'ETAT' ? 'critical_staff' : 
                           (courseType === 'SSNC' || courseType === 'Small & Sick Newborn' || courseType === 'IPC') ? 'neonatal_staff' : 
                           (courseType === 'EENC' || courseType === 'EmONC') ? 'eenc_staff' : 
                           'imnci_staff';

        const validParticipants = withoutPractice(participants).filter(p => p.facilityId || p.center_name);

        validParticipants.forEach(p => {
            const facilityKey = p.facilityId || `${p.state}-${p.locality}-${p.center_name}`;
            let existingPayload = facilityUpdatesMap.get(facilityKey);
            
            if (!existingPayload) {
                const existingFacility = mergedHealthFacilities?.find(f => 
                    (p.facilityId && f.id === p.facilityId) || 
                    (!p.facilityId && f['اسم_المؤسسة'] === p.center_name && f['المحلية'] === p.locality && f['الولاية'] === p.state)
                );

                existingPayload = existingFacility ? { ...existingFacility } : {
                    id: p.facilityId || undefined,
                    'اسم_المؤسسة': p.center_name,
                    'الولاية': p.state,
                    'المحلية': p.locality,
                    'هل_المؤسسة_تعمل': 'Yes'
                };
            }

            let staffList = [];
            try {
                staffList = existingPayload[staffField] ? (typeof existingPayload[staffField] === 'string' ? JSON.parse(existingPayload[staffField]) : JSON.parse(JSON.stringify(existingPayload[staffField]))) : [];
                if (!Array.isArray(staffList)) staffList = [];
            } catch (e) { staffList = []; }

            const staffMemberData = {
                name: p.name,
                job_title: p.job_title || '',
                is_trained: 'Yes', 
                training_date: p.last_imci_training || p.last_eenc_training || p.last_etat_training || course.start_date || '',
                phone: p.phone || ''
            };

            const existingIndex = staffList.findIndex(s => s.name === staffMemberData.name || (s.phone && s.phone === staffMemberData.phone));
            if (existingIndex > -1) {
                staffList[existingIndex] = { ...staffList[existingIndex], ...staffMemberData };
            } else {
                staffList.push(staffMemberData);
            }

            existingPayload[staffField] = staffList;

            if (courseType === 'IMNCI') existingPayload['وجود_العلاج_المتكامل_لامراض_الطفولة'] = 'Yes';
            if (courseType === 'EENC' || courseType === 'EmONC') existingPayload['eenc_provides_essential_care'] = 'Yes';
            if (courseType === 'ETAT') existingPayload['etat_has_service'] = 'Yes';
            if (courseType === 'SSNC' || courseType === 'Small & Sick Newborn' || courseType === 'IPC') existingPayload['neonatal_level_secondary'] = 'Yes';

            facilityUpdatesMap.set(facilityKey, existingPayload);
        });

        const facilitiesToUpsert = Array.from(facilityUpdatesMap.values());
        if (facilitiesToUpsert.length === 0) {
            setToast({ show: true, message: t('participants_page.sync.no_facilities', 'No valid facilities found to sync.'), type: 'info' });
            return;
        }

        setSyncPreviewModal({
            isOpen: true,
            facilitiesToUpsert,
            serviceType: courseType,
            staffField
        });
        setIsAdvancedActionsModalOpen(false);
    };

    const handleConfirmSyncToFirebase = async () => {
        setIsProcessing(true);
        try {
            const promises = syncPreviewModal.facilitiesToUpsert.map(fac => saveFacilitySnapshot(fac));
            await Promise.all(promises);

            await fetchParticipants(navigator.onLine);
            if (typeof fetchHealthFacilities === 'function') await fetchHealthFacilities(true);
            if (onBatchUpdate) onBatchUpdate();

            setToast({ show: true, message: t('participants_page.sync.success', 'Successfully synchronized and updated {{count}} registry records!', { count: syncPreviewModal.facilitiesToUpsert.length }), type: 'success' });
            setSyncPreviewModal({ isOpen: false, facilitiesToUpsert: [], serviceType: '', staffField: '' });
        } catch (error) {
            setToast({ show: true, message: t('participants_page.sync.failed', 'Sync failed: {{error}}', { error: error.message }), type: 'error' });
        } finally {
            setIsProcessing(false);
        }
    };


    const federalProgramManagerName = useMemo(() => {
        if (!federalCoordinators || federalCoordinators.length === 0) return "Federal Program Manager"; 
        const manager = federalCoordinators.find(c => c.role === 'مدير البرنامج');
        return manager ? manager.name : "Federal Program Manager"; 
    }, [federalCoordinators]);

    const uniqueGroups = useMemo(() => [...new Set((participants || []).map(p => p.group).filter(Boolean))].sort(), [participants]);
    const uniqueJobTitles = useMemo(() => [...new Set((participants || []).map(p => p.job_title).filter(Boolean))].sort(), [participants]);
    const uniqueFacilities = useMemo(() => [...new Set((participants || []).map(p => p.center_name).filter(Boolean))].sort(), [participants]);
    const uniqueLocalities = useMemo(() => [...new Set((participants || []).map(p => p.locality).filter(Boolean))].sort(), [participants]);
    const uniqueSubTypes = useMemo(() => [...new Set((participants || []).map(p => p.imci_sub_type || course.facilitatorAssignments?.find(a => a.group === p.group)?.imci_sub_type).filter(Boolean))].sort(), [participants, course.facilitatorAssignments]);

    const filtered = useMemo(() => {
        return (participants || []).filter(p => {
            const matchGroup = groupFilter.length === 0 || groupFilter.includes(p.group);
            const matchJob = jobTitleFilter.length === 0 || jobTitleFilter.includes(p.job_title);
            const matchFacility = facilityFilter.length === 0 || facilityFilter.includes(p.center_name);
            const matchLocality = localityFilter.length === 0 || localityFilter.includes(p.locality);
            const pSubType = p.imci_sub_type || course.facilitatorAssignments?.find(a => a.group === p.group)?.imci_sub_type;
            const matchSubType = subTypeFilter.length === 0 || subTypeFilter.includes(pSubType);
            return matchGroup && matchJob && matchFacility && matchLocality && matchSubType;
        });
    }, [participants, groupFilter, jobTitleFilter, facilityFilter, localityFilter, subTypeFilter, course.facilitatorAssignments]);
    // The real participants among those shown: facilitators' practice entries
    // are listed (so they can try every form) but get no certificate or email.
    const certificatePool = useMemo(() => withoutPractice(filtered), [filtered]);
    const realParticipantCount = useMemo(() => withoutPractice(participants || []).length, [participants]);

    const toggleExpandParticipant = (id) => {
        setExpandedParticipantId(prev => (prev === id ? null : id));
    };

    const handleDeleteParticipant = async (participantId) => {
        if (!canEditDeleteParticipantActiveCourse && !canEditDeleteParticipantInactiveCourse) return;
        if (await confirmDialog(t('participants_page.delete.confirm', 'Are you sure you want to delete this participant and all their data?'))) {
            setProcessingRowId(participantId);
            setIsProcessing(true);
            try {
                await deleteParticipant(participantId, currentUserIdentifier);
                
                const updatedParticipantsList = participants.filter(p => p.id !== participantId);
                await syncCourseCoverageSnapshot(updatedParticipantsList);

                await fetchParticipants(navigator.onLine);
                if (onBatchUpdate) onBatchUpdate();
                setToast({ show: true, message: t('participants_page.delete.success', 'Participant deleted successfully.'), type: 'success' });
            } catch (error) {
                await alertDialog(t('participants_page.delete.failed_msg', 'The participant was not deleted: {{error}}', { error: error.message }), { title: t('participants_page.delete.failed_title', 'Could not delete participant') });
            } finally {
                setProcessingRowId(null);
                setIsProcessing(false);
            }
        }
    };

    const refreshPendingReaddCount = useCallback(async () => {
        if (!finalFederalPerm || !course?.id || !navigator.onLine) return;
        try {
            const reqs = await listParticipantReaddRequests(course.id, 'pending');
            setPendingReaddCount(reqs.length);
        } catch (e) { console.warn('Could not count re-add requests', e); }
    }, [finalFederalPerm, course?.id]);

    useEffect(() => { refreshPendingReaddCount(); }, [refreshPendingReaddCount]);

    // Hard deletes and approvals change the participants cache by id only, so
    // the rest of the cache is left as it is (no full re-download).
    const applyParticipantCacheChange = async ({ removed = {}, added = null } = {}) => {
        if (removeFromCache) {
            for (const [key, ids] of Object.entries(removed)) await removeFromCache(key, ids);
        }
        if (added && mergeIntoCache) await mergeIntoCache('participants', added);
        if (onBatchUpdate) onBatchUpdate();
    };

    const handleSubmitReadd = async ({ reason, note }) => {
        const { existing, participantData, facilityUpdateData } = readdModal;
        const requestId = await requestParticipantReadd({
            course, existing, participantData, reason, note, requestedBy: currentUserIdentifier,
        });

        if (finalFederalPerm) {
            const { removed, participant } = await approveParticipantReadd({ id: requestId }, currentUserIdentifier);
            if (facilityUpdateData) await submitFacilityDataForApproval(facilityUpdateData, currentUserIdentifier);
            await applyParticipantCacheChange({ removed, added: participant });
            setToast({ show: true, message: t('participants_page.readd.added_again', '{{name}} was added again.', { name: participant.name || t('participants_page.readd.participant_fallback', 'Participant') }), type: 'success' });
        } else {
            setToast({ show: true, message: t('participants_page.readd.request_sent', 'Request sent. The participant will be added once a federal manager approves it.'), type: 'success' });
        }
        setReaddModal({ isOpen: false, existing: null, participantData: null, facilityUpdateData: null });
        setActiveScreen('list');
    };

    const handleSaveParticipant = async (participantData, facilityUpdateData, _oldFacilityUpdate, opts = {}) => {
        setIsProcessing(true);
        try {
            const fullPayload = { 
                ...participantData, 
                id: editingParticipant?.id, 
                courseId: course.id,
                updatedBy: currentUserIdentifier,
                ...(editingParticipant?.id ? {} : { createdBy: currentUserIdentifier })
            };
            const savedParticipant = await saveParticipantAndSubmitFacilityUpdate(fullPayload, facilityUpdateData, currentUserIdentifier);
            
            const updatedParticipantsList = [...(participants || []).filter(p => p.id !== (editingParticipant?.id || savedParticipant.id)), fullPayload];
            await syncCourseCoverageSnapshot(updatedParticipantsList);

            await fetchParticipants(navigator.onLine);
            if (onBatchUpdate) onBatchUpdate();
            if (opts.addAnother && !editingParticipant?.id) {
                // Same group, place and facility; a fresh form for the next person.
                setFormCarryOver({
                    group: participantData.group, state: participantData.state, locality: participantData.locality,
                    facilityId: participantData.facilityId || null, center_name: participantData.center_name || '',
                    program: participantData.program || '',
                });
                setEditingParticipant(null);
                setParticipantFormKey(k => k + 1);
                window.scrollTo({ top: 0, behavior: 'smooth' });
                setToast({ show: true, message: t('participants_page.save.saved_next', '{{name}} saved. Add the next participant.', { name: participantData.name }), type: 'success' });
                return;
            }
            setFormCarryOver(null);
            setActiveScreen('list');
            setToast({ show: true, message: facilityUpdateData ? t('participants_page.save.with_facility', 'Participant saved and facility update submitted.') : t('participants_page.save.success', 'Participant saved successfully.'), type: 'success' });
        } catch (error) {
            if (error?.code === 'DUPLICATE_PHONE' && error.canRequestReadd) {
                setReaddModal({
                    isOpen: true,
                    existing: error.existing,
                    participantData: { ...participantData, courseId: course.id, createdBy: currentUserIdentifier, updatedBy: currentUserIdentifier },
                    facilityUpdateData,
                });
            } else {
                await alertDialog(error?.message || t('participants_page.save.failed_msg', 'The participant could not be saved.'), { title: t('participants_page.save.failed_title', 'Could not save participant') });
            }
        } finally {
            setIsProcessing(false);
        }
    };

    const handleAdvancedSave = async (participantsData, facilitiesData) => {
        if ((!participantsData || participantsData.length === 0) && (!facilitiesData || facilitiesData.length === 0)) return;
        setIsProcessing(true);
        try {
            if (participantsData && participantsData.length > 0) {
                const annotatedData = participantsData.map(p => ({
                    ...p,
                    updatedBy: currentUserIdentifier,
                    ...(!p.id && !p.createdBy ? { createdBy: currentUserIdentifier } : {})
                }));

                if (facilitiesData && facilitiesData.length > 0) {
                    await importParticipants(annotatedData);
                    await Promise.all(facilitiesData.map(f => saveFacilitySnapshot(f)));
                } else {
                    await importParticipants(annotatedData);
                }
            } else if (facilitiesData && facilitiesData.length > 0) {
                await Promise.all(facilitiesData.map(f => saveFacilitySnapshot(f)));
            }

            await fetchParticipants(navigator.onLine);
            if (onBatchUpdate) onBatchUpdate();
            setToast({ show: true, message: t('participants_page.advanced.success', 'Data updated successfully.'), type: 'success' });
        } catch (err) {
            console.error("Advanced save failed", err);
            alertDialog(t('participants_page.advanced.failed_msg', 'The changes were not saved.\n\n{{error}}', { error: err.message }), { title: t('participants_page.advanced.failed_title', 'Could not save participants') });
        } finally {
            setIsProcessing(false);
        }
    };

    const handleImportParticipants = async ({ participantsToImport, facilitiesToUpsert }, setLocalToast = true) => {
        setIsProcessing(true);
        try {
            const participantsWithCourseId = participantsToImport.map(p => ({ 
                ...p, 
                courseId: course.id,
                updatedBy: currentUserIdentifier,
                ...(!p.id && !p.createdBy ? { createdBy: currentUserIdentifier } : {})
            }));
            await importParticipants(participantsWithCourseId);
            
            if (facilitiesToUpsert && facilitiesToUpsert.length > 0) {
                await Promise.all(facilitiesToUpsert.map(f => saveFacilitySnapshot(f)));
            }

            const newParticipantsList = [...(participants || []), ...participantsWithCourseId];
            await syncCourseCoverageSnapshot(newParticipantsList);

            await fetchParticipants(navigator.onLine);
            if (onBatchUpdate) onBatchUpdate();
            if (setLocalToast) setToast({ show: true, message: t('participants_page.import.success_participants', 'Successfully imported {{count}} participants.', { count: participantsToImport.length }), type: 'success' });
        } finally {
            // Errors reach the import modal, which shows them in a popup.
            setIsProcessing(false);
        }
    };

    const handleExecuteBulkMigration = async (mappings) => {
        if (!mappings || mappings.length === 0) {
            setToast({ show: true, message: t('participants_page.migrate.none_provided', 'No mappings were provided.'), type: 'info' });
            return;
        }
        setIsProcessing(true);
        try {
            const result = await bulkMigrateFromMappings(mappings, { dryRun: false });
            await fetchParticipants(navigator.onLine);
            if (onBatchUpdate) onBatchUpdate();
            setActiveScreen('list');
            
            let summaryMessage = t('participants_page.migrate.summary_submitted', '{{count}} participants submitted for migration.', { count: result.submitted });
            if (result.errors > 0) summaryMessage += t('participants_page.migrate.summary_failed', ' {{count}} failed.', { count: result.errors });
            if (result.skipped > 0) summaryMessage += t('participants_page.migrate.summary_skipped', ' {{count}} skipped.', { count: result.skipped });
            setToast({ show: true, message: summaryMessage, type: result.errors > 0 ? 'warning' : 'success' });
        } catch (error) {
            setToast({ show: true, message: t('participants_page.migrate.failed', 'Migration failed: {{error}}', { error: error.message }), type: 'error' });
        } finally {
            setIsProcessing(false);
        }
    };

    const handleRefreshApproval = async () => {
        if (!course.id) return;
        setIsRefreshingApproval(true);
        try {
            const courseRef = doc(db, 'courses', course.id); 
            const snapshot = await getDoc(courseRef);
            if (snapshot.exists()) {
                const data = snapshot.data();
                setLocalApprovalStatus(data.isCertificateApproved === true);
                setLocalCourseData({ id: snapshot.id, ...data }); 
                setToast({ show: true, message: data.isCertificateApproved ? t('participants_page.approval.approved', 'Status updated! Certificates are approved.') : t('participants_page.approval.pending', 'Status refreshed. Still pending.'), type: data.isCertificateApproved ? 'success' : 'info' });
            }
        } catch (error) {
            setToast({ show: true, message: t('participants_page.approval.refresh_failed', 'Failed to refresh status.'), type: 'error' });
        } finally {
            setIsRefreshingApproval(false);
        }
    };

    // HANDED OFF, NOT AWAITED.
    //
    // Generating a certificate takes about a second, a group of forty takes a
    // minute, and this used to run inside this component with the progress in a
    // modal belonging to it — so leaving the participants screen took the
    // progress indicator away and there was no way to tell whether the download
    // was still going. The work now runs in the module-level queue in
    // CertificateGenerator, and the banner App.jsx mounts reports on it from
    // wherever you happen to be.
    const handleGenerateSingleCert = (p, participantSubCourse, language) => {
        // Approval was given for a name and a sub-course. Once either changes,
        // what this would print is not what anybody signed.
        if (certificateApprovalState(p, localCourseData).state === 'stale') {
            setToast({
                show: true, type: 'error',
                message: t('participants_page.cert.stale_single', "{{name}}'s details changed after this course was approved. The Federal Program Manager must approve this certificate again.", { name: p.name })
            });
            return;
        }
        if (certificateApprovalState(p, localCourseData, language).state === 'pending') {
            setToast({
                show: true, type: 'error',
                message: t('participants_page.cert.not_in_scope', "This certificate is not approved in this language or for this participant's sub-course yet.")
            });
            return;
        }

        startCertificateDownload({
            kind: 'single',
            course: localCourseData,
            participant: p,
            participantSubCourse,
            language,
            managerName: federalProgramManagerName,
            facilitators,
            coordinators: federalCoordinators,
        });
        setToast({ show: true, message: t('participants_page.cert.preparing_single', 'Preparing the certificate — you can carry on working.'), type: 'info' });
    };

    const handleBulkCertificateDownload = async (language) => {
        // Facilitators' practice entries never get a certificate.
        const filtered = certificatePool;
        if (filtered.length === 0) {
            setToast({ show: true, message: t('participants_page.cert.no_bulk', 'No participants available for bulk certificate download.'), type: 'warning' });
            return;
        }

        // Anyone altered since approval is left out of the batch rather than
        // stopping it: the rest of the course was signed off against details
        // that have not moved, and holding all of them back over one correction
        // would be worse than printing the ones that are still good.
        const held = staleCertificateParticipants(filtered, localCourseData);
        // Approved for other sub-courses or the other language only: left out.
        const outOfScope = filtered.filter((p) => !held.some((h) => h.id === p.id)
            && certificateApprovalState(p, localCourseData, language).state === 'pending');
        const printable = filtered.filter((p) => !held.some((h) => h.id === p.id) && !outOfScope.some((o) => o.id === p.id));

        if (printable.length === 0 && outOfScope.length > 0) {
            setToast({
                show: true, type: 'error',
                message: t('participants_page.cert.none_in_scope', 'None of these certificates are approved in this language or sub-course yet.')
            });
            return;
        }

        if (outOfScope.length > 0 && !await confirmDialog(
            t('participants_page.cert.out_of_scope_confirm', '{{count}} certificate(s) are not approved in this language or for their sub-course yet and will be left out. Download the other {{remaining}}?', { count: outOfScope.length, remaining: printable.length })
        )) return;

        if (printable.length === 0) {
            setToast({
                show: true, type: 'error',
                message: t('participants_page.cert.all_held', 'Every certificate in this selection is waiting to be approved again.')
            });
            return;
        }

        const heldList = held.slice(0, 10).map((h) => `\u2022 ${h.name}`).join('\n');
        const heldMore = held.length > 10 ? t('participants_page.cert.and_more', '\n\u2026 and {{count}} more', { count: held.length - 10 }) : '';

        if (held.length > 0 && !await confirmDialog(
            t('participants_page.cert.held_confirm', "{{count}} certificate(s) will be left out because those participants' details changed after the course was approved:\n\n{{list}}\n\nDownload the remaining {{remaining}}?", { count: held.length, list: heldList + heldMore, remaining: printable.length })
        )) return;

        // Same hand-off as the single download: the queue owns it from here, so
        // the batch keeps going while you look at something else.
        startCertificateDownload({
            kind: 'bulk',
            course: localCourseData,
            participants: printable,
            language,
            managerName: federalProgramManagerName,
            facilitators,
            coordinators: federalCoordinators,
        });
        setToast({
            show: true, type: 'info',
            message: t('participants_page.cert.preparing_bulk', 'Preparing {{count}} certificates — you can carry on working.', { count: printable.length })
        });
    };

    const handleShareClick = (p) => {
        setShareTarget({ id: p.id, name: p.name });
        setShareModalOpen(true);
    };

    const handleShareCoursePublicPage = () => {
        setSharePageModalOpen(true);
    };

    const handleOpenSingleEmail = (p) => {
        setEmailTargets([p]);
        setIsBulkEmail(false);
        setEmailModalOpen(true);
    };

    const handleOpenBulkEmail = () => {
        setEmailTargets(certificatePool);
        setIsBulkEmail(true);
        setEmailModalOpen(true);
    };

    if (activeScreen === 'form') {
        return (
            <>
                <ReaddRequestModal
                    isOpen={readdModal.isOpen}
                    onClose={() => setReaddModal({ isOpen: false, existing: null, participantData: null, facilityUpdateData: null })}
                    existing={readdModal.existing}
                    participantData={readdModal.participantData}
                    canApproveDirectly={finalFederalPerm}
                    onSubmit={handleSubmitReadd}
                />
                <ParticipantForm 
                    key={participantFormKey}
                    course={course} 
                    initialData={editingParticipant} 
                    carryOver={editingParticipant ? null : formCarryOver}
                    existingParticipants={participants || []}
                    onCancel={() => leaveForm(() => setActiveScreen('list'))} 
                    onSave={handleSaveParticipant} 
                />
            </>
        );
    }

    if (activeScreen === 'migration' && canBulkEdit) {
        return (
            <ParticipantMigrationMappingView 
                course={course} 
                participants={participants} 
                onCancel={() => leaveForm(() => setActiveScreen('list'))} 
                onSave={handleExecuteBulkMigration} 
                setToast={setToast} 
            />
        );
    }

    if (isBulkEditing) {
        return (
            <BulkEditParticipantsView
                participants={filtered}
                course={course}
                onCancel={() => leaveForm(() => setIsBulkEditing(false))}
                onSave={async (pData, fData) => {
                    await handleAdvancedSave(pData, fData);
                    const updatedParticipantsList = participants.map(orig => pData.find(u => u.id === orig.id) || orig);
                    await syncCourseCoverageSnapshot(updatedParticipantsList);

                    setToast({ show: true, message: t('participants_page.bulk_edit.success', 'Bulk edit saved successfully!'), type: 'success' });
                    setIsBulkEditing(false);
                }}
            />
        );
    }

    const centerNameLabel = (course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives') ? 'Village Name' : (course.course_type === 'Program Management' ? 'Department' : 'Facility Name');

    return (
        <Card>
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: '' })} />}

            <CertificateLanguageModal 
                isOpen={certLangModal.isOpen}
                onClose={() => setCertLangModal({ isOpen: false, actionType: null, data: null })}
                onConfirm={(lang) => {
                    const { actionType, data } = certLangModal;
                    setCertLangModal({ isOpen: false, actionType: null, data: null });
                    if (actionType === 'single') handleGenerateSingleCert(data.p, data.participantSubCourse, lang);
                    else if (actionType === 'bulk') handleBulkCertificateDownload(lang);
                }}
                title={
                    certLangModal.actionType === 'single' ? t('participants_page.cert.download_title', 'Download Certificate') :
                    t('participants_page.cert.download_bulk_title', 'Download Bulk Certificates')
                }
            />
            
            
            <ParticipantCertificateActionModal
                isOpen={certActionModal.isOpen}
                onClose={() => setCertActionModal({ isOpen: false, data: null })}
                participant={certActionModal.data?.p}
                onDownload={() => setCertLangModal({ isOpen: true, actionType: 'single', data: certActionModal.data })}
                onEmail={() => handleOpenSingleEmail(certActionModal.data?.p)}
                onShare={() => handleShareClick(certActionModal.data?.p)}
                onCustomize={() => setCertDesign({ course: localCourseData, participantId: certActionModal.data?.p?.id })}
            />

            {certDesign?.participantId && (
                <CertificateDesigner
                    course={certDesign.course}
                    initialParticipantIds={[certDesign.participantId]}
                    federalProgramManagerName={federalProgramManagerName}
                    onBack={() => setCertDesign(null)}
                />
            )}

            <ParticipantExercisesModal
                isOpen={!!exerciseModalParticipant}
                onClose={() => setExerciseModalParticipant(null)}
                course={course}
                participant={exerciseModalParticipant}
            />

            <ExcelImportModal
                isOpen={importModalOpen}
                onClose={() => setImportModalOpen(false)}
                onImport={handleImportParticipants}
                course={course}
                participants={participants} 
                facilitiesList={mergedHealthFacilities}
                setToast={setToast}
            />

            <CopyParticipantsModal
                isOpen={copyModalOpen}
                onClose={() => setCopyModalOpen(false)}
                course={course}
                courses={copySourceCourses}
                onCopy={async (copies) => {
                    await handleImportParticipants({ participantsToImport: copies }, false);
                    setToast({ show: true, message: t('participants_page.copy.done', 'Participants copied: {{count}}', { count: copies.length }), type: 'success' });
                }}
            />

            <ParticipantDataCleanupModal
                isOpen={isCleanupModalOpen}
                onClose={() => setIsCleanupModalOpen(false)}
                participants={participants} 
                facilitiesList={mergedHealthFacilities}
                onSave={handleAdvancedSave}
                courseType={course.course_type}
                setToast={setToast}
            />

            <BulkChangeModal
                isOpen={isBulkChangeModalOpen}
                onClose={() => setIsBulkChangeModalOpen(false)}
                participants={participants} 
                facilitiesList={mergedHealthFacilities}
                onSave={handleAdvancedSave}
                courseType={course.course_type}
                setToast={setToast}
            />
            
            <ShareCertificateModal isOpen={shareModalOpen} onClose={() => setShareModalOpen(false)} participantName={shareTarget.name} participantId={shareTarget.id} />
            <ShareCoursePageModal isOpen={sharePageModalOpen} onClose={() => setSharePageModalOpen(false)} courseId={course.id} courseName={course.course_type} />
            <EmailCertificateModal isOpen={emailModalOpen} onClose={() => setEmailModalOpen(false)} participants={emailTargets} isBulk={isBulkEmail} setToast={setToast} course={localCourseData} managerName={federalProgramManagerName} facilitators={facilitators} coordinators={federalCoordinators} />

            <Modal 
                isOpen={syncPreviewModal.isOpen} 
                onClose={() => !isProcessing && setSyncPreviewModal(prev => ({ ...prev, isOpen: false }))} 
                title={t('participants_page.sync.title', 'Confirm Synchronization to Central Registry')}
                size="lg"
            >
                <div className="p-4 space-y-4">
                    <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl flex items-start gap-3 text-sm text-blue-900 shadow-sm">
                        <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-blue-600" />
                        <div>
                            <strong className="block mb-1 text-base">{t('participants_page.sync.updating', 'You are updating {{count}} facility records.', { count: syncPreviewModal.facilitiesToUpsert.length })}</strong>
                            {t('participants_page.sync.explain', 'This action enlists registered participants directly into their designated rosters and turns on the service activation keys for each facility.')}
                        </div>
                    </div>
                    
                    <div className="border border-gray-200 rounded-xl bg-gray-50 p-4 text-sm text-gray-700 shadow-inner flex flex-col sm:flex-row gap-4 justify-between items-center">
                        <div className="flex items-center gap-2">
                            <span className="font-semibold">{t('participants_page.sync.service_type', 'Service Type:')}</span> 
                            <span className="bg-sky-100 text-sky-800 px-3 py-1 rounded-full font-bold shadow-sm">{syncPreviewModal.serviceType}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="font-semibold">{t('participants_page.sync.db_array', 'Database Array:')}</span> 
                            <code className="bg-white border border-gray-200 text-gray-800 px-2 py-1 rounded-md shadow-sm">{syncPreviewModal.staffField}</code>
                        </div>
                    </div>

                    <h4 className="font-bold text-gray-800 border-b border-gray-200 pb-2 mt-2">{t('participants_page.sync.breakdown', 'Targeted Deliveries Breakdown')}</h4>
                    <div className="max-h-60 overflow-y-auto space-y-3 p-2">
                        {syncPreviewModal.facilitiesToUpsert.map((fac, idx) => (
                            <div key={idx} className="border border-gray-100 bg-white rounded-xl p-3 shadow-sm hover:shadow transition-shadow">
                                <div className="font-bold text-gray-900 flex items-center gap-2 mb-2">
                                    <Building2 className="w-4 h-4 text-gray-400" />
                                    {fac['اسم_المؤسسة']} 
                                    <span className="text-xs text-gray-500 font-medium ms-auto bg-gray-100 px-2 py-0.5 rounded-full">
                                        {fac['الولاية']} / {fac['المحلية']}
                                    </span>
                                </div>
                                <div className="text-gray-700 text-xs pl-6">
                                    <div className="flex items-center gap-1.5 mb-1.5 text-green-700 font-medium">
                                        <CheckCircle className="w-3.5 h-3.5" /> {t('participants_page.sync.status_active', "Service status flagged to 'Active'")}
                                    </div>
                                    <div className="font-semibold flex items-center gap-1.5 mb-1.5 text-indigo-700">
                                        <Users className="w-3.5 h-3.5" /> {t('participants_page.sync.personnel', 'Personnel enlisting ({{count}}):', { count: fac[syncPreviewModal.staffField]?.length || 0 })}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {fac[syncPreviewModal.staffField]?.map((staff, sIdx) => (
                                            <span key={sIdx} className="bg-gray-50 text-gray-800 px-2 py-1 rounded-md border border-gray-200">
                                                {staff.name} <span className="text-gray-500">({staff.job_title || t('participants_page.sync.no_title', 'No Title')})</span>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                        <Button variant="secondary" onClick={() => setSyncPreviewModal(prev => ({ ...prev, isOpen: false }))} disabled={isProcessing}>
                            {t('participants_page.common.cancel', 'Cancel')}
                        </Button>
                        <Button variant="primary" onClick={handleConfirmSyncToFirebase} disabled={isProcessing}>
                            {isProcessing ? <Spinner size="sm" /> : t('participants_page.sync.confirm', 'Confirm & Push to Firebase')}
                        </Button>
                    </div>
                </div>
            </Modal>

            <Modal isOpen={isAdvancedActionsModalOpen} onClose={() => setIsAdvancedActionsModalOpen(false)} title={t('participants_page.advanced.title', 'Advanced User Actions')}>
                <div className="p-4 flex flex-col gap-3">
                    <p className="text-sm text-gray-600 mb-2">{t('participants_page.advanced.intro', "Select an advanced action to perform on this course's data.")}</p>
                    {finalAdvancedPerm && (
                        <>
                            {canImport && <Button variant="secondary" className="w-full justify-start" onClick={() => { setIsAdvancedActionsModalOpen(false); setImportModalOpen(true); }} disabled={isProcessing}>
                                {t('participants_page.advanced.import_excel', 'Import from Excel')}
                            </Button>}
                            {canImport && <Button variant="secondary" className="w-full justify-start" onClick={() => { setIsAdvancedActionsModalOpen(false); setCopyModalOpen(true); }} disabled={isProcessing}>
                                {t('participants_page.copy.title', 'Copy participants from another course')}
                            </Button>}
                            {canClean && <Button variant="secondary" className="w-full justify-start" onClick={() => { setIsAdvancedActionsModalOpen(false); setIsCleanupModalOpen(true); }} disabled={isProcessing}>
                                {t('participants_page.advanced.clean', 'Clean Data')}
                            </Button>}
                            {canBulkEdit && (<>
                            <Button variant="secondary" className="w-full justify-start" onClick={() => { setIsAdvancedActionsModalOpen(false); setIsBulkChangeModalOpen(true); }} disabled={isProcessing}>
                                {t('participants_page.advanced.bulk_change', 'Bulk Change')}
                            </Button>
                            <Button variant="secondary" className="w-full justify-start" onClick={() => { setIsAdvancedActionsModalOpen(false); setIsBulkEditing(true); }} disabled={isProcessing}>
                                {t('participants_page.advanced.bulk_edit', 'Bulk Edit Table')}
                            </Button>
                            <Button variant="secondary" className="w-full justify-start" onClick={() => { setIsAdvancedActionsModalOpen(false); setActiveScreen('migration'); }} disabled={!participants || participants.length === 0 || isProcessing}>
                                {t('participants_page.advanced.bulk_migrate', 'Bulk Migrate to Facilities')}
                            </Button>
                            <Button variant="primary" className="w-full justify-start" onClick={handlePrepareSyncPreview} disabled={!participants || participants.length === 0 || isProcessing}>
                                <RefreshCw className="w-4 h-4 me-2" /> 
                                {t('participants_page.advanced.sync_all', 'Sync All Participants to Facilities')}
                            </Button>
                            </>)}
                        </>
                    )}
                </div>
            </Modal>

            <Modal isOpen={isCertManagementModalOpen} onClose={() => setIsCertManagementModalOpen(false)} title={t('participants_page.cert_mgmt.download_title', 'Download Certificates')}>
                <div className="p-4 flex flex-col gap-3">

                    {/* Said here rather than discovered at the download: the
                        facilitator can see which names are held and get them
                        corrected or re-approved before handing anything out. */}
                    {localApprovalStatus && heldCertificates.length > 0 && (
                        <div className="p-3 bg-amber-50 border border-amber-300 rounded text-sm space-y-2">
                            <div className="flex items-center gap-2 text-amber-900 font-semibold">
                                <Lock className="w-4 h-4 shrink-0" />
                                {t('participants_page.cert_mgmt.held_count', '{{count}} certificate(s) need re-approval', { count: heldCertificates.length })}
                            </div>
                            <p className="text-amber-800 text-xs">
                                {t('participants_page.cert_mgmt.held_explain', "These participants' names or sub-courses changed after the course was approved, so their certificates are held until the Federal Program Manager approves them again.")}
                            </p>
                            <ul className="text-xs text-amber-900 list-disc ps-5 space-y-0.5">
                                {heldCertificates.slice(0, 8).map((h) => <li key={h.id}>{h.name}</li>)}
                                {heldCertificates.length > 8 && <li>{t('participants_page.cert_mgmt.and_more', 'and {{count}} more', { count: heldCertificates.length - 8 })}</li>}
                            </ul>
                        </div>
                    )}

                    {localApprovalStatus ? (
                        <>
                            <Button variant="primary" className="w-full justify-start" onClick={() => { setIsCertManagementModalOpen(false); setCertLangModal({ isOpen: true, actionType: 'bulk' }); }} disabled={isProcessing || filtered.length === 0 || isCacheLoading}>
                                {t('participants_page.cert_mgmt.download_filtered', 'Download Filtered Certificates')}
                            </Button>
                            <Button variant="secondary" className="w-full justify-start border-sky-600 text-sky-700 hover:bg-sky-50" onClick={() => { setIsCertManagementModalOpen(false); handleShareCoursePublicPage(); }} disabled={isProcessing}>
                                {t('participants_page.cert_mgmt.share_public', 'Share Public Page')}
                            </Button>
                            <Button variant="secondary" className="w-full justify-start border-green-600 text-green-700 hover:bg-green-50" onClick={() => { setIsCertManagementModalOpen(false); handleOpenBulkEmail(); }} disabled={!filtered || filtered.length === 0 || isProcessing}>
                                <Mail className="w-4 h-4 me-2" /> {t('participants_page.cert_mgmt.email_all', 'Email All Certs')}
                            </Button>
                        </>
                    ) : (
                        <div className="p-3 bg-orange-50 border border-orange-200 rounded text-sm flex flex-col gap-3">
                            <div className="flex items-center gap-2 text-orange-800 font-semibold">
                                <Lock className="w-4 h-4" /> {t('participants_page.cert_mgmt.pending', 'Certificates Pending Approval')}
                            </div>
                            <p className="text-orange-700 text-xs">{t('participants_page.cert_mgmt.pending_explain', 'Certificates must be approved by the Federal Program Manager in the Admin Dashboard before downloading.')}</p>
                            <Button variant="secondary" onClick={handleRefreshApproval} disabled={isRefreshingApproval || isProcessing} className="w-full justify-center bg-white">
                                {isRefreshingApproval ? <Spinner size="sm" /> : t('participants_page.cert_mgmt.check_status', 'Check Status Update')}
                            </Button>
                        </div>
                    )}
                </div>
            </Modal>

            {/* Deleted participants live in their own tab, as on every other page. */}
            {finalFederalPerm && (
                <div className="flex gap-2 border-b border-gray-200 mb-4">
                    {[
                        { id: 'active', label: `${t('participants_page.list.tab_participants', 'Participants')} (${realParticipantCount})` },
                        { id: 'deleted', label: t('participants_page.list.deleted_participants', 'Deleted Participants'), count: pendingReaddCount },
                    ].map(({ id, label, count }) => (
                        <button key={id} type="button" onClick={() => setListTab(id)} disabled={isProcessing} className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px flex items-center gap-2 ${listTab === id ? 'border-sky-600 text-sky-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                            {label}
                            {count > 0 && (
                                <span className="inline-flex items-center justify-center rounded-full bg-red-600 text-white text-xs font-bold px-2 py-0.5" title={t('participants_page.list.readd_waiting', 'Re-add requests waiting for approval')}>
                                    {count}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            )}

            {finalFederalPerm && listTab === 'deleted' ? (
                <DeletedParticipantsPanel
                    course={course}
                    currentUser={currentUserIdentifier}
                    onChanged={async (change) => { await applyParticipantCacheChange(change); refreshPendingReaddCount(); }}
                />
            ) : (<>
            <div className="flex flex-col gap-4 mb-4">
                <div className="flex flex-wrap items-center gap-2">
                    {/* On the web "Add Participant" is a plain button here; phones keep the round Add button. */}
                    {canAddParticipant && (
                        <div className="hidden md:block">
                            <Button variant="primary" onClick={() => { setEditingParticipant(null); setActiveScreen('form'); }} disabled={isProcessing}>
                                <UserPlus className="w-4 h-4 me-2" /> {t('participants_page.list.add_participant', 'Add Participant')}
                            </Button>
                        </div>
                    )}
                    <PageActions>
                        {finalAdvancedPerm && (
                            <Button variant="secondary" onClick={() => setIsAdvancedActionsModalOpen(true)} disabled={isProcessing}>
                                {t('participants_page.advanced.title', 'Advanced User Actions')}
                            </Button>
                        )}

                        {finalCertPerm && (
                            <Button variant="secondary" onClick={() => setIsCertManagementModalOpen(true)} disabled={isProcessing} className="bg-slate-800 text-white hover:bg-slate-700 border-transparent">
                                <Download className="w-4 h-4 me-2" /> {t('participants_page.cert_mgmt.download_title', 'Download Certificates')}
                            </Button>
                        )}
                    </PageActions>
                </div>

                <FilterPanel className="w-full" activeCount={[groupFilter, jobTitleFilter, localityFilter, facilityFilter, subTypeFilter].filter(f => f.length > 0).length}>
                    <div className="grid grid-cols-2 gap-3 md:flex md:flex-wrap md:items-end">
                        <MultiSelectDropdown label={t('participants_page.fields.group', 'Group')} placeholder={t('participants_page.filters.all_groups', 'All Groups')} options={uniqueGroups.length > 0 ? uniqueGroups : ['Group A', 'Group B', 'Group C', 'Group D']} selected={groupFilter} onChange={setGroupFilter} />
                        <MultiSelectDropdown label={t('participants_page.fields.job_title', 'Job Title')} placeholder={t('participants_page.filters.all_job_titles', 'All Job Titles')} options={uniqueJobTitles} selected={jobTitleFilter} onChange={setJobTitleFilter} />
                        <MultiSelectDropdown label={t('participants_page.fields.locality', 'Locality')} placeholder={t('participants_page.filters.all_localities', 'All Localities')} options={uniqueLocalities} selected={localityFilter} onChange={setLocalityFilter} />
                        <MultiSelectDropdown label={t('participants_page.filters.facility', 'Facility')} placeholder={t('participants_page.filters.all_facilities', 'All Facilities')} options={uniqueFacilities} selected={facilityFilter} onChange={setFacilityFilter} />
                        {uniqueSubTypes.length > 0 && <MultiSelectDropdown label={t('participants_page.filters.sub_type', 'Course Sub Type')} placeholder={t('participants_page.filters.all_sub_types', 'All Sub Types')} options={uniqueSubTypes} getLabel={(o) => subCourseLabel(o, course.course_type)} selected={subTypeFilter} onChange={setSubTypeFilter} />}
                        {(groupFilter.length > 0 || jobTitleFilter.length > 0 || localityFilter.length > 0 || facilityFilter.length > 0 || subTypeFilter.length > 0) && (
                            <div className="col-span-2 md:col-span-1 flex flex-col justify-end pb-0.5">
                                <Button variant="secondary" onClick={() => { setGroupFilter([]); setJobTitleFilter([]); setLocalityFilter([]); setFacilityFilter([]); setSubTypeFilter([]); }} className="text-xs py-1.5 px-3 hover:bg-red-50 hover:text-red-600 hover:border-red-200" disabled={isProcessing}>
                                    {t('participants_page.filters.clear', 'Clear Filters')}
                                </Button>
                            </div>
                        )}
                    </div>
                </FilterPanel>
            </div>

            {/* overflow-x-auto: a long name or locality must never push the
                Actions column (Edit / Delete) off the card. */}
            <div className="hidden md:block overflow-x-auto bg-white rounded-xl shadow-sm">
                <table className="w-full text-start border-collapse border border-slate-300 text-sm">
                    <thead>
                        <tr className="bg-slate-100 text-xs text-slate-600 whitespace-nowrap">
                            <th className="p-3 font-semibold border border-slate-300 w-1/3">{t('participants_page.table.participant_role', 'Participant & Role')}</th>
                            <th className="p-3 font-semibold border border-slate-300 w-1/3">{t('participants_page.table.facility_location', 'Facility & Location')}</th>
                            <th className="p-3 font-semibold border border-slate-300 hidden lg:table-cell w-24">{t('participants_page.table.activity', 'Activity')}</th>
                            <th className="p-3 font-semibold border border-slate-300 text-right">{t('participants_page.table.actions', 'Actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length > 0 ? filtered.map(p => {
                            const canEdit = isCourseActive ? canEditDeleteParticipantActiveCourse : canEditDeleteParticipantInactiveCourse;
                            const canDelete = isCourseActive ? canEditDeleteParticipantActiveCourse : canEditDeleteParticipantInactiveCourse;
                            const isCertApproved = localApprovalStatus === true && certificateApprovedFor(localCourseData, certificateSubCourseOf(localCourseData, p));
                            // Signed off, then altered: the certificate is held
                            // until it is approved again.
                            const certAwaiting = certificateApprovalState(p, localCourseData).state === 'stale';

                            let participantSubCourse = p.imci_sub_type || course.facilitatorAssignments?.find((a) => a.group === p.group)?.imci_sub_type;
                            const createdDate = p.createdAt?.toDate ? p.createdAt.toDate().toLocaleDateString() : p.createdAt?.seconds ? new Date(p.createdAt.seconds * 1000).toLocaleDateString() : t('participants_page.common.na', 'N/A');

                            return (
                                <tr key={p.id} className="hover:bg-blue-50/50 transition-colors group">
                                    <td className="p-3 align-middle border border-slate-200">
                                        <div className="flex flex-col gap-0.5">
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-gray-900 text-[13px] break-words">{p.name}</span>
                                                {isPracticeParticipant(p) && (
                                                    <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-xs font-bold" title={t('participants_page.list.practice_tooltip', 'Facilitator practice entry: not counted in any score, report or certificate')}>
                                                        {t('participants_page.list.practice', 'Practice')}
                                                    </span>
                                                )}
                                                {certAwaiting && (
                                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-bold "
                                                        title={t('participants_page.list.stale_tooltip', 'Name or sub-course changed after this course was approved')}>
                                                        {t('participants_page.list.reapprove', 'Re-approve')}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-xs font-medium text-slate-500">{p.job_title}</span>
                                        </div>
                                    </td>

                                    <td className="p-3 align-middle border border-slate-200">
                                        <div className="text-[12px] font-semibold text-gray-700 whitespace-nowrap truncate max-w-[220px]">
                                            {course.course_type === 'Program Management' ? (p.department || t('participants_page.common.na', 'N/A')) : participantPlaceLabel(p)}
                                        </div>
                                        {p.locality && <div className="text-xs text-gray-500 whitespace-nowrap truncate max-w-[260px]" title={p.locality}>{t('participants_page.list.locality_value', 'Locality: {{locality}}', { locality: p.locality })}</div>}
                                    </td>
                                    
                                    <td className="p-3 align-middle border border-slate-200 hidden lg:table-cell text-xs text-gray-500 whitespace-nowrap">
                                        <div>{createdDate}</div>
                                        <div className="truncate max-w-[90px]" title={p.createdBy || t('participants_page.list.legacy', 'Legacy')}>{t('participants_page.list.by', 'By: {{name}}', { name: p.createdBy || t('participants_page.list.legacy', 'Legacy') })}</div>
                                    </td>

                                    <td className="p-3 align-middle border border-slate-200 text-right">
                                        <div className="flex flex-nowrap gap-1.5 justify-end opacity-95 group-hover:opacity-100 transition-opacity">
                                            
                                            <Button variant="primary" className="px-2.5 py-1 text-xs" onClick={() => onOpen(p.id)} disabled={!canAddMonitoring || isProcessing}>
                                                {t('participants_page.actions.monitor', 'Monitor')}
                                            </Button>

                                            <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => onOpenReport(p.id)} disabled={isProcessing}>
                                                {t('participants_page.actions.report', 'Report')}
                                            </Button>

                                            {subCourseKindOf(participantSubCourse, course.course_type) === 'online' && (
                                                <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setExerciseModalParticipant(p)} disabled={isProcessing}>
                                                    {t('participants_page.actions.exercises', 'Exercises')}
                                                </Button>
                                            )}

                                            {(course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives' || course.course_type === 'EENC' || course.course_type === 'EmONC') && (
                                                <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => onOpenTestFormForParticipant(p.id)} disabled={isProcessing}>
                                                    {t('participants_page.actions.test', 'Test')}
                                                </Button>
                                            )}

                                            {isCertApproved && finalCertPerm && !isPracticeParticipant(p) && (
                                                <Button 
                                                    variant="secondary" 
                                                    className="px-2.5 py-1 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50" 
                                                    onClick={() => setCertActionModal({ isOpen: true, data: { p, participantSubCourse } })}
                                                    disabled={isCacheLoading || isProcessing || processingRowId === p.id}
                                                    title={t('participants_page.actions.manage_certificate', 'Manage Certificate')}
                                                >
                                                    {processingRowId === p.id ? <Spinner size="sm" /> : t('participants_page.actions.certificate', 'Certificate')}
                                                </Button>
                                            )}

                                            <Button variant="secondary" className="px-2.5 py-1 text-xs text-gray-600" onClick={() => { setEditingParticipant(p); setActiveScreen('form'); }} disabled={!canEdit || isProcessing}>
                                                {t('participants_page.actions.edit', 'Edit')}
                                            </Button>
                                            
                                            <Button variant="danger" className="px-2.5 py-1 text-xs bg-red-50 text-red-600 hover:bg-red-600 hover:text-white border-transparent" onClick={() => handleDeleteParticipant(p.id)} disabled={!canDelete || isProcessing}>
                                                {processingRowId === p.id ? <Spinner size="sm" /> : t('participants_page.actions.delete', 'Delete')}
                                            </Button>
                                            
                                        </div>
                                    </td>
                                </tr>
                            );
                        }) : (
                            <tr>
                                <td colSpan="4" className="p-6 text-center text-[13px] text-gray-500 border border-slate-200">
                                    {t('participants_page.list.no_match', 'No participants found matching the current filters.')}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <div className="grid gap-4 md:hidden">
                {filtered.length > 0 ? filtered.map(p => {
                    const canEdit = isCourseActive ? canEditDeleteParticipantActiveCourse : canEditDeleteParticipantInactiveCourse;
                    const canDelete = isCourseActive ? canEditDeleteParticipantActiveCourse : canEditDeleteParticipantInactiveCourse;
                    const isCertApproved = localApprovalStatus === true && certificateApprovedFor(localCourseData, certificateSubCourseOf(localCourseData, p));
                    const certAwaiting = certificateApprovalState(p, localCourseData).state === 'stale';
                    const isExpanded = expandedParticipantId === p.id;
                    let participantSubCourse = p.imci_sub_type || course.facilitatorAssignments?.find((a) => a.group === p.group)?.imci_sub_type;

                    const createdDate = p.createdAt?.toDate ? p.createdAt.toDate().toLocaleString() : p.createdAt?.seconds ? new Date(p.createdAt.seconds * 1000).toLocaleString() : t('participants_page.common.na', 'N/A');
                    const lastEditDate = p.lastUpdatedAt?.toDate ? p.lastUpdatedAt.toDate().toLocaleString() : p.lastUpdatedAt?.seconds ? new Date(p.lastUpdatedAt.seconds * 1000).toLocaleString() : t('participants_page.common.na', 'N/A');

                    return (
                        <div key={p.id} className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
                            <div 
                                className="flex justify-between items-center p-4 cursor-pointer hover:bg-gray-50"
                                onClick={() => toggleExpandParticipant(p.id)}
                            >
                                <div>
                                    <h3 className="font-bold text-lg text-gray-800">{p.name}{isPracticeParticipant(p) && <span className="ms-2 align-middle px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-xs font-bold">{t('participants_page.list.practice', 'Practice')}</span>}</h3>
                                    <p className="text-gray-600 text-sm">{p.job_title} • {course.course_type === 'Program Management' ? (p.department || t('participants_page.common.na', 'N/A')) : participantPlaceLabel(p)}</p>
                                    <div className="flex flex-wrap items-center gap-2 mt-2">
                                        <span className="text-xs font-medium px-2 py-1 bg-gray-100 rounded text-gray-600">{t('participants_page.list.group_value', 'Group: {{group}}', { group: p.group })}</span>
                                        {certAwaiting && (
                                            <span className="text-xs font-bold px-2 py-1 bg-amber-100 rounded text-amber-800">
                                                {t('participants_page.list.cert_needs_reapproval', 'Certificate needs re-approval')}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="text-gray-400">
                                    <svg className={`w-6 h-6 transform transition-transform ${isExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                                </div>
                            </div>

                            {isExpanded && (
                                <div className="p-4 bg-gray-50 border-t border-gray-100">
                                    <div className="mb-4 grid grid-cols-2 gap-2 text-xs text-gray-500 border-b border-gray-200 pb-3">
                                        <div><span className="block font-semibold text-gray-700">{t('participants_page.list.created', 'Created:')}</span>{createdDate}<br/>{t('participants_page.list.by', 'By: {{name}}', { name: p.createdBy || t('participants_page.list.legacy', 'Legacy') })}</div>
                                        <div><span className="block font-semibold text-gray-700">{t('participants_page.list.last_edit', 'Last Edit:')}</span>{lastEditDate}<br/>{t('participants_page.list.by', 'By: {{name}}', { name: p.updatedBy || t('participants_page.list.legacy', 'Legacy') })}</div>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                                        <Button variant="primary" className="w-full justify-center" onClick={() => onOpen(p.id)} disabled={!canAddMonitoring || isProcessing}>{t('participants_page.actions.monitor', 'Monitor')}</Button>
                                        <Button variant="secondary" className="w-full justify-center" onClick={() => onOpenReport(p.id)} disabled={isProcessing}>{t('participants_page.actions.report', 'Report')}</Button>

                                        {subCourseKindOf(participantSubCourse, course.course_type) === 'online' && (
                                            <Button variant="secondary" className="w-full justify-center" onClick={() => setExerciseModalParticipant(p)} disabled={isProcessing}>{t('participants_page.actions.exercises', 'Exercises')}</Button>
                                        )}
                                        
                                        {isCertApproved && finalCertPerm && !isPracticeParticipant(p) && (
                                            <Button variant="secondary" className="w-full justify-center border-emerald-200 text-emerald-700 hover:bg-emerald-50" onClick={() => setCertActionModal({ isOpen: true, data: { p, participantSubCourse } })} disabled={isCacheLoading || isProcessing || processingRowId === p.id}>
                                                {processingRowId === p.id ? <Spinner size="sm" /> : t('participants_page.actions.certificate', 'Certificate')}
                                            </Button>
                                        )}

                                        {(course.course_type === 'ICCM' || course.course_type === 'Comprehensive Package For Community Midwives' || course.course_type === 'EENC' || course.course_type === 'EmONC') && (
                                            <Button variant="secondary" className="w-full justify-center" onClick={() => onOpenTestFormForParticipant(p.id)} disabled={isProcessing}>{t('participants_page.actions.test_score', 'Test Score')}</Button>
                                        )}
                                        
                                        <Button variant="secondary" className="w-full justify-center" onClick={() => { setEditingParticipant(p); setActiveScreen('form'); }} disabled={!canEdit || isProcessing}>{t('participants_page.actions.edit', 'Edit')}</Button>
                                        <Button variant="danger" className="w-full justify-center" onClick={() => handleDeleteParticipant(p.id)} disabled={!canDelete || isProcessing}>
                                            {processingRowId === p.id ? <Spinner size="sm" /> : t('participants_page.actions.delete', 'Delete')}
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                }) : (
                    <div className="p-4 text-center text-gray-500 bg-white rounded-lg shadow-md border border-gray-200">
                        {t('participants_page.list.no_match', 'No participants found matching the current filters.')}
                    </div>
                )}
            </div>
            </>)}
        </Card>
    );
}

/** Two big tap buttons instead of a yes/no dropdown. Tapping the chosen one again clears it. */
const YesNo = ({ value, onChange, disabled, yes = 'نعم', no = 'لا' }) => (
    <div className="grid grid-cols-2 gap-2" role="radiogroup">
        {[['yes', yes], ['no', no]].map(([v, label]) => (
            <button
                key={v}
                type="button"
                role="radio"
                aria-checked={value === v}
                disabled={disabled}
                onClick={() => onChange(value === v ? '' : v)}
                className={`rounded-lg border px-3 py-2.5 text-sm font-bold transition-colors disabled:opacity-60 ${value === v ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
            >
                {label}
            </button>
        ))}
    </div>
);

const getBoolState = (val) => val === undefined || val === null ? '' : (val ? 'yes' : 'no');
const getStrState = (val) => val === 'Yes' ? 'yes' : (val === 'No' ? 'no' : '');
const parseBool = (val) => val === 'yes' ? true : (val === 'no' ? false : null);
const parseStr = (val) => val === 'yes' ? 'Yes' : (val === 'no' ? 'No' : '');

import { NameLanguageFields } from './NameLanguageFields';
import { useCurrentProfile } from '../hooks/useCurrentProfile';
export { NameLanguageFields };

export function ParticipantForm({ course, initialData, onCancel, onSave, carryOver = null, existingParticipants = [] }) {
    const { t, i18n: formI18n } = useTranslation();
    // The form follows the app language (it used to be Arabic only).
    const isAr = String(formI18n.language || 'ar').startsWith('ar');
    const L = (ar, en) => (isAr ? ar : en);
    const { healthFacilities } = useDataCache();
    const isImnci = course.course_type === 'IMNCI';
    const isIccm = course.course_type === 'ICCM';
    const isCpcm = course.course_type === 'Comprehensive Package For Community Midwives';
    const isEtat = course.course_type === 'ETAT';
    const isEenc = course.course_type === 'EENC' || course.course_type === 'EmONC'; // FIXED
    const isSsnc = course.course_type === 'SSNC' || course.course_type === 'Small & Sick Newborn';
    const isProgramManagement = course.course_type === 'Program Management';

    const excludedImnciSubtypes = ["Standard 7 days course for Medical Doctors", "Standard 7 days course for Medical Assistance", "Refreshment IMNCI Course"];
    const showTestScores = !(isImnci || isIccm || isCpcm || isEenc || isSsnc || isProgramManagement) || ((isImnci || isIccm || isCpcm) && !excludedImnciSubtypes.includes(initialData?.imci_sub_type));

    const jobTitleOptions = useMemo(() => {
        if (isEtat) return JOB_TITLES_ETAT;
        if (isEenc) return JOB_TITLES_EMONC; // FIXED
        if (isSsnc) return JOB_TITLES_SSNC;
        if (isIccm || isCpcm) return ["قابلة مجتمع", "زائرة صحية", "طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
        return ["طبيب", "مساعد طبي", "ممرض معالج", "معاون صحي", "كادر معاون"];
    }, [isIccm, isCpcm, isImnci, isEtat, isEenc, isSsnc]);

    const [isSaving, setIsSaving] = useState(false);

    const [name, setName] = useState(String(initialData?.name || ''));
    // The name in each language, for the certificate in that language. Left
    // empty, the language the main name is written in gets the main name.
    const [nameEn, setNameEn] = useState(String(initialData?.nameEn || ''));
    const [nameAr, setNameAr] = useState(String(initialData?.nameAr || ''));
    const [email, setEmail] = useState(String(initialData?.email || ''));
    const [state, setState] = useState(initialData?.state || carryOver?.state || course?.state || ''); 
    const [locality, setLocality] = useState(initialData?.locality || carryOver?.locality || course?.locality || ''); 
    const [center, setCenter] = useState(String(initialData?.center_name || carryOver?.center_name || '')); 
    const [department, setDepartment] = useState(String(initialData?.department || ''));
    // Where the participant comes from: a health facility (the usual case)
    // or a programme such as the National Child Health Program, whose staff
    // belong to no facility.
    const [affiliation, setAffiliation] = useState((initialData?.program || carryOver?.program) ? 'program' : 'facility');
    const [program, setProgram] = useState(String(initialData?.program || carryOver?.program || ''));
    const fromProgram = !isIccm && !isCpcm && !isProgramManagement && affiliation === 'program';
    const [phone, setPhone] = useState(String(initialData?.phone || ''));
    const [group, setGroup] = useState(initialData?.group || carryOver?.group || 'Group A');
    const [error, setError] = useState('');
    const [preTestScore, setPreTestScore] = useState(initialData?.pre_test_score ?? '');
    const [postTestScore, setPostTestScore] = useState(initialData?.post_test_score ?? '');

    const [facilitiesInLocality, setFacilitiesInLocality] = useState([]);
    const [isLoadingFacilities, setIsLoadingFacilities] = useState(false);
    const [selectedFacility, setSelectedFacility] = useState(null);
    const [isEditingExistingWorker, setIsEditingExistingWorker] = useState(false);

    // Hoisted out of the JSX below, where it sat inside one branch of a ternary.
    // A hook in a conditional branch changes the hook order when the condition
    // flips — here, whenever the course type switches between ICCM/CPCM and the
    // others — and React then throws "rendered fewer hooks than expected",
    // taking the whole form down mid-entry.
    const existingStaffOptions = useMemo(() => {
        const staffField = isEtat ? 'critical_staff'
            : (isSsnc || course?.course_type === 'IPC') ? 'neonatal_staff'
            : isEenc ? 'eenc_staff' : 'imnci_staff';
        if (!selectedFacility?.[staffField]) return [];
        try {
            const staff = typeof selectedFacility[staffField] === 'string'
                ? JSON.parse(selectedFacility[staffField])
                : selectedFacility[staffField];
            return Array.isArray(staff) ? staff : [];
        } catch {
            return [];
        }
    }, [selectedFacility, isEenc, isEtat, isSsnc, course?.course_type]);
    const [isFacilitySearchOpen, setIsFacilitySearchOpen] = useState(false);

    const [showNewParticipantForm, setShowNewParticipantForm] = useState(false);
    
    const initialJobTitle = initialData?.job_title || '';
    const isInitialJobOther = initialJobTitle && !jobTitleOptions.includes(initialJobTitle);
    const [job, setJob] = useState(isInitialJobOther ? 'Other' : initialJobTitle);
    const [otherJobTitle, setOtherJobTitle] = useState(isInitialJobOther ? initialJobTitle : '');

    const [trainedIMNCI, setTrainedIMNCI] = useState(getBoolState(initialData?.trained_before));
    const [lastTrainIMNCI, setLastTrainIMNCI] = useState(initialData?.last_imci_training || '');
    
    const [imnciDoctorsTotal, setImnciDoctorsTotal] = useState(initialData?.imnci_doctors_total ?? '');
    const [imnciDoctorsTrained, setImnciDoctorsTrained] = useState(initialData?.imnci_doctors_trained ?? '');
    const [imnciMedicalAssistantsTotal, setImnciMedicalAssistantsTotal] = useState(initialData?.imnci_medical_assistants_total ?? '');
    const [imnciMedicalAssistantsTrained, setImnciMedicalAssistantsTrained] = useState(initialData?.imnci_medical_assistants_trained ?? '');
    
    const [hasNutri, setHasNutri] = useState(getBoolState(initialData?.has_nutrition_service));
    const [nearestNutri, setNearestNutri] = useState(initialData?.nearest_nutrition_center || '');
    const [hasImm, setHasImm] = useState(getBoolState(initialData?.has_immunization_service));
    const [nearestImm, setNearestImm] = useState(initialData?.nearest_immunization_center || '');
    const [hasORS, setHasORS] = useState(getBoolState(initialData?.has_ors_room));
    const [hasWeightScale, setHasWeightScale] = useState(getStrState(initialData?.['ميزان_وزن']));
    const [hasHeightScale, setHasHeightScale] = useState(getStrState(initialData?.['ميزان_طول']));
    const [hasThermometer, setHasThermometer] = useState(getStrState(initialData?.['ميزان_حرارة']));
    const [hasTimer, setHasTimer] = useState(getStrState(initialData?.['ساعة_ مؤقت'])); 
    const [hasGrowthMonitoring, setHasGrowthMonitoring] = useState(getBoolState(initialData?.has_growth_monitoring));
    const [hasImnciRegister, setHasImnciRegister] = useState(getStrState(initialData?.['وجود_سجل_علاج_متكامل']));
    const [hasChartBooklet, setHasChartBooklet] = useState(getStrState(initialData?.['وجود_كتيب_لوحات']));

    const [nearestHealthFacility, setNearestHealthFacility] = useState(initialData?.nearest_health_facility || '');
    const [hoursToFacility, setHoursToFacility] = useState(initialData?.hours_to_facility ?? '');
    const [hospitalTypeEtat, setHospitalTypeEtat] = useState(initialData?.hospital_type || '');
    const [trainedEtat, setTrainedEtat] = useState(getBoolState(initialData?.trained_etat_before));
    const [lastTrainEtat, setLastTrainEtat] = useState(initialData?.last_etat_training || '');
    const [hasTriageSystem, setHasTriageSystem] = useState(getBoolState(initialData?.has_triage_system));
    const [hasStabilizationCenter, setHasStabilizationCenter] = useState(getBoolState(initialData?.has_stabilization_center));
    const [hasHdu, setHasHdu] = useState(getBoolState(initialData?.has_hdu));
    const [numStaffInEr, setNumStaffInEr] = useState(initialData?.num_staff_in_er ?? '');
    const [numStaffTrainedInEtat, setNumStaffTrainedInEtat] = useState(initialData?.num_staff_trained_in_etat ?? '');
    
    const [hospitalTypeEenc, setHospitalTypeEenc] = useState(initialData?.hospital_type || '');
    const [otherHospitalTypeEenc, setOtherHospitalTypeEenc] = useState(initialData?.other_hospital_type || '');
    const [trainedEENC, setTrainedEENC] = useState(getBoolState(initialData?.trained_eenc_before));
    const [lastTrainEENC, setLastTrainEENC] = useState(initialData?.last_eenc_training || '');
    const [hasSncu, setHasSncu] = useState(getBoolState(initialData?.has_sncu));
    const [hasIycfCenter, setHasIycfCenter] = useState(getBoolState(initialData?.has_iycf_center));
    const [numStaffInDelivery, setNumStaffInDelivery] = useState(initialData?.num_staff_in_delivery ?? '');
    const [numStaffTrainedInEenc, setNumStaffTrainedInEenc] = useState(initialData?.num_staff_trained_in_eenc ?? '');
    const [hasKangaroo, setHasKangaroo] = useState(getBoolState(initialData?.has_kangaroo_room));

    const isInitialLoad = useRef(true);

    useEffect(() => {
        const fetchFacilities = async () => {
            setError('');
            if (state && locality && !isIccm && !isCpcm && !isProgramManagement) {
                setIsLoadingFacilities(true);
                try {
                    const approvedFacilities = healthFacilities ? healthFacilities.filter(f => f['الولاية'] === state && f['المحلية'] === locality) : [];
                    // Pending submissions are manager-only in the rules; for other users (or when
                    // offline) the read fails. That must not hide the approved facility list.
                    let pendingSubs = [];
                    try { pendingSubs = await listPendingFacilitySubmissions(); }
                    catch (pendErr) { console.warn("Pending facility submissions unavailable:", pendErr?.code || pendErr); }
                    const relevantPending = pendingSubs.filter(s => s['الولاية'] === state && s['المحلية'] === locality);
                    relevantPending.sort((a,b) => (a.submittedAt?.toMillis?.() || 0) - (b.submittedAt?.toMillis?.() || 0));

                    const norm = (v) => (v === undefined || v === null) ? '' : String(v).trim();
                    const facilityMap = new Map();
                    approvedFacilities.forEach(f => facilityMap.set(f.id, { ...f }));

                    relevantPending.forEach(s => {
                        const matchEntry = Array.from(facilityMap.entries()).find(([_, f]) => f['اسم_المؤسسة'] === s['اسم_المؤسسة']);
                        if (matchEntry) {
                            const [id, match] = matchEntry;
                            const merged = { ...match };
                            
                            Object.keys(s).forEach(k => {
                                if (!['_mergedSubmissionIds', 'submissionId', 'submittedAt', 'createdAt', 'lastSnapshotAt', 'updated_by', 'اخر تحديث', 'imnci_staff', 'eenc_staff', 'neonatal_staff', 'critical_staff', 'neonatal_level_of_care'].includes(k)) {
                                    if (norm(s[k]) !== norm(match[k]) && s[k] !== undefined) merged[k] = s[k];
                                }
                            });

                            const STAFF_ARRAY_KEYS = ['imnci_staff', 'eenc_staff', 'neonatal_staff', 'critical_staff'];
                            STAFF_ARRAY_KEYS.forEach(staffKey => {
                                let matchStaff = [];
                                try { matchStaff = Array.isArray(match[staffKey]) ? match[staffKey] : JSON.parse(match[staffKey] || '[]'); } catch(e){}
                                if (!Array.isArray(matchStaff)) matchStaff = [];
                                const sStaff = Array.isArray(s[staffKey]) ? s[staffKey] : [];
                                
                                const maxLen = Math.max(matchStaff.length, sStaff.length);
                                const mergedStaff = [];
                                for(let i=0; i<maxLen; i++) {
                                    const b = matchStaff[i] || {};
                                    const cur = sStaff[i] || {};
                                    const mergedMem = { ...b };
                                    new Set([...Object.keys(b), ...Object.keys(cur)]).forEach(f => {
                                        if(norm(cur[f]) !== norm(b[f]) && cur[f] !== undefined) mergedMem[f] = cur[f];
                                    });
                                    if(Object.keys(mergedMem).length > 0) mergedStaff.push(mergedMem);
                                }
                                merged[staffKey] = mergedStaff;
                            });
                            facilityMap.set(id, merged);
                        } else {
                            facilityMap.set(`pending_${s.submissionId || s.id}`, { ...s, id: `pending_${s.submissionId || s.id}` });
                        }
                    });

                    const mergedFacilities = Array.from(facilityMap.values());
                    setFacilitiesInLocality(mergedFacilities);
                    
                    if (initialData?.facilityId) {
                         const matchedFacility = mergedFacilities.find(f => f.id === initialData.facilityId);
                         if(matchedFacility){
                             setSelectedFacility(matchedFacility);
                             setCenter(matchedFacility['اسم_المؤسسة']);
                         } else if (initialData.center_name) {
                             setCenter(initialData.center_name);
                             setSelectedFacility(null);
                         }
                    } else if (!initialData && carryOver?.facilityId) {
                         // "Save and add another": stay on the same facility.
                         const matchedFacility = mergedFacilities.find(f => f.id === carryOver.facilityId);
                         if (matchedFacility) { setSelectedFacility(matchedFacility); setCenter(matchedFacility['اسم_المؤسسة']); }
                    } else if (initialData?.center_name) {
                         const matchedFacility = mergedFacilities.find(f => f['اسم_المؤسسة'] === initialData.center_name);
                          if(matchedFacility){
                             setSelectedFacility(matchedFacility);
                             setCenter(matchedFacility['اسم_المؤسسة']);
                         } else {
                             setCenter(initialData.center_name);
                             setSelectedFacility(null);
                         }
                    }
                } catch (err) {
                    console.error("Facility fetch error:", err);
                    setError("فشل في تحميل المؤسسات الصحية لهذا الموقع.");
                    setFacilitiesInLocality([]);
                } finally {
                    setIsLoadingFacilities(false);
                    isInitialLoad.current = false; 
                }
            } else {
                setFacilitiesInLocality([]);
                setError('');
                 isInitialLoad.current = false; 
            }
        };
        if (state && locality && !isIccm && !isCpcm && !isProgramManagement) {
             fetchFacilities();
        } else {
             setFacilitiesInLocality([]); 
             setError('');
             setIsLoadingFacilities(false);
             isInitialLoad.current = false;
        }
    }, [state, locality, initialData?.facilityId, initialData?.center_name, carryOver?.facilityId, isIccm, isCpcm, isProgramManagement, healthFacilities]); 

    const handleFacilitySelect = (facilityId) => {
        setError('');
        const facility = facilitiesInLocality.find(f => f.id === facilityId);
        setSelectedFacility(facility || null);
        setCenter(facility ? String(facility['اسم_المؤسسة'] || '') : '');
        setIsEditingExistingWorker(false);
        
        if (!initialData) {
            setName(''); setNameEn(''); setNameAr('');
            setJob('');
            setOtherJobTitle('');
            setPhone('');
            setEmail('');
        }
    };

    useEffect(() => {
        if (isImnci && selectedFacility) {
            setHasNutri(getStrState(selectedFacility.nutrition_center_exists));
            setNearestNutri(selectedFacility.nearest_nutrition_center || '');
            setHasImm(getStrState(selectedFacility.immunization_office_exists));
            setNearestImm(selectedFacility.nearest_immunization_center || '');
            setHasORS(getStrState(selectedFacility['غرفة_إرواء']));
            
            setImnciDoctorsTotal(selectedFacility.imnci_doctors_total ?? '');
            setImnciDoctorsTrained(selectedFacility.imnci_doctors_trained ?? '');
            setImnciMedicalAssistantsTotal(selectedFacility.imnci_medical_assistants_total ?? '');
            setImnciMedicalAssistantsTrained(selectedFacility.imnci_medical_assistants_trained ?? '');
            
            setHasWeightScale(getStrState(selectedFacility['ميزان_وزن']));
            setHasHeightScale(getStrState(selectedFacility['ميزان_طول']));
            setHasThermometer(getStrState(selectedFacility['ميزان_حرارة']));
            setHasTimer(getStrState(selectedFacility['ساعة_ مؤقت'])); 
            setHasImnciRegister(getStrState(selectedFacility['وجود_سجل_علاج_متكامل']));
            setHasChartBooklet(getStrState(selectedFacility['وجود_كتيب_لوحات']));
            setHasGrowthMonitoring(getStrState(selectedFacility.growth_monitoring_service_exists));
        } else if (isImnci && !selectedFacility && !isInitialLoad.current) {
             setHasNutri(''); setNearestNutri('');
             setHasImm(''); setNearestImm('');
             setHasORS('');
             setImnciDoctorsTotal(''); setImnciDoctorsTrained(''); setImnciMedicalAssistantsTotal(''); setImnciMedicalAssistantsTrained('');
             setHasWeightScale(''); setHasHeightScale(''); setHasThermometer(''); setHasTimer(''); setHasGrowthMonitoring('');
             setHasImnciRegister(''); setHasChartBooklet('');
        }
    }, [selectedFacility, isImnci]);

    const handleFacilitySelectFromModal = (facility) => {
        handleFacilitySelect(facility.id);
    };

    const handleHealthWorkerSelect = (worker) => {
        if (!worker) {
            setIsEditingExistingWorker(false);
            setShowNewParticipantForm(true); 
        } else {
            setIsEditingExistingWorker(true);
            setName(String(worker.name || ''));
            const staffJob = worker.job_title || '';
            if (jobTitleOptions.includes(staffJob)) {
                setJob(staffJob); setOtherJobTitle('');
            } else {
                setJob('Other'); setOtherJobTitle(staffJob);
            }
            setPhone(String(worker.phone || ''));

            if (isImnci || isIccm || isCpcm) {
                setTrainedIMNCI(String(worker.is_trained || '').trim().toLowerCase() === 'yes' ? 'yes' : 'no');
                setLastTrainIMNCI(worker.training_date || '');
            }
        }
    };

    const handleSaveNewParticipant = (newParticipantData) => {
        setName(newParticipantData.name);
        setPhone(newParticipantData.phone);
        if (jobTitleOptions.includes(newParticipantData.job_title)) {
            setJob(newParticipantData.job_title); setOtherJobTitle('');
        } else {
            setJob('Other'); setOtherJobTitle(newParticipantData.job_title);
        }
        setIsEditingExistingWorker(false); 
        setShowNewParticipantForm(false); 
    };

    const professionalCategory = useMemo(() => {
        const lowerCaseJob = (job === 'Other' ? otherJobTitle : job).toLowerCase();
        if (lowerCaseJob.includes('doctor') || lowerCaseJob.includes('طبيب')) return 'أطباء';
        if (lowerCaseJob.includes('nurse') || lowerCaseJob.includes('ممرض')) return 'ممرضين';
        if (lowerCaseJob.includes('midwife') || lowerCaseJob.includes('قابلة')) return 'قابلات';
        if (lowerCaseJob.includes('assistant') || lowerCaseJob.includes('مساعد')) return 'مساعدين';
        return 'كوادر';
     }, [job, otherJobTitle]);

    // ---- Field errors, duplicates, phone tidy, counter ----
    const [fieldErrors, setFieldErrors] = useState({});

    // Steps: the person first, then training, then facility questions.
    useFullPageForm(true);
    const hasTrainingStep = showTestScores || isImnci || isIccm || isCpcm || isEtat || isEenc || isSsnc;
    const STEP_IDS = ['basic', ...(hasTrainingStep ? ['training'] : []), ...(isImnci && !fromProgram ? ['facility'] : [])];
    const [stepId, setStepId] = useState('basic');
    const stepIndex = STEP_IDS.indexOf(stepId);
    const isLastStep = stepIndex === STEP_IDS.length - 1;
    const goStep = (id) => { setStepId(id); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    const fe = (k) => !!fieldErrors[k];
    const markWrap = (k) => ({ 'data-missing': fe(k) ? 'true' : undefined, className: fe(k) ? 'rounded-lg ring-2 ring-red-300 ring-offset-2' : '' });
    const reqMsg = L('هذا الحقل مطلوب', 'This field is required');

    const phoneDigits = (v) => String(v || '').replace(/\D/g, '');
    const tidyPhone = () => setPhone(prev => String(prev || '').replace(/[\s\-()]/g, ''));
    const phoneTooShort = phone.trim() !== '' && phoneDigits(phone).length < 9;

    const others = useMemo(() => (existingParticipants || []).filter(x => x && x.id !== initialData?.id), [existingParticipants, initialData?.id]);
    const normName = (v) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const last9 = (v) => phoneDigits(v).slice(-9);
    const duplicateOf = useMemo(() => others.find(x =>
        (name.trim() && normName(x.name) === normName(name)) ||
        (last9(phone).length >= 9 && last9(x.phone) === last9(phone))
    ), [others, name, phone]);
    const alreadyInCourse = (worker) => others.some(x =>
        (worker?.name && normName(x.name) === normName(worker.name)) ||
        (last9(worker?.phone).length >= 9 && last9(x.phone) === last9(worker.phone)));

    const groupCounts = useMemo(() => {
        const n = {};
        others.forEach(x => { const g = x.group || 'Group A'; n[g] = (n[g] || 0) + 1; });
        return n;
    }, [others]);
    const groupShort = (g) => (isAr ? { 'Group A': 'أ', 'Group B': 'ب', 'Group C': 'ج', 'Group D': 'د' }[g] : String(g).replace('Group ', '')) || g;

    // Facility questions already answered for this facility can stay folded.
    const facilityAlreadyFilled = !!selectedFacility && [hasWeightScale, hasHeightScale, hasThermometer, hasTimer, hasORS, hasNutri, hasImm].some(v => v !== '');
    const [facilityOpen, setFacilityOpen] = useState(null);
    const facilitySectionOpen = facilityOpen === null ? !facilityAlreadyFilled : facilityOpen;
    const facilityUpdatedAt = (() => {
        const v = selectedFacility?.['اخر تحديث'] || selectedFacility?.lastSnapshotAt;
        if (!v) return '';
        const d = v?.toDate ? v.toDate() : (v?.seconds ? new Date(v.seconds * 1000) : new Date(v));
        return Number.isNaN(d?.getTime?.()) ? '' : d.toLocaleDateString();
    })();

    // Errors open in a popup as well as above the form: the inline box sits at
    // the top of a long form and is easy to miss after pressing Save.
    const showError = (msg) => {
        setError(msg);
        alertDialog(msg, { title: 'تعذر حفظ المشارك (Participant not saved)' });
    };

    const submit = async (addAnother = false) => { 
        setError('');
        const finalJobTitle = job === 'Other' ? otherJobTitle : job;

        // Mark every missing field at once and jump to the first, instead of
        // one popup per field.
        const missingNow = {
            state: !state, locality: !locality,
            center: !isProgramManagement && !fromProgram && !center.trim(),
            program: fromProgram && !program.trim(),
            department: isProgramManagement && !department.trim(),
            name: !name.trim(), job: !finalJobTitle, phone: !phone.trim(),
        };
        if (Object.values(missingNow).some(Boolean)) {
            setFieldErrors(missingNow);
            setStepId('basic');
            setError(L('الرجاء إكمال الحقول المطلوبة المعلّمة باللون الأحمر.', 'Please fill in the fields marked in red.'));
            setTimeout(() => document.querySelector('[data-missing="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
            return;
        }
        setFieldErrors({});

        setIsSaving(true);
        try {
            // A participant inherits the sub-course of the facilitator group they
            // sit in. This used to run for IMNCI only, so an ETAT participant in
            // a group taught as 'ETAT Mentorship' never picked it up and was
            // written to the database as 'Standard 7 days course' — an IMNCI
            // sub-course name on an ETAT record. The lookup now runs for every
            // package that records a sub-course per group.
            let finalImciSubType = initialData?.imci_sub_type || '';
            const groupAssignment = course?.facilitatorAssignments?.find(a => a.group === group);

            if (isIccm) {
                finalImciSubType = groupAssignment?.imci_sub_type || 'ICCM Community Module';
            } else if (isCpcm) {
                finalImciSubType = groupAssignment?.imci_sub_type || 'CPCM Community Module';
            } else if (groupAssignment?.imci_sub_type) {
                finalImciSubType = groupAssignment.imci_sub_type;
            } else if (isImnci && !finalImciSubType) {
                // The IMNCI default is kept, because IMNCI records have always
                // carried it and the reports read it. Other packages stay blank
                // rather than inheriting a name from a package they are not in.
                finalImciSubType = 'Standard 7 days course';
            }

            const currentFacilityType = selectedFacility?.['نوع_المؤسسةالصحية'] || initialData?.facility_type || 'no data';

            // Both printed names: what was typed for each language, else the
            // main name when it is written in that language.
            const printed = { name: name.trim(), nameEn: nameEn.trim(), nameAr: nameAr.trim() };
            const finalNameEn = participantNameOnly(printed, 'en');
            const finalNameAr = participantNameOnly(printed, 'ar');
            const signedApproval = initialData?.certificateApproval;
            const approvalFollowsName = (signedApproval && isWithinCoursePeriod(course)
                && (name.trim() !== signedApproval.name
                    || (signedApproval.nameEn !== undefined && (signedApproval.nameEn !== (finalNameEn || finalNameAr || name.trim())
                        || signedApproval.nameAr !== (finalNameAr || finalNameEn || name.trim())))))
                ? { ...signedApproval, name: name.trim(),
                    ...(signedApproval.nameEn !== undefined ? { nameEn: finalNameEn || finalNameAr || name.trim(), nameAr: finalNameAr || finalNameEn || name.trim() } : {}) }
                : null;

            // Where the participant comes from. A programme participant has
            // no facility: nothing is added to any facility's staff list.
            const place = participantPlace({
                programManaged: isProgramManagement, fromProgram,
                centerName: center, programName: program,
                facilityId: (isIccm || isCpcm || selectedFacility?.id?.startsWith('pending_')) ? null : selectedFacility?.id || null,
            });

            let p = {
                ...(initialData || {}), 
                name: name.trim(), nameEn: finalNameEn, nameAr: finalNameAr, group, state, locality,
                // Recorded here, for every package, rather than inside the
                // IMNCI branch below. The group lookup above already runs for
                // all of them, but only the IMNCI, iCCM and CPCM branches wrote
                // the result — so an EmONC participant was saved with no
                // sub-course at all, and the maternal/newborn monitoring pickers
                // had nothing on the record to go by.
                ...(finalImciSubType ? { imci_sub_type: finalImciSubType } : {}),
                // A name corrected while the course is still running does not
                // withdraw the certificate approval, so the approval record has
                // to move with it. Without this the certificate would turn
                // stale the day the course ended, over a correction that was
                // deliberately allowed while it was running.
                ...(approvalFollowsName ? { certificateApproval: approvalFollowsName } : {}),
                center_name: place.center_name,
                facilityId: place.facilityId,
                program: place.program,
                job_title: finalJobTitle, phone: phone.trim(), email: email ? email.trim() : null,
                department: isProgramManagement ? department.trim() : null
            };

            if (showTestScores) {
                p = { ...p, pre_test_score: preTestScore || null, post_test_score: postTestScore || null };
            }

            if (isImnci || isIccm || isCpcm) {
                 p = { ...p, trained_before: parseBool(trainedIMNCI), last_imci_training: trainedIMNCI === 'yes' ? (lastTrainIMNCI || null) : null };
                
                if (isImnci) {
                    let isIntroducingImnci = false;
                    
                    const isSameFacility = (initialData?.facilityId && selectedFacility && initialData.facilityId === selectedFacility.id) || 
                                           (!initialData?.facilityId && initialData?.center_name === center.trim());
                                           
                    if (isSameFacility && initialData?.introduced_imci_to_facility) {
                        isIntroducingImnci = true;
                    } else if (selectedFacility && !selectedFacility.id.startsWith('pending_')) {
                        const facilityAlreadyHasImnci = selectedFacility['وجود_العلاج_المتكامل_لامراض_الطفولة'] === 'Yes';
                        if (!facilityAlreadyHasImnci) {
                            isIntroducingImnci = true;
                        }
                    } else if (!selectedFacility || selectedFacility.id.startsWith('pending_')) {
                        isIntroducingImnci = true;
                    }
                    
                    // A programme participant introduces IMNCI to no facility.
                    p.introduced_imci_to_facility = fromProgram ? false : isIntroducingImnci;

                    const computedTotalProv = (Number(imnciDoctorsTotal) || 0) + (Number(imnciMedicalAssistantsTotal) || 0);
                    const computedTrainedProv = (Number(imnciDoctorsTrained) || 0) + (Number(imnciMedicalAssistantsTrained) || 0);

                    p = { 
                        ...p, 
                        imci_sub_type: finalImciSubType, 
                        facility_type: currentFacilityType, 
                        
                        imnci_doctors_total: imnciDoctorsTotal !== '' ? Number(imnciDoctorsTotal) : null,
                        imnci_doctors_trained: imnciDoctorsTrained !== '' ? Number(imnciDoctorsTrained) : null,
                        imnci_medical_assistants_total: imnciMedicalAssistantsTotal !== '' ? Number(imnciMedicalAssistantsTotal) : null,
                        imnci_medical_assistants_trained: imnciMedicalAssistantsTrained !== '' ? Number(imnciMedicalAssistantsTrained) : null,
                        
                        num_other_providers: computedTotalProv > 0 ? computedTotalProv : null, 
                        num_other_providers_imci: computedTrainedProv > 0 ? computedTrainedProv : null, 
                        
                        has_nutrition_service: parseBool(hasNutri), 
                        has_immunization_service: parseBool(hasImm), 
                        has_ors_room: parseBool(hasORS), 
                        nearest_nutrition_center: hasNutri === 'no' ? (nearestNutri || null) : null, 
                        nearest_immunization_center: hasImm === 'no' ? (nearestImm || null) : null, 
                        has_growth_monitoring: parseBool(hasGrowthMonitoring) 
                    };
                } else if (isIccm || isCpcm) {
                    p = { ...p, imci_sub_type: finalImciSubType, nearest_health_facility: nearestHealthFacility || null, hours_to_facility: hoursToFacility !== '' ? Number(hoursToFacility) : null }; 
                }
            } else if (isEtat && !fromProgram) {
                if (!hospitalTypeEtat) { showError('نوع المستشفى مطلوب لـ ETAT.'); setIsSaving(false); return; }
                p = { 
                    ...p, hospital_type: hospitalTypeEtat, 
                    trained_etat_before: parseBool(trainedEtat), 
                    last_etat_training: trainedEtat === 'yes' ? (lastTrainEtat || null) : null, 
                    has_triage_system: parseBool(hasTriageSystem), 
                    has_stabilization_center: parseBool(hasStabilizationCenter), 
                    has_hdu: parseBool(hasHdu), 
                    num_staff_in_er: numStaffInEr !== '' ? Number(numStaffInEr) : null, 
                    num_staff_trained_in_etat: numStaffTrainedInEtat !== '' ? Number(numStaffTrainedInEtat) : null 
                };
            } else if ((isEenc || isSsnc) && !fromProgram) {
                if (!hospitalTypeEenc) { showError(`نوع المستشفى مطلوب لـ ${isEenc ? 'EENC/EmONC' : 'SSNC'}.`); setIsSaving(false); return; }
                if (hospitalTypeEenc === 'other' && !otherHospitalTypeEenc) { showError(`الرجاء تحديد نوع المستشفى لـ ${isEenc ? 'EENC/EmONC' : 'SSNC'}.`); setIsSaving(false); return; }
                p = { 
                    ...p, hospital_type: hospitalTypeEenc === 'other' ? otherHospitalTypeEenc : hospitalTypeEenc, 
                    trained_eenc_before: parseBool(trainedEENC), 
                    last_eenc_training: trainedEENC === 'yes' ? (lastTrainEENC || null) : null, 
                    has_sncu: parseBool(hasSncu), 
                    has_iycf_center: parseBool(hasIycfCenter), 
                    num_staff_in_delivery: numStaffInDelivery !== '' ? Number(numStaffInDelivery) : null, 
                    num_staff_trained_in_eenc: numStaffTrainedInEenc !== '' ? Number(numStaffTrainedInEenc) : null, 
                    has_kangaroo_room: parseBool(hasKangaroo) 
                };
            }

            let facilityUpdatePayload = null;
            let oldFacilityUpdatePayload = null; 

            if (isImnci || isEenc || isEtat || isSsnc || course.course_type === 'IPC') {
                const staffField = isEtat ? 'critical_staff' : (isSsnc || course.course_type === 'IPC') ? 'neonatal_staff' : isEenc ? 'eenc_staff' : 'imnci_staff';

                if (selectedFacility && !selectedFacility.id.startsWith('pending_')) {
                    const staffMemberData = { name: name.trim(), job_title: finalJobTitle, phone: phone.trim(), is_trained: 'Yes', training_date: course.start_date || '' };
                    let existingStaff = [];
                     try {
                         existingStaff = selectedFacility[staffField] ? (typeof selectedFacility[staffField] === 'string' ? JSON.parse(selectedFacility[staffField]) : JSON.parse(JSON.stringify(selectedFacility[staffField]))) : [];
                        if (!Array.isArray(existingStaff)) existingStaff = [];
                    } catch (e) { console.error("Error parsing staff list:", e); existingStaff = []; }

                    let updatedStaffList = [...existingStaff];
                    const existingIndex = updatedStaffList.findIndex(staff => staff.name === staffMemberData.name || (staff.phone && staff.phone === staffMemberData.phone));
                    if (existingIndex > -1) updatedStaffList[existingIndex] = staffMemberData; else updatedStaffList.push(staffMemberData);

                    let baseFacilityPayload = { 'هل_المؤسسة_تعمل': 'Yes' };
                    if (isImnci) {
                        baseFacilityPayload = {
                            ...baseFacilityPayload,
                            'وجود_العلاج_المتكامل_لامراض_الطفولة': 'Yes', 
                            'نوع_المؤسسةالصحية': currentFacilityType,
                            
                            'imnci_doctors_total': imnciDoctorsTotal !== '' ? Number(imnciDoctorsTotal) : (selectedFacility['imnci_doctors_total'] ?? null),
                            'imnci_doctors_trained': imnciDoctorsTrained !== '' ? Number(imnciDoctorsTrained) : (selectedFacility['imnci_doctors_trained'] ?? null),
                            'imnci_medical_assistants_total': imnciMedicalAssistantsTotal !== '' ? Number(imnciMedicalAssistantsTotal) : (selectedFacility['imnci_medical_assistants_total'] ?? null),
                            'imnci_medical_assistants_trained': imnciMedicalAssistantsTrained !== '' ? Number(imnciMedicalAssistantsTrained) : (selectedFacility['imnci_medical_assistants_trained'] ?? null),
                            
                            'nutrition_center_exists': parseStr(hasNutri), 
                            'nearest_nutrition_center': hasNutri === 'no' ? (nearestNutri || selectedFacility.nearest_nutrition_center || '') : '',
                            'immunization_office_exists': parseStr(hasImm), 
                            'nearest_immunization_center': hasImm === 'no' ? (nearestImm || selectedFacility.nearest_immunization_center || '') : '',
                            'غرفة_إرواء': parseStr(hasORS), 
                            'growth_monitoring_service_exists': parseStr(hasGrowthMonitoring),
                            'ميزان_وزن': parseStr(hasWeightScale), 
                            'ميزان_طول': parseStr(hasHeightScale), 
                            'ميزان_حرارة': parseStr(hasThermometer), 
                            'ساعة_ مؤقت': parseStr(hasTimer), 
                            'وجود_سجل_علاج_متكامل': parseStr(hasImnciRegister), 
                            'وجود_كتيب_لوحات': parseStr(hasChartBooklet), 
                        };
                    } else if (isEenc) {
                        baseFacilityPayload['eenc_provides_essential_care'] = 'Yes';
                    } else if (isEtat) {
                        baseFacilityPayload['etat_has_service'] = 'Yes';
                    } else if (isSsnc || course.course_type === 'IPC') {
                        baseFacilityPayload['neonatal_level_secondary'] = 'Yes';
                    }

                    facilityUpdatePayload = { ...selectedFacility, ...baseFacilityPayload, id: selectedFacility.id, date_of_visit: new Date().toISOString().split('T')[0], [staffField]: updatedStaffList };
                }

                if (initialData?.facilityId && (fromProgram || (selectedFacility?.id && initialData.facilityId !== selectedFacility.id))) {
                    try {
                        const oldFacility = await getHealthFacilityById(initialData.facilityId);
                        if (oldFacility) {
                            let existingOldStaff = [];
                            try {
                                existingOldStaff = oldFacility[staffField] ? (typeof oldFacility[staffField] === 'string' ? JSON.parse(oldFacility[staffField]) : JSON.parse(JSON.stringify(oldFacility[staffField]))) : [];
                                if (!Array.isArray(existingOldStaff)) existingOldStaff = [];
                            } catch (e) { existingOldStaff = []; }

                            const updatedOldStaff = existingOldStaff.filter(
                                staff => staff.name !== initialData.name && staff.phone !== initialData.phone
                            );

                            oldFacilityUpdatePayload = {
                                ...oldFacility,
                                [staffField]: updatedOldStaff
                            };
                        }
                    } catch (err) {
                        console.error("Failed to fetch old facility for cleanup:", err);
                    }
                }
            }

            await onSave(p, facilityUpdatePayload, oldFacilityUpdatePayload, { addAnother: addAnother === true });
        } catch (error) {
            showError(error.message || t('participants_page.form.save_error', 'An error occurred while saving.'));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div dir={isAr ? 'rtl' : 'ltr'}>
            <FacilitySearchModal 
                isOpen={isFacilitySearchOpen}
                onClose={() => setIsFacilitySearchOpen(false)}
                facilities={facilitiesInLocality}
                onSelect={handleFacilitySelectFromModal}
            />

             {showNewParticipantForm && (
                <NewParticipantForm
                    initialName={name}
                    jobTitleOptions={jobTitleOptions}
                    onCancel={() => setShowNewParticipantForm(false)}
                    onSave={handleSaveNewParticipant}
                    isSaving={isSaving}
                />
             )}

            <Card>
                <div className="p-3 md:p-6">
                <StepForm
                    title={initialData ? L('تعديل بيانات المشارك', 'Edit participant') : L('إضافة مشارك جديد', 'Add participant')}
                    subtitle={course.course_type}
                    backLabel={L('رجوع', 'Back')}
                    onBack={onCancel}
                    current={stepId}
                    onStepChange={goStep}
                    steps={STEP_IDS.map(id => ({
                        id,
                        label: { basic: L('البيانات الأساسية', 'Details'), training: L('التدريب', 'Training'), facility: L('المؤسسة', 'Facility') }[id],
                        missing: id === 'basic' ? Object.values(fieldErrors).filter(Boolean).length : 0,
                        complete: id === 'basic' ? !!(name.trim() && phone.trim() && state && locality) : id === 'facility' ? facilityAlreadyFilled : false,
                    }))}
                    footer={
                        <FormActions edge>
                            {stepIndex === 0
                                ? <Button variant="secondary" onClick={onCancel} disabled={isSaving}>{L('إلغاء', 'Cancel')}</Button>
                                : <Button variant="secondary" onClick={() => goStep(STEP_IDS[stepIndex - 1])} disabled={isSaving}>{isAr ? '→' : '←'} {L('السابق', 'Back')}</Button>}
                            {(initialData || isLastStep) && (
                                <Button variant={initialData ? 'primary' : 'secondary'} onClick={() => submit(false)} disabled={isSaving}>
                                    {isSaving ? <Spinner size="sm"/> : L('حفظ', 'Save')}
                                </Button>
                            )}
                            {!initialData && isLastStep && (
                                <Button onClick={() => submit(true)} disabled={isSaving} className="bg-teal-700 hover:bg-teal-800 text-white">
                                    {isSaving ? <Spinner size="sm"/> : L('حفظ وإضافة آخر ＋', 'Save and add another ＋')}
                                </Button>
                            )}
                            {!isLastStep && (
                                <Button onClick={() => goStep(STEP_IDS[stepIndex + 1])} disabled={isSaving}>{L('التالي', 'Next')} {isAr ? '←' : '→'}</Button>
                            )}
                        </FormActions>
                    }
                >
                    {!initialData && (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-800">
                                <span>{course.participants_count > 0 ? L(`${others.length} من ${course.participants_count} مشارك`, `${others.length} of ${course.participants_count} participants`) : L(`${others.length} مشارك`, `${others.length} participants`)}</span>
                                <span className="font-semibold text-slate-500">{Object.keys(groupCounts).sort().map(g => `${L('المجموعة', 'Group')} ${groupShort(g)} ${groupCounts[g]}`).join(' · ')}</span>
                            </div>
                            {course.participants_count > 0 && (
                                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-sky-600" style={{ width: `${Math.min(100, Math.round(others.length / course.participants_count * 100))}%` }} /></div>
                            )}
                        </div>
                    )}
                    {error && <div className="p-3 my-4 rounded-md bg-red-50 border border-red-200 text-red-800 text-sm font-medium">{error}</div>}
                    
                    {/* --- القسم 1: البيانات الأساسية --- */}
                    {stepId === 'basic' && (
                    <div className="mt-4 mb-6">
                        <h3 className="text-lg font-bold mb-4 text-blue-700 border-b pb-2">{L("البيانات الأساسية", "Basic details")}</h3>
                        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                            <FormGroup label={L("المجموعة (Group)", "Group")}>
                                <Select disabled={isSaving} value={group} onChange={(e) => setGroup(e.target.value)}>
                                    {[
                                        ['Group A', L('المجموعة أ (Group A)', 'Group A')],
                                        ['Group B', L('المجموعة ب (Group B)', 'Group B')],
                                        ['Group C', L('المجموعة ج (Group C)', 'Group C')],
                                        ['Group D', L('المجموعة د (Group D)', 'Group D')],
                                    ].map(([value, label]) => {
                                        // The sub-course comes from the group, so say which
                                        // one each group is: on an EmONC course picking
                                        // Group A instead of Group B is the difference
                                        // between the maternal and the newborn part.
                                        const sub = subCourseOfGroup(course, value);
                                        return <option key={value} value={value}>{sub ? `${label} — ${subCourseLabel(sub, course.course_type)}` : label}</option>;
                                    })}
                                </Select>
                            </FormGroup>

                            <div {...markWrap('state')}><FormGroup label={L("الولاية", "State")}>
                                 <Select disabled={isSaving} value={state} onChange={(e) => {
                                    setState(e.target.value);
                                    setLocality(''); 
                                    setCenter(''); 
                                    setSelectedFacility(null); 
                                    setFacilitiesInLocality([]); 
                                 }}>
                                    <option value="">{L("— اختر الولاية —", "— Choose state —")}</option>
                                    {Object.keys(STATE_LOCALITIES).sort((a,b) => STATE_LOCALITIES[a].ar.localeCompare(STATE_LOCALITIES[b].ar)).map(s => <option key={s} value={s}>{isAr ? STATE_LOCALITIES[s].ar : s}</option>)}
                                </Select>
                                <FieldError show={fe('state')}>{reqMsg}</FieldError>
                            </FormGroup></div>

                            <div {...markWrap('locality')}><FormGroup label={L("المحلية", "Locality")}>
                                <Select disabled={isSaving || !state} value={locality} onChange={(e) => {
                                    setLocality(e.target.value);
                                    setCenter(''); 
                                    setSelectedFacility(null); 
                                }}>
                                    <option value="">{L("— اختر المحلية —", "— Choose locality —")}</option>
                                    {(STATE_LOCALITIES[state]?.localities || []).sort((a,b) => a.ar.localeCompare(b.ar)).map(l => <option key={l.en} value={l.en}>{isAr ? l.ar : l.en}</option>)}
                                </Select>
                                <FieldError show={fe('locality')}>{reqMsg}</FieldError>
                            </FormGroup></div>
                            
                            {isProgramManagement && (
                                <FormGroup label={L("الإدارة (Department)", "Department")}>
                                    <Input
                                        disabled={isSaving || !locality}
                                        value={department}
                                        onChange={(e) => setDepartment(e.target.value)}
                                        placeholder={L("أدخل اسم الإدارة", "Department name")}
                                    />
                                </FormGroup>
                            )}

                            {!isProgramManagement && !isIccm && !isCpcm && (
                                <FormGroup label={L("جهة المشارك", "Participant from")}>
                                    <Select disabled={isSaving} value={affiliation} onChange={(e) => {
                                        const v = e.target.value;
                                        setAffiliation(v);
                                        if (v === 'program') { setSelectedFacility(null); setCenter(''); setIsEditingExistingWorker(false); }
                                    }}>
                                        <option value="facility">{L("مؤسسة صحية", "Health facility")}</option>
                                        <option value="program">{L("برنامج (مثل البرنامج القومي لصحة الطفل)", "A programme (e.g. National Child Health Program)")}</option>
                                    </Select>
                                </FormGroup>
                            )}

                            {!isProgramManagement && (
                                (isIccm || isCpcm) ? (
                                    <FormGroup label={L("اسم القرية", "Village")}>
                                        <Input
                                            disabled={isSaving || !locality}
                                            value={center}
                                            onChange={(e) => setCenter(e.target.value)}
                                            placeholder={L("أدخل اسم القرية", "Village name")}
                                        />
                                    </FormGroup>
                                ) : fromProgram ? (
                                    <div {...markWrap('program')}><FormGroup label={L("اسم البرنامج", "Program name")}>
                                        <Input
                                            disabled={isSaving}
                                            value={program}
                                            onChange={(e) => setProgram(e.target.value)}
                                            placeholder={L("مثال: البرنامج القومي لصحة الطفل", "e.g. National Child Health Program")}
                                            list="participant-program-suggestions"
                                        />
                                        <datalist id="participant-program-suggestions">
                                            <option value="National Child Health Program" />
                                        </datalist>
                                        <FieldError show={fe('program')}>{reqMsg}</FieldError>
                                    </FormGroup></div>
                                ) : (
                                    <div {...markWrap('center')}><FormGroup label={isEtat ? L("اسم المستشفى", "Hospital") : L("اسم المؤسسة الصحية", "Health facility")}>
                                        <div 
                                            onClick={() => {
                                                if (!isLoadingFacilities && locality && !isSaving) {
                                                    setIsFacilitySearchOpen(true);
                                                }
                                            }}
                                            className={`relative ${(!locality || isSaving) ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                                        >
                                            <div className="absolute inset-y-0 right-0 flex items-center pr-2 pointer-events-none">
                                                <Search className="w-5 h-5 text-gray-400 me-2" />
                                            </div>
                                            <Input
                                                value={selectedFacility ? selectedFacility['اسم_المؤسسة'] : center}
                                                readOnly
                                                placeholder={isLoadingFacilities ? L("جاري التحميل...", "Loading…") : (!locality ? L("اختر المحلية أولاً", "Choose the locality first") : L("اضغط للبحث عن المؤسسة...", "Tap to find the facility…"))}
                                                className="cursor-pointer bg-white pr-10" 
                                                disabled={isLoadingFacilities || !locality || isSaving}
                                            />
                                        </div>
                                        <FieldError show={fe('center')}>{reqMsg}</FieldError>
                                    </FormGroup></div>
                                )
                            )}
                            
                            {(isIccm || isCpcm || isProgramManagement || fromProgram) ? (
                                 <FormGroup label={L("اسم المشارك", "Participant name")}>
                                    <Input
                                        disabled={isSaving || !locality}
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder={L("أدخل الاسم الرباعي للمشارك", "Participant's full name")}
                                    />
                                </FormGroup>
                            ) : (
                                <div {...markWrap('name')}><FormGroup label={L("اسم المشارك", "Participant name")}>
                                    <CreatableNameInput
                                        value={name}
                                        onChange={setName}
                                        onSelect={handleHealthWorkerSelect}
                                        options={existingStaffOptions}
                                        disabled={!selectedFacility || selectedFacility.id.startsWith('pending_') || isSaving} 
                                    />
                                     {isEditingExistingWorker && <p className="text-sm text-blue-600 mt-1">{L('تعديل بيانات الموظف الحالي.', 'Editing an existing staff member.')}</p>}
                                     {!selectedFacility && !isLoadingFacilities && locality && <p className="text-sm text-orange-600 mt-1">{L('اختر مؤسسة للبحث عن الكوادر الحالية.', 'Choose a facility to pick from its staff.')}</p>}
                                     {existingStaffOptions.some(w => alreadyInCourse(w)) && (
                                        <p className="text-xs text-slate-500 mt-1">{L('في هذه الدورة مسبقاً من كوادر المؤسسة: ', 'Already in this course from this facility: ')}{existingStaffOptions.filter(w => alreadyInCourse(w)).map(w => w.name).join(isAr ? '، ' : ', ')}</p>
                                     )}
                                     <FieldError show={fe('name')}>{reqMsg}</FieldError>
                                </FormGroup></div>
                            )}

                            <NameLanguageFields name={name} nameEn={nameEn} nameAr={nameAr} setNameEn={setNameEn} setNameAr={setNameAr} disabled={isSaving} L={L} />

                            <div {...markWrap('job')}><FormGroup label={L("المسمى الوظيفي", "Job title")}>
                                 <Select disabled={isEditingExistingWorker || isSaving} value={job} onChange={(e) => setJob(e.target.value)}>
                                    <option value="">{L("— اختر المسمى الوظيفي —", "— Choose job title —")}</option>
                                    {jobTitleOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                                    <option value="Other">{L("أخرى", "Other")}</option>
                                </Select>
                                <FieldError show={fe('job')}>{reqMsg}</FieldError>
                            </FormGroup></div>
                            {job === 'Other' && (
                                <FormGroup label={L("حدد المسمى الوظيفي", "Specify job title")}>
                                    <Input disabled={isEditingExistingWorker || isSaving} value={otherJobTitle} onChange={(e) => setOtherJobTitle(e.target.value)} placeholder={L("الرجاء التحديد", "Please specify")} />
                                </FormGroup>
                            )}

                            <div {...markWrap('phone')}><FormGroup label={L("رقم الهاتف", "Phone number")}>
                                <Input disabled={isSaving} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={tidyPhone} dir="ltr" className="text-start" placeholder="09xxxxxxxx" />
                                {phoneTooShort && <p className="text-xs font-semibold text-amber-700">⚠ {L('الرقم قصير، تأكد منه', 'This number looks too short')}</p>}
                                <FieldError show={fe('phone')}>{reqMsg}</FieldError>
                            </FormGroup></div>
                            {duplicateOf && (
                                <div className="md:col-span-2 lg:col-span-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                                    ⚠ {L(`${duplicateOf.name} مسجل مسبقاً في هذه الدورة`, `${duplicateOf.name} is already in this course`)}{duplicateOf.group ? ` (${L('المجموعة', 'Group')} ${groupShort(duplicateOf.group)})` : ''}
                                </div>
                            )}
                            <FormGroup label={L("البريد الإلكتروني (اختياري)", "Email (optional)")}><Input disabled={isSaving} type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" className="text-start" /></FormGroup>
                        </div>
                    </div>
                    )}

                    {/* --- القسم 2: التقييم والاختبارات --- */}
                    {showTestScores && stepId === 'training' && (
                        <div className="mb-6 p-4 border rounded-md bg-gray-50/50">
                            <h3 className="text-lg font-bold mb-4 text-blue-700 border-b pb-2">{L("التقييم والاختبارات", "Tests")}</h3>
                            <div className="grid md:grid-cols-2 gap-6">
                                <FormGroup label={L("درجة الاختبار القبلي (%)", "Pre-test score (%)")}><Input disabled={isSaving} type="number" inputMode="decimal" min="0" max="100" value={preTestScore} onChange={(e) => setPreTestScore(e.target.value)} /></FormGroup>
                                <FormGroup label={L("درجة الاختبار البعدي (%)", "Post-test score (%)")}><Input disabled={isSaving} type="number" inputMode="decimal" min="0" max="100" value={postTestScore} onChange={(e) => setPostTestScore(e.target.value)} /></FormGroup>
                            </div>
                        </div>
                    )}

                    {/* --- القسم 3: بيانات التدريب والمؤسسة --- */}
                    {(isImnci || isIccm || isCpcm || isEtat || isEenc || isSsnc) && stepId === 'training' && (
                        <div className="mb-6">
                            <h3 className="text-lg font-bold mb-4 text-blue-700 border-b pb-2">{L("بيانات التدريب وإحصائيات الكوادر", "Training and staff numbers")}</h3>
                            <div className="grid md:grid-cols-1 gap-6">
                                
                                {(isImnci || isIccm || isCpcm) && (
                                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                                        <FormGroup label={L(`هل تم التدريب مسبقاً في ${(isIccm || isCpcm) ? course.course_type : 'العلاج المتكامل (IMNCI)'}؟`, `Trained in ${(isIccm || isCpcm) ? course.course_type : 'IMNCI'} before?`)}>
                                            <YesNo disabled={isEditingExistingWorker || isSaving} value={trainedIMNCI} onChange={setTrainedIMNCI} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        {trainedIMNCI === 'yes' && <FormGroup label={L("تاريخ آخر تدريب", "Last training date")}><Input disabled={isEditingExistingWorker || isSaving} type="date" value={lastTrainIMNCI} onChange={(e) => setLastTrainIMNCI(e.target.value)}/></FormGroup>}
                                    </div>
                                )}
                                
                                {isImnci && (
                                    <div>
                                        <h4 className="text-lg font-semibold mb-4 text-sky-800 bg-sky-50 px-4 py-2 border border-sky-100 rounded-md">{L("إحصائية الكوادر الطبية بالمؤسسة", "Medical staff at the facility")}</h4>
                                        <div className="overflow-x-auto bg-white border border-gray-200 rounded shadow-sm mb-6">
                                            <table className="min-w-full border-collapse text-sm text-center">
                                                <thead className="bg-sky-100/50">
                                                    <tr>
                                                        <th className="border p-2 text-start text-sky-800 w-1/3">{L('الوصف الوظيفي', 'Job')}</th>
                                                        <th className="border p-2 text-sky-800 w-1/3">{L('العدد الكلي الموجود', 'Total')}</th>
                                                        <th className="border p-2 text-sky-800 w-1/3">{L('المدربين على العلاج المتكامل', 'Trained in IMNCI')}</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    <tr className="hover:bg-gray-50">
                                                        <td className="border p-3 font-medium text-gray-700 text-start">{L('طبيب', 'Doctor')}</td>
                                                        <td className="border p-2">
                                                            <Input disabled={isSaving} type="number" inputMode="decimal" value={imnciDoctorsTotal} onChange={(e) => setImnciDoctorsTotal(e.target.value)} min="0" />
                                                        </td>
                                                        <td className="border p-2">
                                                            <Input disabled={isSaving} type="number" inputMode="decimal" value={imnciDoctorsTrained} onChange={(e) => setImnciDoctorsTrained(e.target.value)} min="0" />
                                                        </td>
                                                    </tr>
                                                    <tr className="hover:bg-gray-50">
                                                        <td className="border p-3 font-medium text-gray-700 text-start">{L('مساعد طبي', 'Medical assistant')}</td>
                                                        <td className="border p-2">
                                                            <Input disabled={isSaving} type="number" inputMode="decimal" value={imnciMedicalAssistantsTotal} onChange={(e) => setImnciMedicalAssistantsTotal(e.target.value)} min="0" />
                                                        </td>
                                                        <td className="border p-2">
                                                            <Input disabled={isSaving} type="number" inputMode="decimal" value={imnciMedicalAssistantsTrained} onChange={(e) => setImnciMedicalAssistantsTrained(e.target.value)} min="0" />
                                                        </td>
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                                
                                {(isIccm || isCpcm) && (
                                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                                        <FormGroup label={L("أقرب مؤسسة صحية", "Nearest health facility")}>
                                            <Input disabled={isSaving} value={nearestHealthFacility} onChange={(e) => setNearestHealthFacility(e.target.value)} placeholder={L("اسم أقرب مؤسسة", "Nearest facility name")} />
                                        </FormGroup>
                                        <FormGroup label={L("الساعات للوصول للمؤسسة (سيراً على الأقدام)", "Hours to reach the facility (walking)")}>
                                            <Input disabled={isSaving} type="number" inputMode="decimal" min="0" value={hoursToFacility} onChange={(e) => setHoursToFacility(e.target.value)} placeholder={L("مثال: 2.5", "e.g. 2.5")} />
                                        </FormGroup>
                                    </div>
                                )}

                                {isEtat && (
                                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                                        <FormGroup label={L("نوع المستشفى", "Hospital type")}>
                                            <Select disabled={isSaving} value={hospitalTypeEtat} onChange={e => setHospitalTypeEtat(e.target.value)}>
                                                <option value="">{L("— اختر النوع —", "— Choose type —")}</option>
                                                <option value="Pediatric Hospital">مستشفى أطفال</option>
                                                <option value="Pediatric Department in General Hospital">قسم أطفال في مستشفى عام</option>
                                                <option value="Rural Hospital">مستشفى ريفي</option>
                                                <option value="other">أخرى</option>
                                           </Select>
                                        </FormGroup>
                                        <FormGroup label={L("هل تم التدريب مسبقاً على ETAT؟", "Trained in ETAT before?")}>
                                            <YesNo disabled={isSaving} value={trainedEtat} onChange={setTrainedEtat} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        {trainedEtat === 'yes' && <FormGroup label={L("تاريخ آخر تدريب (ETAT)", "Last ETAT training date")}><Input disabled={isSaving} type="date" value={lastTrainEtat} onChange={(e) => setLastTrainEtat(e.target.value)} /></FormGroup>}
                                        <FormGroup label={L("هل يوجد نظام فرز (Triage)؟", "Triage system?")}>
                                            <YesNo disabled={isSaving} value={hasTriageSystem} onChange={setHasTriageSystem} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        <FormGroup label={L("هل يوجد مركز استقرار سوء التغذية؟", "Malnutrition stabilization centre?")}>
                                            <YesNo disabled={isSaving} value={hasStabilizationCenter} onChange={setHasStabilizationCenter} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        <FormGroup label={L("هل توجد غرفة العناية المتوسطة (HDU)؟", "High dependency unit (HDU)?")}>
                                            <YesNo disabled={isSaving} value={hasHdu} onChange={setHasHdu} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        <FormGroup label={`عدد الـ (${professionalCategory}) في الطوارئ`}><Input disabled={isSaving} type="number" inputMode="decimal" min="0" value={numStaffInEr} onChange={e => setNumStaffInEr(e.target.value)} /></FormGroup>
                                        <FormGroup label={`عدد الـ (${professionalCategory}) المدربين على ETAT`}><Input disabled={isSaving} type="number" inputMode="decimal" min="0" value={numStaffTrainedInEtat} onChange={e => setNumStaffTrainedInEtat(e.target.value)} /></FormGroup>
                                    </div>
                                )}

                                {(isEenc || isSsnc) && (
                                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                                        <FormGroup label={L("نوع المستشفى", "Hospital type")}>
                                            <Select disabled={isSaving} value={hospitalTypeEenc} onChange={e => setHospitalTypeEenc(e.target.value)}>
                                                <option value="">{L("— اختر النوع —", "— Choose type —")}</option>
                                                <option value="Comprehensive EmONC">طوارئ توليد شاملة (Comprehensive EmONC)</option>
                                                <option value="Basic EmONC">طوارئ توليد أساسية (Basic EmONC)</option>
                                                <option value="other">أخرى (حدد)</option>
                                            </Select>
                                        </FormGroup>
                                        {hospitalTypeEenc === 'other' && <FormGroup label={L("حدد نوع المستشفى", "Specify hospital type")}><Input disabled={isSaving} value={otherHospitalTypeEenc} onChange={e => setOtherHospitalTypeEenc(e.target.value)} /></FormGroup>}
                                        <FormGroup label={`هل تم التدريب مسبقاً على ${isEenc ? 'EENC/EmONC' : 'SSNC'}؟`}>
                                            <YesNo disabled={isSaving} value={trainedEENC} onChange={setTrainedEENC} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        {trainedEENC === 'yes' && <FormGroup label={`تاريخ آخر تدريب (${isEenc ? 'EENC/EmONC' : 'SSNC'})`}><Input disabled={isSaving} type="date" value={lastTrainEENC} onChange={(e) => setLastTrainEENC(e.target.value)} /></FormGroup>}
                                        <FormGroup label={L("هل توجد وحدة رعاية حديثي الولادة الخاصة (SNCU)؟", "Special newborn care unit (SNCU)?")}>
                                            <YesNo disabled={isSaving} value={hasSncu} onChange={setHasSncu} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        <FormGroup label={L("هل يوجد مركز تغذية الرضع (IYCF)؟", "IYCF centre?")}>
                                            <YesNo disabled={isSaving} value={hasIycfCenter} onChange={setHasIycfCenter} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        <FormGroup label={L("هل توجد غرفة رعاية الكنغر؟", "Kangaroo care room?")}>
                                            <YesNo disabled={isSaving} value={hasKangaroo} onChange={setHasKangaroo} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>

                                        <FormGroup label={`عدد الـ (${professionalCategory}) في غرفة الولادة`}><Input disabled={isSaving} type="number" inputMode="decimal" min="0" value={numStaffInDelivery} onChange={e => setNumStaffInDelivery(e.target.value)} /></FormGroup>
                                        <FormGroup label={`عدد الـ (${professionalCategory}) المدربين على ${isEenc ? 'EENC/EmONC' : 'SSNC'}`}><Input disabled={isSaving} type="number" inputMode="decimal" min="0" value={numStaffTrainedInEenc} onChange={e => setNumStaffTrainedInEenc(e.target.value)} /></FormGroup>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* --- القسم 4: معدات وخدمات المؤسسة (مخصص لـ IMNCI) --- */}
                    {isImnci && stepId === 'facility' && (
                        <FormSection
                            tone="slate"
                            title={L('معدات وخدمات المؤسسة', 'Facility equipment and services')}
                            open={facilitySectionOpen}
                            onToggle={() => setFacilityOpen(!facilitySectionOpen)}
                            complete={facilityAlreadyFilled}
                            summary={facilityAlreadyFilled ? L(`مكتملة لهذه المؤسسة${facilityUpdatedAt ? ` · آخر تحديث ${facilityUpdatedAt}` : ''} · اضغط للتحديث`, `Already filled for this facility${facilityUpdatedAt ? ` · last updated ${facilityUpdatedAt}` : ''} · tap to update`) : ''}
                        >
                        <div className="space-y-6">
                            
                            {/* 1. المعدات وأدوات العمل */}
                            <div className="p-4 border rounded-md bg-gray-50">
                                <h3 className="text-lg font-bold mb-4 text-blue-700 border-b pb-2">{L("المعدات وأدوات العمل", "Equipment")}</h3>
                                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <FormGroup label={L("ميزان وزن", "Weighing scale")}>
                                        <YesNo disabled={isSaving} value={hasWeightScale} onChange={setHasWeightScale} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                    <FormGroup label={L("ميزان طول", "Height board")}>
                                        <YesNo disabled={isSaving} value={hasHeightScale} onChange={setHasHeightScale} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                    <FormGroup label={L("ميزان حرارة", "Thermometer")}>
                                        <YesNo disabled={isSaving} value={hasThermometer} onChange={setHasThermometer} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                    <FormGroup label={L("ساعة مؤقتة (Timer)", "Timer")}>
                                        <YesNo disabled={isSaving} value={hasTimer} onChange={setHasTimer} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                    <FormGroup label={L("هل يوجد سجل العلاج المتكامل (IMNCI)؟", "IMNCI register?")}>
                                        <YesNo disabled={isSaving} value={hasImnciRegister} onChange={setHasImnciRegister} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                    <FormGroup label={L("هل يوجد كتيب اللوحات؟", "Chart booklet?")}>
                                        <YesNo disabled={isSaving} value={hasChartBooklet} onChange={setHasChartBooklet} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                </div>
                            </div>

                            {/* 2. الخدمات */}
                            <div className="p-4 border rounded-md bg-gray-50">
                                <h3 className="text-lg font-bold mb-4 text-blue-700 border-b pb-2">{L("الخدمات", "Services")}</h3>
                                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <FormGroup label={L("هل يوجد ركن إرواء (ORS)؟", "ORS corner?")}>
                                        <YesNo disabled={isSaving} value={hasORS} onChange={setHasORS} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                    <FormGroup label={L("خدمة مراقبة النمو", "Growth monitoring service")}>
                                        <YesNo disabled={isSaving} value={hasGrowthMonitoring} onChange={setHasGrowthMonitoring} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                    </FormGroup>
                                    
                                    <div>
                                        <FormGroup label={L("هل توجد خدمة التغذية العلاجية؟", "Therapeutic feeding service available?")}>
                                            <YesNo disabled={isSaving} value={hasNutri} onChange={setHasNutri} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        {hasNutri === 'no' && <div className="mt-2"><FormGroup label={L("أقرب مركز تغذية علاجية؟", "Nearest therapeutic feeding centre?")}><Input disabled={isSaving} value={nearestNutri} onChange={e => setNearestNutri(e.target.value)} /></FormGroup></div>}
                                    </div>

                                    <div>
                                        <FormGroup label={L("هل توجد خدمة التحصين؟", "Immunization service available?")}>
                                            <YesNo disabled={isSaving} value={hasImm} onChange={setHasImm} yes={L("نعم", "Yes")} no={L("لا", "No")} />
                                        </FormGroup>
                                        {hasImm === 'no' && <div className="mt-2"><FormGroup label={L("أقرب مركز تحصين؟", "Nearest immunization centre?")}><Input disabled={isSaving} value={nearestImm} onChange={e => setNearestImm(e.target.value)} /></FormGroup></div>}
                                    </div>
                                </div>
                            </div>

                        </div>
                        </FormSection>
                    )}

                </StepForm>
                </div>
            </Card>
        </div>
    );
}

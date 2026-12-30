import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { subCourseKindOf, subCourseLabel, subCourseKey, isRenamedSubCourse, isEencKind } from '../utils/subCourseKinds.js';
import { createRoot } from 'react-dom/client';
import html2canvas from '../utils/html2canvasLight';
import jsPDF from "jspdf";
import { QRCodeCanvas } from 'qrcode.react';

// 🟢 NEW: Capacitor Native Imports
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';

// Common Components & Icons
import { 
    Button, Card, EmptyState, PageHeader, 
    Spinner, Table, Modal, CardBody, CardFooter, FormGroup, Select, Input, FilterPanel
} from './CommonComponents'; 
import { Award, FileSignature, Users, Stamp, CheckCircle, Settings, Upload, ArrowLeft, Plus, Trash2, Layers, Eye, Download, RefreshCw, X, AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react'; 

// Data & Firebase
import {
    STATE_LOCALITIES, isBuiltinSubCourse, certificateApprovalState, certificateSubCourseOf,
    staleCertificateParticipants,
    certificateDirectorName,
    certificateDirectorSignature,
    CERT_LANGUAGES, ALL_SUB_COURSES, NO_SUB_COURSE,
    certificateApprovedFor, certificateApprovedLanguages, certificateFullyApproved,
    mergeCertificateApprovalScopes, participantNameIn
} from './constants'; 
import { db } from '../firebase'; 
import { collection, query, where, getDocs, doc, updateDoc, getDoc, setDoc, deleteDoc, serverTimestamp, deleteField, FieldPath } from 'firebase/firestore'; 
import { useDataCache } from '../DataContext';
import { 
    getParticipantById, 
    getCourseById, 
    listAllParticipantsForCourse, 
    listFederalCoordinators, 
    unapproveCourseCertificates, 
    recordCertificateApprovals,
    approveParticipantCertificate,
    clearCertificateApprovals,
    uploadFile 
} from '../data.js';
import { notify, confirmDialog } from './dialogs';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { publicBaseUrl } from '../utils/publicLink';
import { withoutPractice } from '../utils/practiceParticipants';
import {
    downloadJobs, announceJobs, nextCertificateJobId,
    subscribeCertificateDownloads, cancelCertificateDownload, dismissCertificateDownload,
} from '../utils/certificateDownloads';
import { courseStateText, courseLocationText } from './constants';
import { useSubCourses, loadSubCourses } from '../hooks/useSubCourses';
export { subscribeCertificateDownloads, cancelCertificateDownload, dismissCertificateDownload };

// -----------------------------------------------------------------------------
// HELPER FUNCTIONS
// -----------------------------------------------------------------------------

const getArabicMonthName = (monthIndex) => {
    const months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
    return months[monthIndex];
};

const getEnglishMonthName = (monthIndex) => {
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return months[monthIndex];
};

const getDayWithSuffix = (day) => {
    let suffix;
    if (day > 3 && day < 21) suffix = 'th';
    else {
        switch (day % 10) {
            case 1: suffix = 'st'; break;
            case 2: suffix = 'nd'; break;
            case 3: suffix = 'rd'; break;
            default: suffix = 'th';
        }
    }
    return `${day}<sup style="font-size: 0.6em; line-height: 0;">${suffix}</sup>`;
};

/**
 * Formats an explicit start/end pair chosen from the calendar, using exactly the
 * same conventions as the auto-computed course date: ordinal suffixes in English,
 * Arabic month names in Arabic, and a collapsed month or year when both dates
 * share one. Returns an HTML string. `endISO` may be omitted for a single day.
 */
const formatCertificateDateRange = (startISO, endISO, isArabic) => {
    const parse = (iso) => {
        if (!iso || typeof iso !== 'string') return null;
        const [y, m, d] = iso.split('-').map(Number);
        if (!y || !m || !d) return null;
        const dt = new Date(Date.UTC(y, m - 1, d));
        return Number.isNaN(dt.getTime()) ? null : dt;
    };

    const s = parse(startISO);
    if (!s) return '';
    const e = parse(endISO) || s;

    const sd = s.getUTCDate(), sm = s.getUTCMonth(), sy = s.getUTCFullYear();
    const ed = e.getUTCDate(), em = e.getUTCMonth(), ey = e.getUTCFullYear();
    const sameDay = sd === ed && sm === em && sy === ey;

    if (isArabic) {
        const sMon = getArabicMonthName(sm), eMon = getArabicMonthName(em);
        if (sameDay) return `${sd} ${sMon} ${sy}`;
        if (sm === em && sy === ey) return `${sd} - ${ed} ${sMon} ${sy}`;
        if (sy === ey) return `${sd} ${sMon} - ${ed} ${eMon} ${ey}`;
        return `${sd} ${sMon} ${sy} - ${ed} ${eMon} ${ey}`;
    }

    const sMon = getEnglishMonthName(sm), eMon = getEnglishMonthName(em);
    const sDay = getDayWithSuffix(sd), eDay = getDayWithSuffix(ed);
    if (sameDay) return `${sDay} ${sMon} ${sy}`;
    if (sm === em && sy === ey) return `${sDay} - ${eDay} ${sMon} ${sy}`;
    if (sy === ey) return `${sDay} ${sMon} - ${eDay} ${eMon} ${ey}`;
    return `${sDay} ${sMon} ${sy} - ${eDay} ${eMon} ${ey}`;
};

/**
 * Normalises a participant name for printing: each of the name parts (Sudanese
 * names usually run to four) gets one leading capital and the rest lower case,
 * so records entered as "AHMED MOHAMED ALI HASSAN" or "ahmed mohamed ali hassan"
 * both print as "Ahmed Mohamed Ali Hassan".
 *
 * Compound parts joined by a hyphen or apostrophe are capitalised on both sides
 * of the joiner, which matters for transliterated names — "abdel-rahman" becomes
 * "Abdel-Rahman", not "Abdel-rahman". Runs of whitespace collapse to one space.
 *
 * Arabic script has no letter case, so this is effectively a whitespace tidy for
 * Arabic names and safe to apply in both languages.
 *
 * Note this deliberately lower-cases the rest of every part, exactly as asked,
 * so an intentional inner capital ("McDonald") would print as "Mcdonald". Tick
 * "Keep name exactly as entered" on the Participant name element for such cases.
 */
export const normalizeParticipantName = (raw) => {
    if (!raw || typeof raw !== 'string') return raw || '';

    const capitalisePart = (part) =>
        part.charAt(0).toLocaleUpperCase() + part.slice(1).toLocaleLowerCase();

    return raw
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .map(word =>
            // Keep the joiners by capturing them in the split.
            word
                .split(/([-'’])/)
                .map(part => (/^[-'’]$/.test(part) || part === '' ? part : capitalisePart(part)))
                .join('')
        )
        .join(' ');
};

/** Adds (duration - 1) days to an ISO date, for prefilling the end-date picker. */
const addDaysISO = (startISO, days) => {
    if (!startISO) return '';
    const [y, m, d] = startISO.split('-').map(Number);
    if (!y || !m || !d) return '';
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
};

const getCertificateCourseTitle = (courseType, language = 'en', subCourse = '') => {
    const normalizedType = courseType ? courseType.trim() : '';
    const isEencSub = normalizedType === 'EmONC' && isEencKind(subCourse);

    if (language === 'ar') {
        if (isEencSub) return 'الرعاية الضرورية المبكرة للاطفال حديثي الولادة';

        switch (normalizedType) {
            case 'ICCM': return 'العلاج المتكامل للأطفال أقل من 5 سنوات في المجتمع';
            case 'IMNCI': return 'العلاج المتكامل للاطفال اقل من 5 سنوات (IMNCI)';
            case 'ETAT': return 'الفرز والتقييم والعلاج للاطفال اقل من 5 سنوات (ETAT)';
            case 'EENC': return 'الرعاية الضرورية المبكرة لحديثي الولادة (EENC)';
            case 'IPC': return 'مكافحة العدوى (وحدة حديثي الولادة)';
            case 'Small & Sick Newborn': return 'رعاية الاطفال حديثي الولادة المرضى والصغار';
            case 'Program Management': return 'إدارة برنامج صحة الطفل';
            case 'Comprehensive Package For Community Midwives': return 'الحزمة الشاملة لقابلات المجتمع';
            default: return normalizedType;
        }
    }

    if (isEencSub) return 'Early Essential Newborn Care';

    switch (normalizedType) {
        case 'IMNCI': return 'Integrated Management of Newborn and Childhood Illnesses (IMNCI)';
        case 'ICCM': return 'Integrated Community case management for under 5 children (iCCM)';
        case 'ETAT': return 'Emergency Triage, Assessment & Treatment (ETAT)';
        case 'EENC': return 'Early Essential Newborn Care (EENC)';
        case 'IPC': return 'Infection Prevention & Control (Neonatal Unit)';
        case 'Small & Sick Newborn': return 'Small & Sick Newborn Case Management';
        case 'Program Management': return 'Program Management';
        case 'Comprehensive Package For Community Midwives': return 'Comprehensive Package For Community Midwives';
        default: return normalizedType;
    }
};

// The Arabic line printed for a sub-course with fixed wording. A sub-course the
// managers added or renamed prints under the name they gave it.
const FIXED_SUB_COURSE_AR = {
    'portable warmer training': 'التدريب على المدفأة المحمولة',
    'cpap training': 'التدريب على جهاز CPAP',
    'kangaroo mother care': 'رعاية الأم الكنغر (KMC)',
    'module (1) emergency and essential newborn care': 'الوحدة (1) الطوارئ والرعاية الأساسية لحديثي الولادة',
    'module (2) special newborn care': 'الوحدة (2) رعاية حديثي الولادة الخاصة',
    'module (3) intensive newborn care': 'الوحدة (3) العناية المكثفة لحديثي الولادة',
    'eenc orientation': 'ورشة تنويرية',
    'eenc mentorship': 'ورشة ارشاد سريري',
    'eenc tot': 'ورشة تدريب مدربين',
};
const subCourseLineAr = (name, courseType) => {
    const shown = subCourseLabel(name, courseType);
    if (isRenamedSubCourse(name, courseType)) return shown;
    if (courseType === 'Program Management') {
        if (name.includes('IMNCI implementation operational Guide')) return 'دورة تدريب المدريبين على الدليل التشغيلي لتطبيق العلاج المتكامل في مؤسسات الرعاية الصحية الأساسية';
        if (subCourseKindOf(name, courseType) === 'etat_operational_guide') return 'التدريب على الدليل التشغيلي للفرز والتقييم والمعالجة الطارئة للأطفال';
        if (name.includes('planning, Monitoring and evaluation')) return 'التخطيط والمتابعة والتقييم';
    }
    return FIXED_SUB_COURSE_AR[subCourseKey(name)] || shown;
};

const fetchArabicNameHelper = async (cachedList, collectionName, englishName, fieldName, specificId = null) => {
    if (specificId) {
        if (cachedList && cachedList.length > 0) {
            const match = cachedList.find(item => item.id === specificId);
            if (match && match[fieldName]) return match[fieldName];
        }
        try {
            const docSnap = await getDoc(doc(db, collectionName, specificId));
            if (docSnap.exists() && docSnap.data()[fieldName]) return docSnap.data()[fieldName];
        } catch (e) { console.error("Error fetching Arabic name by ID", e); }
    }

    if (!englishName) return null;
    const searchName = englishName.trim().toLowerCase();
    const cleanSearchName = searchName.replace(/^dr\.?\s*/i, '').trim();

    if (cachedList && cachedList.length > 0) {
        const match = cachedList.find(item => {
            const itemName = (item.name || '').trim().toLowerCase();
            const cleanItemName = itemName.replace(/^dr\.?\s*/i, '').trim();
            return itemName === searchName || cleanItemName === cleanSearchName;
        });
        if (match && match[fieldName]) return match[fieldName];
    }

    try {
        let q = query(collection(db, collectionName), where("name", "==", englishName.trim()));
        let snapshot = await getDocs(q);

        if (snapshot.empty) {
            q = query(collection(db, collectionName), where("name", "==", `Dr. ${englishName.trim()}`));
            snapshot = await getDocs(q);
        }

        if (snapshot.empty) {
            q = query(collection(db, collectionName), where("name", "==", `Dr ${englishName.trim()}`));
            snapshot = await getDocs(q);
        }

        if (snapshot.empty) {
            const stripped = englishName.trim().replace(/^Dr\.?\s*/i, '').trim();
            q = query(collection(db, collectionName), where("name", "==", stripped));
            snapshot = await getDocs(q);
        }

        if (!snapshot.empty) {
            return snapshot.docs[0].data()[fieldName] || null;
        } else {
            const allDocsSnapshot = await getDocs(collection(db, collectionName));
            const match = allDocsSnapshot.docs.find(doc => {
                const itemName = (doc.data().name || '').trim().toLowerCase();
                const cleanItemName = itemName.replace(/^dr\.?\s*/i, '').trim();
                return itemName === searchName || cleanItemName === cleanSearchName;
            });
            if (match && match.data()[fieldName]) return match.data()[fieldName];
        }
    } catch (error) { console.error(`Error fetching Arabic name from ${collectionName}:`, error); }
    return null;
};

const imageUrlToBase64 = async (url) => {
    if (!url) return null;
    // Already inline (a signature encoded client-side) — nothing to fetch.
    if (/^data:/i.test(url)) return url;
    try {
        const response = await fetch(url);
        const blob = await response.blob();
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch (error) {
        console.error("Error converting image to base64:", error);
        return null; 
    }
};

// -----------------------------------------------------------------------------
// SIGNATURE / STAMP HANDLING — NO FIREBASE STORAGE
//
// Signatures and stamps are never uploaded to Firebase Storage. A Storage object
// gets a permanent, unauthenticated download URL: anyone who ever sees that link
// keeps a working copy of an official signature even after the certificate is
// revoked, and it cannot be protected by Firestore rules. Instead the image is
// downscaled and encoded in the browser and the resulting data URL is written
// into the course document, so it is covered by the same Firestore rules as the
// rest of the course, is delivered only to users who can already read that
// course, and disappears the instant the field is cleared on revoke.
//
// The cost is the 1 MiB Firestore document ceiling, so images are aggressively
// shrunk and each one is size-checked before it can be stored.
// -----------------------------------------------------------------------------

// Keep well under the 1 MiB document limit: several signatures, a stamp and the
// rest of the course data all share one document.
const MAX_SIGNATURE_BYTES = 150 * 1024;
const SIGNATURE_MAX_DIM = 1000;
// Firestore hard-limits a document to 1 MiB; stop well short of it.
const MAX_CUSTOM_CERT_BYTES = 700 * 1024;

/**
 * Reads an image file and returns a downscaled PNG data URL. PNG (not JPEG) so
 * that a signature scanned on a transparent background stays transparent and
 * does not print as a white box over the certificate border.
 */
export const fileToSignatureDataUrl = (file, maxDim = SIGNATURE_MAX_DIM) => new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file provided.'));
    if (!/^image\//i.test(file.type)) return reject(new Error('Please choose an image file (PNG or JPEG).'));

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('That file is not a readable image.'));
        img.onload = () => {
            const sizeOf = (url) => Math.ceil((url.length - (url.indexOf(',') + 1)) * 0.75);
            // Draw at a given max dimension; optionally posterize colours and make
            // near-white pixels transparent so the PNG compresses far better.
            const render = (dim, simplify, mime = 'image/png', quality = 1) => {
                const scale = Math.min(1, dim / Math.max(img.width, img.height));
                const w = Math.max(1, Math.round(img.width * scale));
                const h = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, 0, 0, w, h);
                if (simplify) {
                    // Soft white-background removal: near-white becomes transparent,
                    // ink keeps its exact colour, edges fade smoothly (no jagged halo).
                    const data = ctx.getImageData(0, 0, w, h);
                    const px = data.data;
                    for (let i = 0; i < px.length; i += 4) {
                        const lum = Math.min(px[i], px[i + 1], px[i + 2]);
                        const keep = lum >= 238 ? 0 : lum <= 195 ? 1 : (238 - lum) / 43;
                        px[i + 3] = Math.round(px[i + 3] * keep);
                        if (simplify === 2) {
                            px[i] = px[i] & 0xC0;
                            px[i + 1] = px[i + 1] & 0xC0;
                            px[i + 2] = px[i + 2] & 0xC0;
                        }
                    }
                    ctx.putImageData(data, 0, 0);
                }
                const out = canvas.toDataURL(mime, quality);
                return out.startsWith('data:' + mime) ? out : null;
            };

            // Shrink automatically until it fits instead of rejecting the upload.
            // Order matters: keep full resolution and lossless PNG when it fits, then
            // high-quality WebP (keeps transparency, far smaller), and only then
            // reduce the size or simplify colours.
            const attempts = [];
            const dims = [maxDim, 800, 640, 500, 400].filter((d, i, arr) => d <= maxDim && arr.indexOf(d) === i);
            // 1) white background removed (lossless PNG), full resolution first
            for (const dim of dims) attempts.push([dim, 1, 'image/png', 1]);
            // 2) background removed + high-quality WebP
            for (const dim of dims) for (const q of [0.98, 0.92]) attempts.push([dim, 1, 'image/webp', q]);
            // 3) last resort: also reduce colours
            for (const dim of dims) attempts.push([dim, 2, 'image/png', 1]);
            let dataUrl = null;
            try {
                for (const [dim, simplify, mime, q] of attempts) {
                    const candidate = render(dim, simplify, mime, q);
                    if (candidate && sizeOf(candidate) <= MAX_SIGNATURE_BYTES) { dataUrl = candidate; break; }
                }
            } catch (err) {
                return reject(new Error('Could not process that image.'));
            }
            if (!dataUrl) {
                return reject(new Error(
                    'That image could not be reduced enough to store securely. ' +
                    'Please crop it tightly around the signature before uploading.'
                ));
            }
            resolve(dataUrl);
        };
        img.src = reader.result;
    };
    reader.readAsDataURL(file);
});

// Logos are decorative and go to Storage, but a phone photo of a logo can be
// several MB, which slows every certificate render and can hit the upload
// limit. Anything larger than LOGO_MAX_DIM is scaled down (lossless PNG, so
// transparency and sharp edges survive); smaller files are uploaded untouched.
const LOGO_MAX_DIM = 1600;
export const shrinkLogoFile = (file) => new Promise((resolve) => {
    if (!file || !/^image\/(png|jpe?g|webp)$/i.test(file.type)) return resolve(file);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, LOGO_MAX_DIM / Math.max(img.width, img.height));
        if (scale >= 1) return resolve(file);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
            if (!blob || blob.size >= file.size) return resolve(file);
            resolve(new File([blob], (file.name || 'logo').replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' }));
        }, 'image/png');
    };
    img.src = url;
});

// Firestore refuses a document over 1 MiB. Signature images are stored inside
// the course record, so check the record's size before writing one more.
const COURSE_DOC_SAFE_BYTES = 950 * 1024;
const approxDocBytes = (obj) => {
    try { return new Blob([JSON.stringify(obj)]).size; } catch { return 0; }
};

/** Every field that can hold a signature or stamp image, across both storage shapes. */
export const SIGNATURE_FIELDS = {
    courseLevel: [
        'approvedByManagerSignatureUrl',
        'approvedDirectorSignatureUrl',
        'approvedProgramStampUrl',
        'approvedThirdPartySignatureUrl',
        'approvedFourthPartySignatureUrl'
    ],
    customLevel: ['thirdPartySignatureUrl', 'fourthPartySignatureUrl']
};

// -----------------------------------------------------------------------------
// CERTIFICATE CUSTOMIZATION DEFAULTS & SHARED RESOLVERS
// -----------------------------------------------------------------------------

export const CERT_DEFAULTS = {
    honorificEn: 'Dr.',
    honorificAr: 'د.',
    directorRoleEn: 'Course Director',
    directorRoleAr: 'مدير الدورة',
    managerRoleEn: 'National Program Manager',
    managerRoleAr: 'مدير البرنامج',
    thirdPartyRoleEn: 'Partner Representative',
    thirdPartyRoleAr: 'ممثل الجهة الشريكة',
    fourthPartyRoleEn: 'Partner Representative',
    fourthPartyRoleAr: 'ممثل الجهة الشريكة',
    placeLabelEn: 'Place : ',
    placeLabelAr: 'المكان : ',
    dateLabelEn: 'Date : ',
    dateLabelAr: 'التاريخ : ',
    signatureTop: 175,
    stampTop: 162,
    stampLeft: 50,
    stampWidth: 40,
    stampOpacity: 0.9,
    // Vertical position (mm from the top of the 210mm page) of every block.
    logoTop: 25,
    headerTop: 14,
    titleTop: 60,
    nameTop: 90,
    completionTop: 108,
    courseTitleTop: 120,
    subCourseTop: 135,
    placeDateTop: 148,
    qrTop: 60,
    // Horizontal centre (% of the 297mm page width) and block width (% of page).
    headerLeft: 50, headerWidth: 100,
    titleLeft: 50, titleWidth: 100,
    nameLeft: 50, nameWidth: 80,
    completionLeft: 50, completionWidth: 66,
    courseTitleLeft: 50, courseTitleWidth: 93,
    subCourseLeft: 50, subCourseWidth: 100,
    placeDateLeft: 50, placeDateWidth: 100,
    qrLeft: 87.4,
    qrSize: 87,
    // Logo group centres (%) and per-image heights (mm). Each of the four logos
    // can also be placed on its own with logo1Top / logo1Left ... logo4Top /
    // logo4Left. When those are blank the logo falls back to the shared logoTop
    // and to its group centre, so templates saved before per-logo positioning
    // keep exactly the layout they had.
    logoGroup1Left: 16, logoGroup2Left: 84,
    logoSpread: 5.5,
    logoHeight1: 30, logoHeight2: 35,
    logoHeight3: 30, logoHeight4: 30,
    // Colours.
    headerColor: '#000000',
    titleColor: '#FF0000',
    nameColor: '#000000',
    completionColor: '#000000',
    courseTitleColor: '#FF0000',
    subCourseColor: '#000000',
    placeDateColor: '#000000',
    placeDateLabelColor: '#FF0000',
    signatureColor: '#000000',
    nameRuleColor: '#000000',
    // Signature IMAGE box inside each block (mm). Shared defaults; each of the
    // four signatures can override any of them.
    signatureImageWidth: 30,
    signatureImageHeight: 20,
    // Distance the image is lifted above the block baseline. 9mm parks the scan
    // right on top of the signatory's name instead of floating above it. Each
    // block can override it with e.g. managerSignatureImageBottom.
    signatureImageBottom: 9,
    signatureImageOffsetX: 0,
    // Optional footer stating the printed page needs the physical seal.
    sealNoticeEn: 'This certificate is not valid without the official seal.',
    sealNoticeAr: 'هذه الشهادة غير صالحة بدون الختم الرسمي.',
    sealNoticeTop: 200,
    sealNoticeLeft: 50,
    sealNoticeWidth: 80,
    sealNoticeFontSize: 12,
    sealNoticeColor: '#555555',
    // Font sizes (px) for the editable titles on the certificate.
    headerFontSizeEn: 24,
    headerFontSizeAr: 22,
    titleFontSize: 60,
    nameFontSize: 35,
    completionFontSize: 22,
    courseTitleFontSize: 28,
    subCourseFontSize: 20,
    placeDateFontSize: 24,
    signatureNameFontSize: 20,
    signatureRoleFontSize: 20,
    // Width (mm) of each signature block. Any single block can override the
    // shared value with managerSignatureWidth / directorSignatureWidth /
    // thirdSignatureWidth / fourthSignatureWidth, its own row height with
    // <block>SignatureTop, and its own text sizes with
    // <block>SignatureNameFontSize / <block>SignatureRoleFontSize.
    signatureWidth: 90,
    thirdSignatureWidth: 80
};

// Fixed wording printed when a text box is left blank. The designer shows it
// in the box so it can be edited instead of typed again from scratch.
export const TEXT_DEFAULTS = {
    headerAr: "جمهورية السودان\nوزارة الصحة الاتحادية\nالإدارة العامة للرعاية الصحية الاساسية\nإدارة صحة الأم والطفل\nالبرنامج القومي لصحة الطفل",
    headerEn: "Republic of Sudan\nFederal Ministry of Health\nDirectorate General of PHC\nMaternal and Child Health Directorate\nNational Child Health Program",
    titleAr: 'شهادة',
    titleEn: 'CERTIFICATE',
    completionTextAr: 'أكمل/ت بنجاح الدورة التدريبية على : ',
    completionTextEn: 'Has successfully completed:'
};

// -----------------------------------------------------------------------------
// LOGO SLOTS
// The certificate carries four logos. Each is positioned independently; a blank
// per-logo value falls back to the group centre it belongs to, which is what
// every previously saved template relies on.
// -----------------------------------------------------------------------------

export const LOGO_SLOTS = [
    { n: 1, imageKey: 'logoTopRight1', label: 'Logo 1', heightKey: 'logoHeight1', groupKey: 'logoGroup1Left', side: -1, defaultName: 'FMOH' },
    { n: 2, imageKey: 'logoTopRight2', label: 'Logo 2', heightKey: 'logoHeight2', groupKey: 'logoGroup1Left', side: 1, defaultName: 'NCHP' },
    { n: 3, imageKey: 'logoTopLeft1', label: 'Logo 3', heightKey: 'logoHeight3', groupKey: 'logoGroup2Left', side: -1, defaultName: 'WHO' },
    { n: 4, imageKey: 'logoTopLeft2', label: 'Logo 4', heightKey: 'logoHeight4', groupKey: 'logoGroup2Left', side: 1, defaultName: 'UNICEF' }
];

// Shared numeric reader: an explicit 0 is honoured, blank/garbage falls back.
const cfgNum = (raw, fallback) => {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
};

/** Vertical position a logo uses when it has no value of its own. */
export const defaultLogoTop = (cfg = {}) => cfgNum(cfg.logoTop, CERT_DEFAULTS.logoTop);

// Arabic certificates mirror the English logo order: FMOH is first on the LEFT
// in English and first on the RIGHT in Arabic. Each language keeps its own
// horizontal keys (logo1Left / logo1LeftAr, logoGroup1Left / logoGroup1LeftAr);
// a blank Arabic value is the mirror image (100 − x) of the English one.
const clampPct = (v) => Math.min(100, Math.max(0, v));

/** The key that stores a logo's horizontal centre for this language. */
export const logoLeftKey = (slot, isArabic = false) => `logo${slot.n}Left${isArabic ? 'Ar' : ''}`;

/** A logo pair's centre for this language (Arabic mirrors English unless set). */
export const logoGroupLeft = (cfg = {}, groupKey, isArabic = false) => {
    const en = cfgNum(cfg[groupKey], CERT_DEFAULTS[groupKey]);
    return isArabic ? cfgNum(cfg[`${groupKey}Ar`], 100 - en) : en;
};

/** Horizontal centre (% of page width) a logo uses when it has none of its own. */
export const defaultLogoLeft = (cfg = {}, slot, isArabic = false) => {
    const spread = cfgNum(cfg.logoSpread, CERT_DEFAULTS.logoSpread);
    if (!isArabic) return clampPct(logoGroupLeft(cfg, slot.groupKey) + slot.side * spread);
    // A logo moved in English lands in the mirrored spot in Arabic.
    const enOwn = cfgNum(cfg[`logo${slot.n}Left`], null);
    if (enOwn !== null) return clampPct(100 - enOwn);
    // Inside a pair the order flips too, so the first logo is on the right.
    return clampPct(logoGroupLeft(cfg, slot.groupKey, true) - slot.side * spread);
};

/** Extra logos: the key for this language, and the Arabic mirror default. */
export const xlogoLeftKey = (id, isArabic = false) => `xlogo_${id}_Left${isArabic ? 'Ar' : ''}`;
export const defaultXlogoLeft = (cfg = {}, id, isArabic = false) => {
    const en = cfgNum(cfg[`xlogo_${id}_Left`], 50);
    return isArabic ? clampPct(100 - en) : en;
};

// -----------------------------------------------------------------------------
// EXTRA LOGOS
// Any number of additional logos can be added on top of the four built-in
// slots. They are stored as flat keys so the designer's element table can drive
// them exactly like every other element:
//   extraLogoIds: ['k3x9aa', ...]
//   xlogo_<id>_Src / _Top / _Left / _LeftAr / _Height / _Label / _Hidden
// A logo with no image yet is a PLACEHOLDER: it shows as a dashed box in the
// designer so it can be positioned first, and prints nothing.
// -----------------------------------------------------------------------------

export const EXTRA_LOGO_DEFAULT_HEIGHT = 25;
export const xlogoKey = (id, prop) => `xlogo_${id}_${prop}`;
const EXTRA_LOGO_SRC_RE = /^xlogo_.+_Src$/;
export const newExtraLogoId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
const getExtraLogoIds = (cfg) => (Array.isArray(cfg?.extraLogoIds) ? cfg.extraLogoIds.filter(Boolean) : []);

// -----------------------------------------------------------------------------
// -----------------------------------------------------------------------------
// TEMPLATE LAYERS: GENERAL → COURSE TYPE → SUB-COURSE → COURSE → PARTICIPANT
//
// A certificate is built from up to five layers, each overriding the one
// before it field by field:
//   1. the GENERAL template        certificateTemplates/general
//   2. the COURSE-TYPE template    certificateTemplates/type_<courseType>
//   3. the SUB-COURSE template     certificateTemplates/sub_<courseType>__<subCourse>
//   4. the course's own overrides  courses/<id>.customCertificate
//                                  (and .customCertificateBySub per sub-course)
//   5. one participant's own       courses/<id>.customCertificateByParticipant
//      design. Kept on the course, not on the participant: participant records
//      can be written without signing in, so anyone could reword a certificate.
// A blank value in a higher layer means "inherit", so a course only has to store
// what is genuinely different about it.
//
// Signature images, dates and place are never stored in a shared template:
// signatures because one scan must not silently print on every course (see the
// signature-handling notes below), dates and place because they belong to a
// single course. The general template also leaves course names alone.
// -----------------------------------------------------------------------------

export const CERT_TEMPLATES_COLLECTION = 'certificateTemplates';
export const GENERAL_TEMPLATE_ID = 'general';
export const courseTypeTemplateId = (courseType) => `type_${encodeURIComponent((courseType || '').trim())}`;
export const subCourseTemplateId = (courseType, subCourse) =>
    `sub_${encodeURIComponent((courseType || '').trim())}__${encodeURIComponent((subCourse || '').trim())}`;

export const TEMPLATE_EXCLUDED_KEYS = [
    'thirdPartySignatureUrl', 'fourthPartySignatureUrl',
    'dateStart', 'dateEnd', 'dateEn', 'dateAr',
    'placeEn', 'placeAr'
];
export const GENERAL_TEMPLATE_EXCLUDED_KEYS = [
    ...TEMPLATE_EXCLUDED_KEYS,
    'courseTitleEn', 'courseTitleAr', 'subCourseEn', 'subCourseAr'
];

const isBlank = (v) => v === '' || v === undefined || v === null;

/**
 * Layers configs left to right. Blank values never override. extraLogoIds is a
 * union, so a course keeps the logos its templates add (it can hide one with
 * xlogo_<id>_Hidden, but not delete it).
 */
export const mergeCertificateConfigs = (...layers) => {
    const out = {};
    const ids = [];
    layers.forEach(layer => {
        if (!layer || typeof layer !== 'object') return;
        Object.entries(layer).forEach(([k, v]) => {
            if (k === 'extraLogoIds') {
                if (Array.isArray(v)) v.forEach(id => { if (id && !ids.includes(id)) ids.push(id); });
                return;
            }
            if (isBlank(v)) return;
            out[k] = v;
        });
    });
    if (ids.length) out.extraLogoIds = ids;
    return out;
};

/** Removes blanks (and, for shared templates, course-only keys) before saving. */
export const cleanCertificateConfig = (cfg = {}, scopeKind = 'course') => {
    const excluded = scopeKind === 'general'
        ? GENERAL_TEMPLATE_EXCLUDED_KEYS
        : (scopeKind === 'courseType' || scopeKind === 'subCourse') ? TEMPLATE_EXCLUDED_KEYS : [];
    const out = {};
    Object.entries(cfg).forEach(([k, v]) => {
        if (excluded.includes(k)) return;
        if (k === 'extraLogoIds') {
            const ids = Array.isArray(v) ? v.filter(Boolean) : [];
            if (ids.length) out.extraLogoIds = ids;
            return;
        }
        if (isBlank(v)) return;
        out[k] = v;
    });
    // In a shared template, drop keys of extra logos that were deleted. A course
    // layer keeps them all, because it may be hiding a logo a template adds.
    if (scopeKind !== 'course') {
        const live = new Set(out.extraLogoIds || []);
        Object.keys(out).forEach(k => {
            const m = k.match(/^xlogo_(.+)_(Src|Top|Left|LeftAr|Height|Label|Hidden)$/);
            if (m && !live.has(m[1])) delete out[k];
        });
    }
    return out;
};

// Short-lived cache so a bulk run of 40 certificates reads each template once.
const TEMPLATE_CACHE_TTL = 60 * 1000;
const templateCache = new Map();
export const invalidateCertificateTemplateCache = () => templateCache.clear();

const readTemplateDoc = async (id) => {
    const hit = templateCache.get(id);
    if (hit && Date.now() - hit.at < TEMPLATE_CACHE_TTL) return hit.data;
    try {
        const snap = await getDoc(doc(db, CERT_TEMPLATES_COLLECTION, id));
        const data = snap.exists() ? snap.data() : null;
        templateCache.set(id, { at: Date.now(), data });
        return data;
    } catch (error) {
        // Offline, or rules deny the read: print from the course alone.
        console.warn(`[Certificate] Could not read template "${id}".`, error);
        return hit ? hit.data : null;
    }
};

/** The config a course inherits before its own overrides (general + its type + sub-course). */
export const loadInheritedCertificateConfig = async (courseType, subCourse = null) => {
    const [general, typed, sub] = await Promise.all([
        readTemplateDoc(GENERAL_TEMPLATE_ID),
        courseType ? readTemplateDoc(courseTypeTemplateId(courseType)) : Promise.resolve(null),
        (courseType && subCourse) ? readTemplateDoc(subCourseTemplateId(courseType, subCourse)) : Promise.resolve(null)
    ]);
    // Cleaned on read as well as on save, so a template edited by hand in the
    // console still can't put a signature or a date on every course.
    return mergeCertificateConfigs(
        cleanCertificateConfig(general?.config || {}, 'general'),
        cleanCertificateConfig(typed?.config || {}, 'courseType'),
        cleanCertificateConfig(sub?.config || {}, 'subCourse')
    );
};

// A course's own draft for one sub-course sits on top of its own draft for
// all sub-courses: course.customCertificateBySub = { [subCourse]: config }.
const sameSubName = (a, b) => String(a ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === String(b ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
export const subCourseOwnConfig = (course, subCourse) => {
    const map = course?.customCertificateBySub;
    if (!subCourse || !map || typeof map !== 'object') return {};
    const key = Object.keys(map).find(k => sameSubName(k, subCourse));
    return key !== undefined ? (map[key] || {}) : {};
};
/** The key a sub-course's draft is stored under (reuses an existing spelling). */
export const subCourseOwnKey = (course, subCourse) => {
    const map = course?.customCertificateBySub || {};
    return Object.keys(map).find(k => sameSubName(k, subCourse)) ?? String(subCourse || '').trim();
};

/** One participant's own design: course.customCertificateByParticipant = { [participantId]: config }. */
export const participantOwnConfig = (course, participantId) =>
    (participantId && course?.customCertificateByParticipant?.[participantId]) || {};

/** Puts a participant's own design on top of an already layered course. */
export const applyParticipantDesign = (course, participantId) => {
    const own = participantOwnConfig(course, participantId);
    if (!Object.keys(own).length) return course;
    return { ...course, customCertificate: mergeCertificateConfigs(course.customCertificate, own) };
};

/** Returns the course with customCertificate replaced by the fully layered config. */
export const applyCertificateTemplates = async (course, subCourse = null) => {
    if (!course) return course;
    const own = course.__ownCustomCertificate !== undefined ? course.__ownCustomCertificate : (course.customCertificate || {});
    const resolvedSub = subCourse
        || course.director_imci_sub_type
        || course.facilitatorAssignments?.find(a => a?.imci_sub_type)?.imci_sub_type
        || null;
    const inherited = await loadInheritedCertificateConfig(course.course_type, resolvedSub);
    return {
        ...course,
        __ownCustomCertificate: own,
        __certResolvedSub: resolvedSub,
        customCertificate: mergeCertificateConfigs(inherited, own, subCourseOwnConfig(course, resolvedSub))
    };
};

/** Same layering, synchronously, from template docs already in memory. */
export const layerCourseWithTemplates = (course, templateDocs = {}, subCourse = null) => {
    if (!course) return course;
    const resolvedSub = subCourse
        || course.director_imci_sub_type
        || course.facilitatorAssignments?.find(a => a?.imci_sub_type)?.imci_sub_type
        || null;
    const subDoc = (course.course_type && resolvedSub)
        ? templateDocs[subCourseTemplateId(course.course_type, resolvedSub)]
        : null;

    return {
        ...course,
        customCertificate: mergeCertificateConfigs(
            cleanCertificateConfig(templateDocs[GENERAL_TEMPLATE_ID]?.config || {}, 'general'),
            course.course_type ? cleanCertificateConfig(templateDocs[courseTypeTemplateId(course.course_type)]?.config || {}, 'courseType') : null,
            subDoc ? cleanCertificateConfig(subDoc?.config || {}, 'subCourse') : null,
            course.customCertificate,
            subCourseOwnConfig(course, resolvedSub)
        )
    };
};

/**
 * A stand-in course for previewing a shared template. Uses the most recent real
 * course of that type for realistic titles, but strips every signature, stamp
 * and override so nothing course-specific leaks into (or can be deleted from)
 * the template designer.
 */
export const buildTemplateSampleCourse = (courseType, allCourses = [], subCourse = null) => {
    const candidates = (allCourses || [])
        .filter(c => !c.isDeleted && (!courseType || c.course_type === courseType))
        .sort((a, b) => new Date(b.start_date || 0) - new Date(a.start_date || 0));
    const base = candidates[0] ? { ...candidates[0] } : {};
    [
        ...SIGNATURE_FIELDS.courseLevel,
        'approvedThirdPartyName', 'approvedThirdPartyRole',
        'approvedFourthPartyName', 'approvedFourthPartyRole',
        'customCertificate'
    ].forEach(k => { delete base[k]; });
    return {
        ...base,
        id: base.id || 'template-sample',
        course_type: courseType || base.course_type || 'IMNCI',
        ...(subCourse ? { director_imci_sub_type: subCourse } : {}),
        __templateSample: true
    };
};

// Assets stored on the custom template that must be inlined before html2canvas runs.
const CUSTOM_ASSET_KEYS = [
    'logoTopRight1', 'logoTopRight2', 'logoTopLeft1', 'logoTopLeft2',
    'thirdPartySignatureUrl', 'fourthPartySignatureUrl'
];

// Strips an existing honorific only when it is unambiguous ("Dr." / "Dr " / "د.").
const stripHonorific = (name) => (name || '').trim().replace(/^(dr\.\s*|dr\s+|د\.\s*)/i, '').trim();

const applyHonorific = (name, honorific) => {
    const clean = stripHonorific(name);
    if (!clean) return '';
    if (!honorific) return clean;
    return `${honorific} ${clean}`;
};

const firstFilled = (...values) => {
    for (const v of values) {
        if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return '';
};

/**
 * Single source of truth for who signs a certificate. Used by the template,
 * by the approval confirmation dialog, and when writing approval data to Firestore,
 * so all three always agree.
 */
export const resolveCertificateSignatories = (course = {}, fallbackManagerName = '', extra = {}) => {
    const cfg = course.customCertificate || {};
    const { directorNameAr = null, programManagerNameAr = null } = extra;

    const courseDirector = certificateDirectorName(course);
    const courseManager = firstFilled(course.approvedByManagerName, course.program_manager, fallbackManagerName);

    const honorificEn = cfg.hideHonorific ? '' : firstFilled(cfg.honorificEn, CERT_DEFAULTS.honorificEn);
    const honorificAr = cfg.hideHonorific ? '' : firstFilled(cfg.honorificAr, CERT_DEFAULTS.honorificAr);

    // Course director: Always get the name of the course director from the course first.
    // When a template is saved with a director name, it becomes the default fallback if the course itself has none.
    const directorEn = firstFilled(courseDirector, cfg.directorTitleEn);
    const directorAr = firstFilled(directorNameAr, cfg.directorTitleAr, courseDirector, cfg.directorTitleEn);

    // Program manager: Always get the name from the course / manager fallback, falling back to template manager if blank.
    const managerEn = firstFilled(courseManager, cfg.managerTitleEn);
    const managerAr = firstFilled(programManagerNameAr, cfg.managerTitleAr, courseManager, cfg.managerTitleEn);

    // --- THIRD SIGNATORY VISIBILITY ---
    // Content-driven, NOT flag-driven. Previously this required cfg.thirdPartyEnabled
    // to be truthy, so if that single boolean was ever lost (dropped on save, absent on
    // an older course document, or written before the toggle existed) the whole block
    // vanished even though the name/role/signature were all sitting right there in the
    // document. Now: if there is a name or a signature image, it prints. The toggle is
    // honoured only as an explicit "off", so unchecking it still removes the block.
    const thirdPartyHasContent = !!firstFilled(
        cfg.thirdPartyNameEn, cfg.thirdPartyNameAr, cfg.thirdPartySignatureUrl,
        course.approvedThirdPartyName, course.approvedThirdPartySignatureUrl
    );
    const thirdPartyExplicitlyOff = cfg.thirdPartyEnabled === false || !!cfg.hideThirdParty;
    const thirdPartyEnabled = thirdPartyHasContent && !thirdPartyExplicitlyOff;

    // Fourth signatory — same content-driven rule as the third.
    const fourthPartyHasContent = !!firstFilled(
        cfg.fourthPartyNameEn, cfg.fourthPartyNameAr, cfg.fourthPartySignatureUrl,
        course.approvedFourthPartyName, course.approvedFourthPartySignatureUrl
    );
    const fourthPartyExplicitlyOff = cfg.fourthPartyEnabled === false || !!cfg.hideFourthParty;
    const fourthPartyEnabled = fourthPartyHasContent && !fourthPartyExplicitlyOff;

    return {
        // Raw names (no honorific) — safe to store in Firestore.
        directorEn,
        directorAr,
        managerEn,
        managerAr,
        // Display names (honorific applied, never duplicated).
        directorDisplayEn: applyHonorific(directorEn, honorificEn),
        directorDisplayAr: applyHonorific(directorAr, honorificAr),
        managerDisplayEn: applyHonorific(managerEn, honorificEn),
        managerDisplayAr: applyHonorific(managerAr, honorificAr),
        // Role captions.
        directorRoleEn: firstFilled(cfg.directorRoleEn, CERT_DEFAULTS.directorRoleEn),
        directorRoleAr: firstFilled(cfg.directorRoleAr, CERT_DEFAULTS.directorRoleAr),
        managerRoleEn: firstFilled(cfg.managerRoleEn, CERT_DEFAULTS.managerRoleEn),
        managerRoleAr: firstFilled(cfg.managerRoleAr, CERT_DEFAULTS.managerRoleAr),
        // Third signatory (centre bottom).
        thirdPartyEnabled,
        thirdPartyEn: firstFilled(cfg.thirdPartyNameEn, cfg.thirdPartyNameAr, course.approvedThirdPartyName),
        thirdPartyAr: firstFilled(cfg.thirdPartyNameAr, cfg.thirdPartyNameEn, course.approvedThirdPartyName),
        thirdPartyRoleEn: firstFilled(cfg.thirdPartyRoleEn, course.approvedThirdPartyRole, CERT_DEFAULTS.thirdPartyRoleEn),
        thirdPartyRoleAr: firstFilled(cfg.thirdPartyRoleAr, course.approvedThirdPartyRole, CERT_DEFAULTS.thirdPartyRoleAr),
        thirdPartySignatureUrl: cfg.thirdPartySignatureUrl || course.approvedThirdPartySignatureUrl || '',

        // Fourth signatory.
        fourthPartyEnabled,
        fourthPartyEn: firstFilled(cfg.fourthPartyNameEn, cfg.fourthPartyNameAr, course.approvedFourthPartyName),
        fourthPartyAr: firstFilled(cfg.fourthPartyNameAr, cfg.fourthPartyNameEn, course.approvedFourthPartyName),
        fourthPartyRoleEn: firstFilled(cfg.fourthPartyRoleEn, course.approvedFourthPartyRole, CERT_DEFAULTS.fourthPartyRoleEn),
        fourthPartyRoleAr: firstFilled(cfg.fourthPartyRoleAr, course.approvedFourthPartyRole, CERT_DEFAULTS.fourthPartyRoleAr),
        fourthPartySignatureUrl: cfg.fourthPartySignatureUrl || course.approvedFourthPartySignatureUrl || '',
        // Visibility flags.
        hideDirector: !!cfg.hideDirector,
        hideManager: !!cfg.hideManager,
        hideThirdParty: thirdPartyExplicitlyOff,
        thirdPartyHasContent,
        hideFourthParty: fourthPartyExplicitlyOff,
        fourthPartyHasContent,
        // Which fields came from the custom template (used to badge the approval dialog).
        overrides: {
            directorEn: !!firstFilled(cfg.directorTitleEn) && !courseDirector,
            directorAr: !!firstFilled(cfg.directorTitleAr) && !directorNameAr,
            managerEn: !!firstFilled(cfg.managerTitleEn) && !courseManager,
            managerAr: !!firstFilled(cfg.managerTitleAr) && !programManagerNameAr,
            directorRoleEn: !!firstFilled(cfg.directorRoleEn),
            directorRoleAr: !!firstFilled(cfg.directorRoleAr),
            managerRoleEn: !!firstFilled(cfg.managerRoleEn),
            managerRoleAr: !!firstFilled(cfg.managerRoleAr)
        }
    };
};

/**
 * The course object handed to the generators comes from the app's in-memory /
 * offline course cache (DataContext), which is populated by delta sync. If that
 * cached copy is stale or was written before a field existed, customCertificate
 * (and with it the third signature) silently goes missing at render time even
 * though the document in Firestore is correct.
 *
 * So: always re-read the course document before drawing, and let the server copy
 * win. Falls back to the passed-in object when offline or on any error.
 */
const loadAuthoritativeCourse = async (course, subCourse = null) => {
    if (!course) return course;
    if (course.__certCourseResolved) {
        // A batch resolves the course once; a participant in another
        // sub-course is layered again (from cache) with that sub-course's
        // template and the course's own draft for it.
        if (!subCourse || sameSubName(subCourse, course.__certResolvedSub)) return course;
        return { ...(await applyCertificateTemplates(course, subCourse)), __certCourseResolved: true };
    }
    let base = course;
    if (course.id) {
        try {
            const fresh = await getCourseById(course.id, navigator.onLine ? 'default' : 'cache');
            // A fresh read carries the course's OWN overrides, so any previously
            // layered copy is discarded and the templates are applied again.
            if (fresh) base = { ...course, ...fresh, __ownCustomCertificate: undefined };
        } catch (error) {
            console.warn('[Certificate] Could not re-read course from Firestore; using the cached copy.', error);
        }
    }
    // General template → course-type template → sub-course template → this course.
    const layered = await applyCertificateTemplates(base, subCourse);
    return { ...layered, __certCourseResolved: true };
};

/** Prints exactly what the third signature resolved to, so a blank one is diagnosable. */
const logThirdPartyDiagnostics = (course) => {
    const cfg = course?.customCertificate || {};
    const sig = resolveCertificateSignatories(course || {});
    console.info('[Certificate] third signature →', {
        customCertificatePresent: !!course?.customCertificate,
        thirdPartyEnabledFlag: cfg.thirdPartyEnabled,
        nameEn: cfg.thirdPartyNameEn || '(empty)',
        nameAr: cfg.thirdPartyNameAr || '(empty)',
        signatureImage: cfg.thirdPartySignatureUrl ? 'yes' : 'no',
        approvedFallbackName: course?.approvedThirdPartyName || '(none)',
        WILL_PRINT: sig.thirdPartyEnabled
    });
    if (!sig.thirdPartyEnabled) {
        console.warn('[Certificate] The third signature will NOT print. If you entered a name in the customizer, the course document does not contain it — check courses/' + (course?.id || '?') + ' → customCertificate in Firestore.');
    }
};

/** Inlines every remote custom asset as base64 so html2canvas can rasterise it. */
const resolveCustomAssets = async (course) => {
    const cfg = course?.customCertificate;
    if (!cfg) return course;

    const resolved = { ...cfg };
    const keys = [...CUSTOM_ASSET_KEYS, ...Object.keys(cfg).filter(k => EXTRA_LOGO_SRC_RE.test(k))];
    await Promise.all(keys.map(async (key) => {
        const value = cfg[key];
        if (value && /^https?:\/\//i.test(value)) {
            const base64 = await imageUrlToBase64(value);
            if (base64) resolved[key] = base64;
        }
    }));

    return { ...course, customCertificate: resolved };
};

// -----------------------------------------------------------------------------
// COMPONENT: SignatureBlock (shared by all three signatories)
// -----------------------------------------------------------------------------

const SignatureBlock = ({ signatureUrl, name, role, positionStyle, nameFontSize = 20, roleFontSize = 20, nameColor = '#000000', roleColor = null, imgWidth = 30, imgHeight = 20, imgBottom = 12, imgOffsetX = 0 }) => (
    <div style={{ position: 'absolute', textAlign: 'center', fontWeight: 'bold', zIndex: 2, ...positionStyle }}>
        <div style={{ position: 'relative' }}>
            {signatureUrl && (
                <img
                    src={signatureUrl}
                    alt="Signature"
                    crossOrigin="anonymous"
                    style={{
                        display: 'block', margin: '0 auto', position: 'absolute', zIndex: 1,
                        maxWidth: `${imgWidth}mm`,
                        maxHeight: `${imgHeight}mm`,
                        bottom: `${imgBottom}mm`,
                        left: '50%',
                        transform: `translateX(calc(-50% + ${imgOffsetX}mm))`
                    }}
                />
            )}
            <div style={{ marginBottom: '1mm', position: 'relative', zIndex: 2, fontSize: `${nameFontSize}px`, lineHeight: 1.25, color: nameColor }}>{name}</div>
            <div style={{ fontSize: `${roleFontSize}px`, lineHeight: 1.25, color: roleColor || nameColor }}>{role}</div>
        </div>
    </div>
);

// -----------------------------------------------------------------------------
// COMPONENT: CertificateTemplate (FULLY CUSTOMIZABLE)
// -----------------------------------------------------------------------------

const CertificateTemplate = React.memo(function CertificateTemplate({ 
    course, participant, federalProgramManagerName, participantSubCourse, language = 'en',
    directorNameAr, programManagerNameAr, programManagerSignatureUrl, directorName, directorSignatureUrl,  
    programStampUrl, thirdPartySignatureUrl: approvedThirdPartySignature = null,
    fourthPartySignatureUrl: approvedFourthPartySignature = null, isTemplate = false,
    showPlaceholders = false
}) {
    const isArabic = language === 'ar';
    const courseType = course.course_type ? course.course_type.trim() : '';
    
    // --- CUSTOMIZATION CONFIG ---
    const customConfig = course.customCertificate || {};
    
    // Fallbacks to default logos if none provided in custom config
    const logoTopRight1 = customConfig.logoTopRight1 || "/certificate/fmoh-logo.jpg";
    const logoTopRight2 = customConfig.logoTopRight2 || "/certificate/ch-logo.png";
    const logoTopLeft1 = customConfig.logoTopLeft1 || "/certificate/who-logo.png";
    const logoTopLeft2 = customConfig.logoTopLeft2 || "/certificate/unicef-logo.png";

    // Text overrides
    const headerAr = customConfig.headerAr || TEXT_DEFAULTS.headerAr;
    const headerEn = customConfig.headerEn || TEXT_DEFAULTS.headerEn;
    const titleCert = isArabic ? (customConfig.titleAr || TEXT_DEFAULTS.titleAr) : (customConfig.titleEn || TEXT_DEFAULTS.titleEn);
    const completionText = isArabic ? (customConfig.completionTextAr || TEXT_DEFAULTS.completionTextAr) : (customConfig.completionTextEn || TEXT_DEFAULTS.completionTextEn);

    // Course Titles
    let baseCourseTitle = getCertificateCourseTitle(courseType, language, participantSubCourse);
    if (isArabic && customConfig.courseTitleAr) baseCourseTitle = customConfig.courseTitleAr;
    if (!isArabic && customConfig.courseTitleEn) baseCourseTitle = customConfig.courseTitleEn;
    
    let displaySubCourse = participantSubCourse;
    if (participantSubCourse) {
        const isRefreshment = courseType === 'IMNCI' && subCourseKindOf(participantSubCourse, courseType) === 'refresher';

        if (isArabic) {
            if (customConfig.subCourseAr) displaySubCourse = customConfig.subCourseAr;
            else if (courseType === 'ICCM') displaySubCourse = "تدريب العامل الصحي المجتمعي";
            else if (courseType === 'IMNCI') displaySubCourse = isRefreshment ? "ورشة تنشيطية" : "المعالجة القياسية للاطفال اقل من 5 سنوات";
            else if (courseType === 'Comprehensive Package For Community Midwives') displaySubCourse = "الرعاية الضرورية للاطفال حديثي الولادة + مساعدة الأطفال حديثي الولادة على التنفس";
            else displaySubCourse = subCourseLineAr(participantSubCourse, courseType);
        } else {
            if (customConfig.subCourseEn) displaySubCourse = customConfig.subCourseEn;
            else if (isRefreshment) displaySubCourse = "IMNCI refreshment course";
            else displaySubCourse = subCourseLabel(participantSubCourse, courseType);
        }
    } else {
        // No sub-course on the participant record. A line typed in the customizer
        // still prints, and falls back to the other language so one entry is
        // enough when the wording is the same in both.
        displaySubCourse = isArabic
            ? (customConfig.subCourseAr || customConfig.subCourseEn || '')
            : (customConfig.subCourseEn || customConfig.subCourseAr || '');
    }

    // Sub-course line mode:
    //   'auto'       participant's sub-course, or the typed text if any (default,
    //                keeps every existing certificate unchanged)
    //   'customOnly' only the text typed in the designer; the participant's
    //                sub-course is ignored
    //   'hide'       never printed
    const subCourseMode = customConfig.subCourseMode || 'auto';
    if (subCourseMode === 'hide') {
        displaySubCourse = '';
    } else if (subCourseMode === 'customOnly') {
        displaySubCourse = isArabic
            ? (customConfig.subCourseAr || customConfig.subCourseEn || '')
            : (customConfig.subCourseEn || customConfig.subCourseAr || '');
    }

    let stateDisplay = course.state || '';
    if (isArabic) {
        if (course.states && Array.isArray(course.states)) stateDisplay = course.states.map(s => STATE_LOCALITIES[s] ? STATE_LOCALITIES[s].ar : s).join('، ');
        else if (STATE_LOCALITIES[course.state]) stateDisplay = STATE_LOCALITIES[course.state].ar;
    } else {
        if (course.states && Array.isArray(course.states)) stateDisplay = course.states.join(', ');
    }

    // A course in more than one state is printed as "Multiple states".
    if (courseStateText(course, 'en') === 'Multiple states') stateDisplay = courseStateText(course, isArabic ? 'ar' : 'en');

    const hallDisplay = (!isArabic && course.hall_english) ? course.hall_english : (course.hall || '');
    const computedLocation = hallDisplay ? `${stateDisplay} - ${hallDisplay}` : stateDisplay;

    // --- PLACE (custom overridable) ---
    const placeOverride = isArabic ? customConfig.placeAr : customConfig.placeEn;
    const displayPlace = (placeOverride && placeOverride.trim()) ? placeOverride.trim() : computedLocation;
    const placeLabel = isArabic
        ? (customConfig.placeLabelAr || CERT_DEFAULTS.placeLabelAr)
        : (customConfig.placeLabelEn || CERT_DEFAULTS.placeLabelEn);
    const showPlace = !customConfig.hidePlace && !!displayPlace;

    // --- DATE (custom overridable) ---
    let courseDate = '';
    let courseDuration = course.course_duration;
    
    if (courseType === 'IMNCI' && participantSubCourse) {
        const kind = subCourseKindOf(participantSubCourse, courseType);
        if (kind === 'full') courseDuration = 7;
        else if (kind === 'refresher') courseDuration = 3;
        // The standard list's other sub-courses print 4 days. One the managers
        // added runs as long as its course says.
        else if (isBuiltinSubCourse(courseType, participantSubCourse) || !courseDuration) courseDuration = 4;
    }
    
    if (courseDuration && course.start_date) {
        const [startYear, startMonth, startDay] = course.start_date.split('-').map(Number);
        const startDateObj = new Date(Date.UTC(startYear, startMonth - 1, startDay));
        const endDateObj = new Date(startDateObj);
        endDateObj.setUTCDate(startDateObj.getUTCDate() + (courseDuration - 1));
        
        const startDayOfMonth = startDateObj.getUTCDate();
        const startMonthIndex = startDateObj.getUTCMonth();
        const startYearNum = startDateObj.getUTCFullYear();
        const endDayOfMonth = endDateObj.getUTCDate();
        const endMonthIndex = endDateObj.getUTCMonth();
        const endYearNum = endDateObj.getUTCFullYear();

        if (isArabic) {
            const startMonthName = getArabicMonthName(startMonthIndex);
            const endMonthName = getArabicMonthName(endMonthIndex);
            if (startMonthIndex === endMonthIndex) courseDate = `${startDayOfMonth} - ${endDayOfMonth} ${startMonthName} ${startYearNum}`;
            else courseDate = `${startDayOfMonth} ${startMonthName} - ${endDayOfMonth} ${endMonthName} ${endYearNum}`;
        } else {
            const startMonthName = getEnglishMonthName(startMonthIndex);
            const endMonthName = getEnglishMonthName(endMonthIndex);
            const startDayHtml = getDayWithSuffix(startDayOfMonth);
            const endDayHtml = getDayWithSuffix(endDayOfMonth);
            if (startMonthIndex === endMonthIndex) courseDate = `${startDayHtml} - ${endDayHtml} ${startMonthName} ${startYearNum}`;
            else courseDate = `${startDayHtml} ${startMonthName} - ${endDayHtml} ${endMonthName} ${endYearNum}`;
        }
    } else {
        courseDate = course.start_date ? course.start_date.split('-').reverse().join('/') : 'N/A';
    }

    // Precedence: calendar range → free-text override → auto-computed course date.
    // The calendar range and the computed date both carry HTML (ordinal <sup>),
    // whereas a typed override is shown verbatim.
    const rangeDate = formatCertificateDateRange(customConfig.dateStart, customConfig.dateEnd, isArabic);
    const textDateOverride = isArabic ? customConfig.dateAr : customConfig.dateEn;
    const hasTextDateOverride = !!(textDateOverride && textDateOverride.trim());

    let displayDate, dateIsHtml;
    if (rangeDate) {
        displayDate = rangeDate;
        dateIsHtml = true;
    } else if (hasTextDateOverride) {
        displayDate = textDateOverride.trim();
        dateIsHtml = false;
    } else {
        displayDate = courseDate;
        dateIsHtml = true;
    }

    const dateLabel = isArabic
        ? (customConfig.dateLabelAr || CERT_DEFAULTS.dateLabelAr)
        : (customConfig.dateLabelEn || CERT_DEFAULTS.dateLabelEn);
    const showDate = !customConfig.hideDate && !!displayDate;

    const verificationUrl = isTemplate ? '' : `${publicBaseUrl()}/verify/certificate/${participant?.id}`;

    const containerStyle = { width: '297mm', height: '210mm', boxSizing: 'border-box', fontFamily: isArabic ? 'Arial, sans-serif' : 'Times New Roman, serif', color: 'black', backgroundColor: 'white', position: 'relative', direction: isArabic ? 'rtl' : 'ltr' };
    const qrContainerStyle = { position: 'absolute', top: '60mm', width: '45mm', height: 'auto', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', left: isArabic ? '15mm' : 'auto', right: isArabic ? 'auto' : '15mm' };
    const finalDirectorName = directorName || certificateDirectorName(course);
    // Drop a signature left behind by a previous course director.
    const currentDirectorSignatureUrl = (directorSignatureUrl && course && !certificateDirectorSignature({ ...course, approvedDirectorSignatureUrl: directorSignatureUrl }))
        ? null : directorSignatureUrl;

    // --- SIGNATORIES (director / manager / optional third party) ---
    const signatories = resolveCertificateSignatories(
        { ...course, director: finalDirectorName, approvedDirectorName: finalDirectorName, approvedByManagerName: federalProgramManagerName },
        federalProgramManagerName,
        { directorNameAr, programManagerNameAr }
    );

    const directorDisplayName = (isArabic ? signatories.directorDisplayAr : signatories.directorDisplayEn) || (isArabic ? 'د. ...' : 'Dr. ...');
    const directorRole = isArabic ? signatories.directorRoleAr : signatories.directorRoleEn;
    const managerDisplayName = (isArabic ? signatories.managerDisplayAr : signatories.managerDisplayEn) || (isArabic ? 'د. ...' : 'Federal Program Manager');
    const managerRole = isArabic ? signatories.managerRoleAr : signatories.managerRoleEn;

    const thirdPartyName = isArabic ? signatories.thirdPartyAr : signatories.thirdPartyEn;
    const thirdPartyRole = isArabic ? signatories.thirdPartyRoleAr : signatories.thirdPartyRoleEn;
    const thirdPartySignature = customConfig.thirdPartySignatureUrl || approvedThirdPartySignature || '';
    const showThirdParty = signatories.thirdPartyEnabled;

    // Printed name. Normalised by default; `rawParticipantName` opts out for the
    // occasional record whose capitalisation is deliberate.
    // The name in the certificate's language (English or Arabic), falling back
    // to the other language, then to the record's name (constants.js).
    const printedName = participantNameIn(participant, language);
    const participantDisplayName = customConfig.rawParticipantName
        ? printedName
        : normalizeParticipantName(printedName);

    const fourthPartyName = isArabic ? signatories.fourthPartyAr : signatories.fourthPartyEn;
    const fourthPartyRole = isArabic ? signatories.fourthPartyRoleAr : signatories.fourthPartyRoleEn;
    const fourthPartySignature = customConfig.fourthPartySignatureUrl || approvedFourthPartySignature || '';
    const showFourthParty = signatories.fourthPartyEnabled;

    // --- LAYOUT (numbers are mm, all overridable) ---
    const signatureTop = Number(customConfig.signatureTop) || CERT_DEFAULTS.signatureTop;
    const stampTop = Number(customConfig.stampTop) || (showThirdParty ? 168 : CERT_DEFAULTS.stampTop);
    const stampLeft = customConfig.stampLeft === undefined || customConfig.stampLeft === '' ? CERT_DEFAULTS.stampLeft : Number(customConfig.stampLeft);
    const stampWidth = Number(customConfig.stampWidth) || (showThirdParty ? 32 : CERT_DEFAULTS.stampWidth);
    const stampOpacity = customConfig.stampOpacity === undefined || customConfig.stampOpacity === '' ? (showThirdParty ? 0.55 : CERT_DEFAULTS.stampOpacity) : Number(customConfig.stampOpacity);

    // --- FONT SIZES (px, all overridable) ---
    const headerFontSize = Number(customConfig.headerFontSize) || (isArabic ? CERT_DEFAULTS.headerFontSizeAr : CERT_DEFAULTS.headerFontSizeEn);
    const titleFontSize = Number(customConfig.titleFontSize) || CERT_DEFAULTS.titleFontSize;
    const nameFontSize = Number(customConfig.nameFontSize) || CERT_DEFAULTS.nameFontSize;
    const completionFontSize = Number(customConfig.completionFontSize) || CERT_DEFAULTS.completionFontSize;
    const courseTitleFontSize = Number(customConfig.courseTitleFontSize) || CERT_DEFAULTS.courseTitleFontSize;
    const subCourseFontSize = Number(customConfig.subCourseFontSize) || CERT_DEFAULTS.subCourseFontSize;
    const placeDateFontSize = Number(customConfig.placeDateFontSize) || CERT_DEFAULTS.placeDateFontSize;
    const signatureNameFontSize = Number(customConfig.signatureNameFontSize) || CERT_DEFAULTS.signatureNameFontSize;
    const signatureRoleFontSize = Number(customConfig.signatureRoleFontSize) || CERT_DEFAULTS.signatureRoleFontSize;

    // --- VERTICAL POSITIONS (mm from the top of the 210mm page, all overridable) ---
    // numOr (not `Number(x) || default`) so that an explicit 0 is honoured.
    const numOr = (raw, fallback) => {
        if (raw === undefined || raw === null || raw === '') return fallback;
        const n = Number(raw);
        return Number.isFinite(n) ? n : fallback;
    };
    const logoTop = numOr(customConfig.logoTop, CERT_DEFAULTS.logoTop);
    const headerTop = numOr(customConfig.headerTop, CERT_DEFAULTS.headerTop);
    const titleTop = numOr(customConfig.titleTop, CERT_DEFAULTS.titleTop);
    const nameTop = numOr(customConfig.nameTop, CERT_DEFAULTS.nameTop);
    const completionTop = numOr(customConfig.completionTop, CERT_DEFAULTS.completionTop);
    const courseTitleTop = numOr(customConfig.courseTitleTop, CERT_DEFAULTS.courseTitleTop);
    const subCourseTop = numOr(customConfig.subCourseTop, CERT_DEFAULTS.subCourseTop);
    const placeDateTop = numOr(customConfig.placeDateTop, CERT_DEFAULTS.placeDateTop);
    const qrTop = numOr(customConfig.qrTop, CERT_DEFAULTS.qrTop);

    // --- HORIZONTAL CENTRES / WIDTHS (% of page width) ---
    const headerLeft = numOr(customConfig.headerLeft, CERT_DEFAULTS.headerLeft);
    const headerWidth = numOr(customConfig.headerWidth, CERT_DEFAULTS.headerWidth);
    const titleLeft = numOr(customConfig.titleLeft, CERT_DEFAULTS.titleLeft);
    const titleWidth = numOr(customConfig.titleWidth, CERT_DEFAULTS.titleWidth);
    const nameLeft = numOr(customConfig.nameLeft, CERT_DEFAULTS.nameLeft);
    const nameWidth = numOr(customConfig.nameWidth, CERT_DEFAULTS.nameWidth);
    const completionLeft = numOr(customConfig.completionLeft, CERT_DEFAULTS.completionLeft);
    const completionWidth = numOr(customConfig.completionWidth, CERT_DEFAULTS.completionWidth);
    const courseTitleLeft = numOr(customConfig.courseTitleLeft, CERT_DEFAULTS.courseTitleLeft);
    const courseTitleWidth = numOr(customConfig.courseTitleWidth, CERT_DEFAULTS.courseTitleWidth);
    const subCourseLeft = numOr(customConfig.subCourseLeft, CERT_DEFAULTS.subCourseLeft);
    const subCourseWidth = numOr(customConfig.subCourseWidth, CERT_DEFAULTS.subCourseWidth);
    const placeDateLeft = numOr(customConfig.placeDateLeft, CERT_DEFAULTS.placeDateLeft);
    const placeDateWidth = numOr(customConfig.placeDateWidth, CERT_DEFAULTS.placeDateWidth);
    const qrLeft = numOr(customConfig.qrLeft, isArabic ? 100 - CERT_DEFAULTS.qrLeft : CERT_DEFAULTS.qrLeft);
    const qrSize = numOr(customConfig.qrSize, CERT_DEFAULTS.qrSize);

    // Optional "seal required" footer. Off unless explicitly enabled, so existing
    // certificates are unchanged.
    const showSealNotice = !!customConfig.showSealNotice;
    const sealNoticeText = isArabic
        ? (customConfig.sealNoticeAr || CERT_DEFAULTS.sealNoticeAr)
        : (customConfig.sealNoticeEn || CERT_DEFAULTS.sealNoticeEn);
    const sealNoticeTop = numOr(customConfig.sealNoticeTop, CERT_DEFAULTS.sealNoticeTop);
    const sealNoticeLeft = numOr(customConfig.sealNoticeLeft, CERT_DEFAULTS.sealNoticeLeft);
    const sealNoticeWidth = numOr(customConfig.sealNoticeWidth, CERT_DEFAULTS.sealNoticeWidth);
    const sealNoticeFontSize = numOr(customConfig.sealNoticeFontSize, CERT_DEFAULTS.sealNoticeFontSize);

    // --- LOGOS ---
    // Every logo carries its own top, left and height. Blank values fall back to
    // the shared logo row and to the logo's group centre, so an old template is
    // rendered exactly as before until one of the logos is actually moved.
    const logoSources = {
        logoTopRight1, logoTopRight2, logoTopLeft1, logoTopLeft2
    };
    const logoBoxes = LOGO_SLOTS
        .filter(slot => !customConfig[`hideLogo${slot.n}`])
        .map(slot => ({
            slot,
            src: logoSources[slot.imageKey],
            top: numOr(customConfig[`logo${slot.n}Top`], logoTop),
            left: numOr(customConfig[logoLeftKey(slot, isArabic)], defaultLogoLeft(customConfig, slot, isArabic)),
            height: numOr(customConfig[slot.heightKey], CERT_DEFAULTS[slot.heightKey])
        }));

    // Extra logos. One without an image is a placeholder: drawn only in the
    // designer, never in a generated PDF.
    const extraLogoBoxes = getExtraLogoIds(customConfig)
        .filter(id => !customConfig[xlogoKey(id, 'Hidden')])
        .map((id, i) => ({
            id,
            src: customConfig[xlogoKey(id, 'Src')] || '',
            label: customConfig[xlogoKey(id, 'Label')] || `Logo ${LOGO_SLOTS.length + i + 1}`,
            top: numOr(customConfig[xlogoKey(id, 'Top')], logoTop),
            left: numOr(customConfig[xlogoLeftKey(id, isArabic)], defaultXlogoLeft(customConfig, id, isArabic)),
            height: numOr(customConfig[xlogoKey(id, 'Height')], EXTRA_LOGO_DEFAULT_HEIGHT)
        }));

    // --- COLOURS ---
    const col = (key) => customConfig[key] || CERT_DEFAULTS[key];
    const headerColor = col('headerColor');
    const titleColor = col('titleColor');
    const nameColor = col('nameColor');
    const nameRuleColor = col('nameRuleColor');
    const completionColor = col('completionColor');
    const courseTitleColor = col('courseTitleColor');
    const subCourseColor = col('subCourseColor');
    const placeDateColor = col('placeDateColor');
    const placeDateLabelColor = col('placeDateLabelColor');
    const signatureColor = col('signatureColor');

    // Per-signature colour, in order of specificity:
    //   this block's own colour → the shared signature colour → black.
    // Titles fall back to their own block's name colour, so setting one colour
    // still recolours the whole block.
    const sigNameColor = (block) => customConfig[`${block}SignatureColor`] || signatureColor;
    const sigRoleColor = (block) => customConfig[`${block}SignatureRoleColor`] || customConfig.signatureRoleColor || sigNameColor(block);

    // Signature IMAGE geometry: this block's own value → the shared value → the
    // built-in default. Lets one signature be scanned larger than the rest
    // without forcing every block to match.
    const sigImg = (block, prop) => numOr(
        customConfig[`${block}SignatureImage${prop}`],
        numOr(customConfig[`signatureImage${prop}`], CERT_DEFAULTS[`signatureImage${prop}`])
    );
    const sigImgProps = (block) => ({
        imgWidth: sigImg(block, 'Width'),
        imgHeight: sigImg(block, 'Height'),
        imgBottom: sigImg(block, 'Bottom'),
        imgOffsetX: sigImg(block, 'OffsetX')
    });

    // Each signature block can sit at its own height and print at its own text
    // size. Blank falls back to the shared row value, so a template that never
    // touches these is laid out exactly as before.
    const sigTopOf = (block) => numOr(customConfig[`${block}SignatureTop`], signatureTop);
    const sigNameFsOf = (block) => numOr(customConfig[`${block}SignatureNameFontSize`], signatureNameFontSize);
    const sigRoleFsOf = (block) => numOr(customConfig[`${block}SignatureRoleFontSize`], signatureRoleFontSize);

    // Centre-anchored positioning: an element sits at `left`% of the page and is
    // pulled back by half its own width, so changing `left` slides it sideways
    // without disturbing its internal centring.
    const centred = (leftPct, widthPct) => ({
        position: 'absolute',
        left: `${leftPct}%`,
        width: `${widthPct}%`,
        transform: 'translateX(-50%)',
        textAlign: 'center'
    });

    // Signature blocks have to share one 297mm row, so both the block width and
    // the spacing depend on how many are actually printing. All still overridable.
    const signatureCount = 2 + (showThirdParty ? 1 : 0) + (showFourthParty ? 1 : 0);
    const defaultSideWidth = signatureCount >= 4 ? 65 : signatureCount === 3 ? 80 : CERT_DEFAULTS.signatureWidth;
    const sideSignatureWidth = Number(customConfig.signatureWidth) || defaultSideWidth;
    const thirdSignatureWidth = Number(customConfig.thirdSignatureWidth) || defaultSideWidth;

    // Centres as a % of page width. The outermost blocks keep the original 5mm
    // edge margin; any middle blocks are spaced evenly between them.
    const sideCentrePct = ((5 + sideSignatureWidth / 2) / 297) * 100;
    const span = 100 - 2 * sideCentrePct;
    const slot = (i) => sideCentrePct + (span * i) / (signatureCount - 1);

    // Per-block width. `thirdSignatureWidth` is the long-standing key and keeps
    // working, because for block 'third' the generated name is the same key.
    const sigWidthOf = (block) => numOr(
        customConfig[`${block}SignatureWidth`],
        (block === 'third' || block === 'fourth') ? thirdSignatureWidth : sideSignatureWidth
    );

    const sigLeftLeft = numOr(customConfig.sigLeftLeft, slot(0));
    const sigRightLeft = numOr(customConfig.sigRightLeft, slot(signatureCount - 1));
    const sigThirdLeft = numOr(customConfig.sigThirdLeft, signatureCount >= 3 ? slot(1) : 50);
    const sigFourthLeft = numOr(customConfig.sigFourthLeft, signatureCount >= 4 ? slot(2) : 50);

    // In RTL the manager sits on the right, the director on the left (unchanged behaviour).
    const rightSignatory = isArabic
        ? { url: programManagerSignatureUrl, name: managerDisplayName, role: managerRole, hidden: signatories.hideManager, block: 'manager' }
        : { url: currentDirectorSignatureUrl, name: directorDisplayName, role: directorRole, hidden: signatories.hideDirector, block: 'director' };

    const leftSignatory = isArabic
        ? { url: currentDirectorSignatureUrl, name: directorDisplayName, role: directorRole, hidden: signatories.hideDirector, block: 'director' }
        : { url: programManagerSignatureUrl, name: managerDisplayName, role: managerRole, hidden: signatories.hideManager, block: 'manager' };

    return (
        <div id="certificate-template" style={containerStyle}>
            <img src="/certificate/border.jpg" alt="Certificate Border" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 0 }} />
            
            {logoBoxes.map(({ slot, src, top, left, height }) => src ? (
                <img
                    key={slot.imageKey}
                    src={src}
                    crossOrigin="anonymous"
                    alt={slot.label}
                    style={{
                        position: 'absolute',
                        top: `${top}mm`,
                        left: `${left}%`,
                        transform: 'translateX(-50%)',
                        zIndex: 1,
                        height: `${height}mm`,
                        width: 'auto'
                    }}
                />
            ) : null)}

            {extraLogoBoxes.map(({ id, src, label, top, left, height }) => src ? (
                <img
                    key={`xlogo-${id}`}
                    src={src}
                    crossOrigin="anonymous"
                    alt={label}
                    style={{ position: 'absolute', top: `${top}mm`, left: `${left}%`, transform: 'translateX(-50%)', zIndex: 1, height: `${height}mm`, width: 'auto' }}
                />
            ) : showPlaceholders ? (
                <div
                    key={`xlogo-${id}`}
                    style={{
                        position: 'absolute', top: `${top}mm`, left: `${left}%`, transform: 'translateX(-50%)', zIndex: 1,
                        height: `${height}mm`, width: `${height}mm`, boxSizing: 'border-box',
                        border: '2px dashed #94a3b8', borderRadius: '2mm', background: 'rgba(241,245,249,0.85)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
                        fontFamily: 'Arial, sans-serif', fontSize: '11px', color: '#64748b', padding: '1mm', lineHeight: 1.2
                    }}
                >
                    {label}<br />(logo)
                </div>
            ) : null)}

            <div style={{ ...centred(headerLeft, headerWidth), top: `${headerTop}mm`, fontSize: `${headerFontSize}px`, fontWeight: 'bold', color: headerColor, lineHeight: '1.5', zIndex: 2, whiteSpace: 'pre-line' }}>
                {isArabic ? headerAr : headerEn}
            </div>

             <div style={{ ...centred(titleLeft, titleWidth), top: `${titleTop}mm`, fontSize: `${titleFontSize}px`, fontWeight: 'bold', textDecoration: 'underline', color: titleColor, zIndex: 2, fontFamily: isArabic ? 'Arial, sans-serif' : 'Times New Roman, serif' }}>
                {titleCert}
            </div>

            <div style={{ ...centred(nameLeft, nameWidth), top: `${nameTop}mm`, fontSize: `${nameFontSize}px`, fontWeight: 'bold', color: nameColor, zIndex: 2, borderBottom: `3px dotted ${nameRuleColor}`, paddingBottom: '10px', minHeight: '40px' }}>
                {!isTemplate && participantDisplayName}
            </div>

            <div style={{ ...centred(completionLeft, completionWidth), top: `${completionTop}mm`, fontSize: `${completionFontSize}px`, color: completionColor, fontStyle: isArabic ? 'normal' : 'italic', zIndex: 2 }}>
                {completionText}
            </div>

            <div style={{ ...centred(courseTitleLeft, courseTitleWidth), top: `${courseTitleTop}mm`, fontSize: `${courseTitleFontSize}px`, fontWeight: 'bold', color: courseTitleColor, zIndex: 2, lineHeight: '1.3' }}>
                {baseCourseTitle}
            </div>
            
            {(displaySubCourse) && (
                <div style={{ ...centred(subCourseLeft, subCourseWidth), top: `${subCourseTop}mm`, fontSize: `${subCourseFontSize}px`, fontWeight: 'normal', color: subCourseColor, zIndex: 2 }}>
                   ({displaySubCourse})
                </div>
            )}

            <div style={{ ...centred(placeDateLeft, placeDateWidth), top: `${placeDateTop}mm`, zIndex: 2 }}>
                {showPlace && (
                    <div style={{ fontSize: `${placeDateFontSize}px`, fontWeight: 'bold', color: placeDateColor, display: 'inline-block', marginRight: isArabic ? '0' : '20px', marginLeft: isArabic ? '20px' : '0' }}>
                        <span style={{ color: placeDateLabelColor }}>{placeLabel}</span> {displayPlace}
                    </div>
                )}
                {showDate && (
                    <div style={{ marginTop: '3mm', fontSize: `${placeDateFontSize}px`, fontWeight: 'bold', color: placeDateColor, display: 'block' }}>
                        <span style={{ color: placeDateLabelColor }}>{dateLabel}</span>{' '}
                        {dateIsHtml
                            ? <span dangerouslySetInnerHTML={{ __html: displayDate }}></span>
                            : <span>{displayDate}</span>}
                    </div>
                )}
            </div>

            {!isTemplate && (
                <div style={{ ...qrContainerStyle, top: `${qrTop}mm`, left: `${qrLeft}%`, right: 'auto', transform: 'translateX(-50%)' }}>
                    <div style={{ marginBottom: '8px', lineHeight: '1.5', fontSize: '16px', fontWeight: 'bold', fontFamily: isArabic ? 'Arial, sans-serif' : 'sans-serif' }}>
                        {isArabic ? 'أمسح وتحقق' : 'Scan & Verify'}
                    </div>
                    <div style={{ display: 'block' }}>
                        <QRCodeCanvas value={verificationUrl} size={qrSize} bgColor={"#ffffff"} fgColor={"#000000"} level={"L"} includeMargin={false} />
                    </div>
                </div>
            )}

            {programStampUrl && (
                <div style={{ position: 'absolute', top: `${stampTop}mm`, left: `${stampLeft}%`, transform: 'translateX(-50%)', zIndex: 1, opacity: stampOpacity, pointerEvents: 'none' }}>
                    <img src={programStampUrl} alt="Program Stamp" crossOrigin="anonymous" style={{ width: `${stampWidth}mm`, height: 'auto', maxHeight: `${stampWidth}mm` }} />
                </div>
            )}

            {!rightSignatory.hidden && (
                <SignatureBlock
                    signatureUrl={rightSignatory.url}
                    name={rightSignatory.name}
                    role={rightSignatory.role}
                    nameFontSize={sigNameFsOf(rightSignatory.block)}
                    roleFontSize={sigRoleFsOf(rightSignatory.block)}
                    nameColor={sigNameColor(rightSignatory.block)}
                    roleColor={sigRoleColor(rightSignatory.block)}
                    {...sigImgProps(rightSignatory.block)}
                    positionStyle={{ top: `${sigTopOf(rightSignatory.block)}mm`, left: `${sigRightLeft}%`, width: `${sigWidthOf(rightSignatory.block)}mm`, transform: 'translateX(-50%)' }}
                />
            )}

            {!leftSignatory.hidden && (
                <SignatureBlock
                    signatureUrl={leftSignatory.url}
                    name={leftSignatory.name}
                    role={leftSignatory.role}
                    nameFontSize={sigNameFsOf(leftSignatory.block)}
                    roleFontSize={sigRoleFsOf(leftSignatory.block)}
                    nameColor={sigNameColor(leftSignatory.block)}
                    roleColor={sigRoleColor(leftSignatory.block)}
                    {...sigImgProps(leftSignatory.block)}
                    positionStyle={{ top: `${sigTopOf(leftSignatory.block)}mm`, left: `${sigLeftLeft}%`, width: `${sigWidthOf(leftSignatory.block)}mm`, transform: 'translateX(-50%)' }}
                />
            )}

            {showThirdParty && (
                <SignatureBlock
                    signatureUrl={thirdPartySignature}
                    name={thirdPartyName}
                    role={thirdPartyRole}
                    nameFontSize={sigNameFsOf('third')}
                    roleFontSize={sigRoleFsOf('third')}
                    nameColor={sigNameColor('third')}
                    roleColor={sigRoleColor('third')}
                    {...sigImgProps('third')}
                    positionStyle={{ top: `${sigTopOf('third')}mm`, left: `${sigThirdLeft}%`, width: `${sigWidthOf('third')}mm`, transform: 'translateX(-50%)' }}
                />
            )}

            {showFourthParty && (
                <SignatureBlock
                    signatureUrl={fourthPartySignature}
                    name={fourthPartyName}
                    role={fourthPartyRole}
                    nameFontSize={sigNameFsOf('fourth')}
                    roleFontSize={sigRoleFsOf('fourth')}
                    nameColor={sigNameColor('fourth')}
                    roleColor={sigRoleColor('fourth')}
                    {...sigImgProps('fourth')}
                    positionStyle={{ top: `${sigTopOf('fourth')}mm`, left: `${sigFourthLeft}%`, width: `${sigWidthOf('fourth')}mm`, transform: 'translateX(-50%)' }}
                />
            )}

            {showSealNotice && (
                <div style={{
                    ...centred(sealNoticeLeft, sealNoticeWidth),
                    top: `${sealNoticeTop}mm`,
                    fontSize: `${sealNoticeFontSize}px`,
                    fontStyle: 'italic',
                    color: col('sealNoticeColor'),
                    zIndex: 2
                }}>
                    {sealNoticeText}
                </div>
            )}
        </div>
    );
});

// -----------------------------------------------------------------------------
// GENERATION FUNCTIONS
// -----------------------------------------------------------------------------

export const saveAndOpenPdf = async (doc, fileName) => {
    if (Capacitor.isNativePlatform()) {
        try {
            const base64Data = doc.output('datauristring').split('base64,')[1];
            const folderPath = 'downloads';
            const filePath = `${folderPath}/${fileName}`;

            try {
                await Filesystem.mkdir({ path: folderPath, directory: Directory.Documents, recursive: true });
            } catch (e) {}

            const writeResult = await Filesystem.writeFile({ 
                path: filePath, 
                data: base64Data, 
                directory: Directory.Documents,
                recursive: true
            });

            try {
                await FileOpener.open({ filePath: writeResult.uri, contentType: 'application/pdf' });
            } catch (openError) {
                console.error("FileOpener Error:", openError);
                notify(i18n.t('certificates.toast.saved_no_viewer', 'Certificate saved to your Documents/downloads folder, but no PDF viewer was found on your device to open it automatically.'));
            }

        } catch (err) {
            console.error("Native export error:", err);
            throw new Error(`Failed to process PDF natively: ${err.message}`);
        }
    } else {
        doc.save(fileName);
    }
};

export const generateCertificatePdf = async (inputCourse, participant, federalProgramManagerName, participantSubCourse, language = 'en', cachedFacilitators = null, cachedCoordinators = null) => {
    // The sub-course's current name and kind are printed; a slow connection
    // must not hold the certificate back.
    await Promise.race([loadSubCourses(), new Promise((resolve) => setTimeout(resolve, 4000))]);
    // Re-read from Firestore so a stale cached course can't drop customCertificate.
    const course = applyParticipantDesign(await loadAuthoritativeCourse(inputCourse, participantSubCourse), participant?.id);
    logThirdPartyDiagnostics(course);

    const finalManagerName = (course.approvedByManagerName || course.program_manager || federalProgramManagerName || '').trim();
    const rawManagerSignature = course.approvedByManagerSignatureUrl || null;

    const finalDirectorName = certificateDirectorName(course);
    const rawDirectorSignature = certificateDirectorSignature(course);
    const rawProgramStamp = course.approvedProgramStampUrl || null;
    const rawThirdPartySignature = course.approvedThirdPartySignatureUrl || null;
    const rawFourthPartySignature = course.approvedFourthPartySignatureUrl || null;

    const finalManagerSignature = await imageUrlToBase64(rawManagerSignature);
    const finalDirectorSignature = await imageUrlToBase64(rawDirectorSignature);
    const finalProgramStamp = await imageUrlToBase64(rawProgramStamp);
    const finalThirdPartySignature = await imageUrlToBase64(rawThirdPartySignature);
    const finalFourthPartySignature = await imageUrlToBase64(rawFourthPartySignature);

    // Inline custom logos + third-party signature so html2canvas can draw them.
    const preparedCourse = await resolveCustomAssets(course);

    let directorNameAr = null;
    let programManagerNameAr = null;

    if (language === 'ar') {
        directorNameAr = await fetchArabicNameHelper(cachedFacilitators, 'facilitators', finalDirectorName, 'arabicName', course.approvedDirectorId || course.directorId);
        programManagerNameAr = await fetchArabicNameHelper(cachedCoordinators, 'federalCoordinators', finalManagerName, 'nameAr', course.approvedByManagerId);
    }

    try {
        await new Promise((resolve, reject) => {
            const img = new Image();
            img.src = '/certificate/border.jpg';
            img.onload = resolve;
            img.onerror = () => reject(new Error("Failed to load certificate background image."));
        });
    } catch (error) {
        console.error(error);
        notify(error.message);
        return null;
    }

    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px'; 
    container.style.top = '0';
    container.style.zIndex = '-1'; 
    document.body.appendChild(container);

    const root = createRoot(container);
    
    let canvas = null;
    try {
        root.render(<CertificateTemplate course={preparedCourse} participant={participant} federalProgramManagerName={finalManagerName} participantSubCourse={participantSubCourse} language={language} directorNameAr={directorNameAr} programManagerNameAr={programManagerNameAr} programManagerSignatureUrl={finalManagerSignature} directorName={finalDirectorName} directorSignatureUrl={finalDirectorSignature} programStampUrl={finalProgramStamp} thirdPartySignatureUrl={finalThirdPartySignature} fourthPartySignatureUrl={finalFourthPartySignature} />);
        await new Promise(resolve => setTimeout(resolve, 1000)); 

        const element = container.querySelector('#certificate-template');
        if (!element) throw new Error("Certificate template element not found.");

        canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff' });
        return canvas;
    } catch (error) {
        console.error("Error generating certificate:", error);
        notify(i18n.t('certificates.toast.generate_failed_for', 'Could not generate certificate for {{name}}. See console for details.', { name: participant.name }));
        return null;
    } finally {
        if (container.parentNode === document.body) { root.unmount(); document.body.removeChild(container); }
    }
};

/**
 * One participant's certificate as a PDF, base64-encoded, for attaching to an
 * email. Same drawing as the download, saved as JPEG so a certificate stays a
 * few hundred KB instead of several MB. Returns null if it could not be drawn.
 */
export const certificatePdfBase64 = async (course, participant, federalProgramManagerName, language = 'en', cachedFacilitators = null, cachedCoordinators = null) => {
    let participantSubCourse = participant.imci_sub_type;
    if (!participantSubCourse) {
        const assignment = course.facilitatorAssignments?.find((a) => a.group === participant.group);
        participantSubCourse = assignment?.imci_sub_type;
    }
    const canvas = await generateCertificatePdf(course, participant, federalProgramManagerName, participantSubCourse, language, cachedFacilitators, cachedCoordinators);
    if (!canvas) return null;
    const doc = new jsPDF('landscape', 'mm', 'a4');
    doc.addImage(canvas.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
    return doc.output('datauristring').split('base64,')[1] || null;
};

export const generateBlankCertificatePdf = async (inputCourse, federalProgramManagerName, language = 'en', cachedFacilitators = null, cachedCoordinators = null) => {
    const rawSub = inputCourse?.director_imci_sub_type || inputCourse?.facilitatorAssignments?.find(a => a?.imci_sub_type)?.imci_sub_type || null;
    const course = await loadAuthoritativeCourse(inputCourse, rawSub);
    logThirdPartyDiagnostics(course);

    const finalManagerName = (course.approvedByManagerName || course.program_manager || federalProgramManagerName || '').trim();
    const rawManagerSignature = course.approvedByManagerSignatureUrl || null;

    const finalDirectorName = certificateDirectorName(course);
    const rawDirectorSignature = certificateDirectorSignature(course);
    const rawProgramStamp = course.approvedProgramStampUrl || null;
    const rawThirdPartySignature = course.approvedThirdPartySignatureUrl || null;
    const rawFourthPartySignature = course.approvedFourthPartySignatureUrl || null;

    const finalManagerSignature = await imageUrlToBase64(rawManagerSignature);
    const finalDirectorSignature = await imageUrlToBase64(rawDirectorSignature);
    const finalProgramStamp = await imageUrlToBase64(rawProgramStamp);
    const finalThirdPartySignature = await imageUrlToBase64(rawThirdPartySignature);
    const finalFourthPartySignature = await imageUrlToBase64(rawFourthPartySignature);

    const preparedCourse = await resolveCustomAssets(course);

    let directorNameAr = null;
    let programManagerNameAr = null;

    if (language === 'ar') {
        directorNameAr = await fetchArabicNameHelper(cachedFacilitators, 'facilitators', finalDirectorName, 'arabicName', course.approvedDirectorId || course.directorId);
        programManagerNameAr = await fetchArabicNameHelper(cachedCoordinators, 'federalCoordinators', finalManagerName, 'nameAr', course.approvedByManagerId);
    }

    try {
        await new Promise((resolve, reject) => {
            const img = new Image();
            img.src = '/certificate/border.jpg';
            img.onload = resolve;
            img.onerror = () => reject(new Error("Failed to load certificate background image."));
        });
    } catch (error) { console.error(error); notify(error.message); return null; }

    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px'; 
    container.style.top = '0';
    container.style.zIndex = '-1'; 
    document.body.appendChild(container);
    const root = createRoot(container);
    
    let canvas = null;
    try {
        const dummyParticipant = { name: '', id: 'template' };
        let sampleSubCourse = null;
        if (course.facilitatorAssignments && course.facilitatorAssignments.length > 0) {
            const assignment = course.facilitatorAssignments.find(a => a.imci_sub_type);
            if (assignment) sampleSubCourse = assignment.imci_sub_type;
        }
        if (!sampleSubCourse && course.course_type === 'Small & Sick Newborn') sampleSubCourse = "Module (1) Emergency and Essential Newborn Care";

        root.render(<CertificateTemplate course={preparedCourse} participant={dummyParticipant} federalProgramManagerName={finalManagerName} participantSubCourse={sampleSubCourse} language={language} directorNameAr={directorNameAr} programManagerNameAr={programManagerNameAr} programManagerSignatureUrl={finalManagerSignature} directorName={finalDirectorName} directorSignatureUrl={finalDirectorSignature} programStampUrl={finalProgramStamp} thirdPartySignatureUrl={finalThirdPartySignature} fourthPartySignatureUrl={finalFourthPartySignature} isTemplate={true} />);
        await new Promise(resolve => setTimeout(resolve, 1000)); 

        const element = container.querySelector('#certificate-template');
        if (!element) throw new Error("Certificate template element not found.");

        canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff' });
        return canvas;
    } catch (error) { console.error("Error generating certificate template:", error); notify(i18n.t('certificates.toast.template_generate_failed', 'Could not generate certificate template.')); return null; } 
    finally { if (container.parentNode === document.body) { root.unmount(); document.body.removeChild(container); } }
};

export const generateAllCertificatesPdf = async (inputCourse, participants, federalProgramManagerName, language = 'en', onProgress = null, cachedFacilitators = null, cachedCoordinators = null) => {
    if (!participants || participants.length === 0) { notify(i18n.t('certificates.toast.no_participants', 'No participants found to generate certificates.')); return; }

    // Resolve once for the whole batch instead of once per participant.
    const course = await loadAuthoritativeCourse(inputCourse);
    logThirdPartyDiagnostics(course);

    const doc = new jsPDF('landscape', 'mm', 'a4');
    const imgWidth = 297; 
    const imgHeight = 210; 
    let firstPage = true;

    for (let i = 0; i < participants.length; i++) {
        if (onProgress) { onProgress(i + 1, participants.length); await new Promise(resolve => setTimeout(resolve, 0)); }

        const participant = participants[i];
        let participantSubCourse = participant.imci_sub_type;
        if (!participantSubCourse) {
             const participantAssignment = course.facilitatorAssignments?.find((a) => a.group === participant.group);
            participantSubCourse = participantAssignment?.imci_sub_type;
        }

        const canvas = await generateCertificatePdf(course, participant, federalProgramManagerName, participantSubCourse, language, cachedFacilitators, cachedCoordinators);

        if (canvas) {
            if (!firstPage) doc.addPage();
            firstPage = false;
            const imgData = canvas.toDataURL('image/jpeg', 1); 
            doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight, undefined, 'FAST');
        }
    }

    if (!firstPage) {
        const langSuffix = language === 'ar' ? 'AR' : 'EN';
        const fileName = `All_Certificates_${langSuffix}_${course.course_type}_${course.start_date}.pdf`;
        await saveAndOpenPdf(doc, fileName);
    } else { notify(i18n.t('certificates.toast.none_generated', 'Failed to generate any certificates.')); }
};


// -----------------------------------------------------------------------------
// CUSTOMIZER: small stable sub-components (declared outside so inputs keep focus)
// -----------------------------------------------------------------------------

// =============================================================================
// DOWNLOADS THAT OUTLIVE THE PAGE THAT STARTED THEM
//
// Generating certificates takes about a second each, so a group of forty is a
// minute of waiting. That used to run inside the participants screen, with the
// progress shown in a modal belonging to it — so leaving the page took the
// progress away with it, and there was no way to tell whether the download was
// still going or had died. People waited, gave up, navigated back, and started
// it again.
//
// The work now lives here, outside the React tree: a module-level queue that
// nothing unmounts. Components start a job and subscribe to its progress; the
// banner that shows it is mounted once by App.jsx, above the routed views, so
// it stays put while you go and do something else. Closing the tab still stops
// it — this is a running promise, not a service worker — but moving around the
// app no longer does.
// =============================================================================

// The queue itself (jobs, subscribers, stop and dismiss) lives in
// utils/certificateDownloads.js, so the banner can watch it without loading
// this file, jsPDF and html2canvas on every page.

const CANCELLED = 'CANCELLED_BY_USER';

/**
 * Start a certificate download and return its id.
 *
 * Returns straight away: the work runs on its own and reports through the
 * subscription. Nothing here touches component state, which is the whole point
 * — a caller that unmounts a moment later changes nothing.
 *
 * @param {object}  spec
 * @param {'single'|'bulk'} spec.kind
 * @param {object}  spec.course
 * @param {object}  [spec.participant]        for 'single'
 * @param {string}  [spec.participantSubCourse]
 * @param {Array}   [spec.participants]       for 'bulk'
 * @param {string}  spec.language             'en' | 'ar'
 * @param {string}  [spec.managerName]
 * @param {Array}   [spec.facilitators]
 * @param {Array}   [spec.coordinators]
 * @returns {string} the job id
 */
export const startCertificateDownload = (spec) => {
    const id = nextCertificateJobId();
    const isBulk = spec.kind === 'bulk';

    const job = {
        id,
        kind: spec.kind,
        label: isBulk
            ? i18n.t('certificates.banner.n_certificates', '{{count}} certificates', { count: (spec.participants || []).length })
            : (spec.participant?.name || i18n.t('certificates.banner.certificate', 'Certificate')),
        language: spec.language,
        current: 0,
        total: isBulk ? (spec.participants || []).length : 1,
        status: 'running',
        cancelled: false,
        error: '',
    };
    downloadJobs.set(id, job);
    announceJobs();

    const bail = () => { if (job.cancelled) throw new Error(CANCELLED); };

    const run = async () => {
        if (isBulk) {
            await generateAllCertificatesPdf(
                spec.course, spec.participants, spec.managerName, spec.language,
                (current, total) => {
                    bail();
                    job.current = current;
                    job.total = total;
                    announceJobs();
                },
                spec.facilitators, spec.coordinators
            );
            return;
        }

        const canvas = await generateCertificatePdf(
            spec.course, spec.participant, spec.managerName,
            spec.participantSubCourse, spec.language, spec.facilitators, spec.coordinators
        );
        bail();
        if (!canvas) throw new Error('The certificate could not be drawn.');

        const doc = new jsPDF('landscape', 'mm', 'a4');
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210);
        const safeName = String(spec.participant?.name || 'Certificate').replace(/\s+/g, '_');
        await saveAndOpenPdf(doc, `Certificate_${safeName}_${spec.course?.course_type || ''}.pdf`);
        job.current = 1;
    };

    run()
        .then(() => { job.status = 'done'; })
        .catch((err) => {
            if (err?.message === CANCELLED) {
                job.status = 'cancelled';
            } else {
                console.error('[Certificate] download failed', err);
                job.status = 'failed';
                job.error = err?.message || i18n.t('certificates.banner.unknown_error', 'Unknown error');
            }
        })
        .finally(() => {
            announceJobs();
            // A finished job stays on screen briefly so the result is seen,
            // then clears itself. A failure stays until it is dismissed, since
            // that is the one people need to read.
            if (job.status !== 'failed') {
                setTimeout(() => { downloadJobs.delete(id); announceJobs(); }, 6000);
            }
        });

    return id;
};

// The progress banner moved to components/CertificateDownloadBanner.jsx.
export { CertificateDownloadBanner } from './CertificateDownloadBanner';

const AssetUploader = ({ label, fieldKey, value, uploading, onPick, onClear, height = 'h-12' }) => {
    const { t } = useTranslation();
    return (
    <div className="flex flex-col gap-2 p-3 border rounded-lg bg-gray-50">
        <span className="text-xs font-semibold text-gray-700">{label}</span>
        {value ? (
            <div className="relative">
                <img src={value} alt={label} className={`${height} w-auto mx-auto object-contain bg-white p-1 border rounded`} />
                <button
                    type="button"
                    onClick={() => onClear(fieldKey)}
                    aria-label={t('certificates.uploader.remove_label', 'Remove {{label}}', { label })}
                    className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs"
                >x</button>
            </div>
        ) : (
            <Button size="sm" variant="secondary" onClick={() => onPick(fieldKey)} disabled={uploading} className="w-full text-xs flex justify-center">
                {uploading ? <Spinner size="sm" /> : <><Upload size={12} className="mr-1" /> {t('certificates.uploader.upload_image', 'Upload image')}</>}
            </Button>
        )}
    </div>
    );
};

// A single vertical-position control: ▲ / ▼ arrows for quick nudging plus a
// number box for typing an exact millimetre value. Blank = system default.
const NudgeRow = ({ label, fieldKey, value, defaultValue, onChange, min = 0, max = 210, step = 1 }) => {
    const { t } = useTranslation();
    const current = value === '' || value === undefined || value === null ? defaultValue : Number(value);
    const nudge = (delta) => {
        const next = Math.min(max, Math.max(min, current + delta));
        onChange(fieldKey, String(next));
    };
    return (
        <div className="flex items-center justify-between gap-2 py-1.5 border-b border-gray-100 last:border-0">
            <span className="text-xs text-gray-700 flex-1 truncate" title={label}>{label}</span>
            <div className="flex items-center gap-1 shrink-0">
                <button
                    type="button"
                    onClick={() => nudge(-step)}
                    aria-label={t('certificates.nudge.move_up', 'Move {{label}} up', { label })}
                    className="w-6 h-6 rounded border border-gray-300 bg-white text-gray-700 text-xs leading-none hover:bg-gray-100"
                >▲</button>
                <input
                    type="number" inputMode="decimal"
                    min={min}
                    max={max}
                    value={value ?? ''}
                    onChange={e => onChange(fieldKey, e.target.value)}
                    placeholder={String(defaultValue)}
                    className="w-16 text-center border rounded px-1 py-0.5 text-xs"
                />
                <button
                    type="button"
                    onClick={() => nudge(step)}
                    aria-label={t('certificates.nudge.move_down', 'Move {{label}} down', { label })}
                    className="w-6 h-6 rounded border border-gray-300 bg-white text-gray-700 text-xs leading-none hover:bg-gray-100"
                >▼</button>
            </div>
        </div>
    );
};

const CheckRow = ({ label, hint, checked, onChange }) => (
    <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer select-none">
        <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-gray-300" />
        <span>
            <span className="font-medium">{label}</span>
            {hint && <span className="block text-xs text-gray-500">{hint}</span>}
        </span>
    </label>
);

// -----------------------------------------------------------------------------
// LIVE PREVIEW — renders the real CertificateTemplate against the unsaved edits,
// scaled down to fit. Because it uses the same component the PDF uses, what you
// see here is what gets printed; there is no second layout to keep in sync.
// -----------------------------------------------------------------------------

const MM_TO_PX = 96 / 25.4;          // CSS reference pixels per millimetre
const PAGE_W_PX = 297 * MM_TO_PX;    // A4 landscape width
const PAGE_H_PX = 210 * MM_TO_PX;

const LiveCertificatePreview = ({ course, data, language }) => {
    const wrapRef = useRef(null);
    const [scale, setScale] = useState(0.35);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        const update = () => {
            const w = el.clientWidth;
            if (w > 0) setScale(w / PAGE_W_PX);
        };
        update();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', update);
            return () => window.removeEventListener('resize', update);
        }
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // The unsaved form state is spliced in as the course's customCertificate, so
    // every field the user is editing takes effect on the next render.
    const previewCourse = useMemo(() => ({ ...course, customCertificate: data || {} }), [course, data]);

    return (
        <div
            ref={wrapRef}
            style={{ width: '100%', height: PAGE_H_PX * scale, position: 'relative', overflow: 'hidden' }}
            className="border border-gray-300 rounded bg-white shadow-inner"
        >
            <div
                style={{
                    width: PAGE_W_PX,
                    height: PAGE_H_PX,
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                    position: 'absolute',
                    top: 0,
                    left: 0
                }}
            >
                <CertificateTemplate
                    course={previewCourse}
                    participant={{ name: language === 'ar' ? 'اسم المشارك' : 'Participant Name', id: 'preview' }}
                    federalProgramManagerName={course?.approvedByManagerName || ''}
                    participantSubCourse={course?.director_imci_sub_type || null}
                    language={language}
                    programManagerSignatureUrl={course?.approvedByManagerSignatureUrl || null}
                    directorName={certificateDirectorName(course)}
                    directorSignatureUrl={certificateDirectorSignature(course)}
                    programStampUrl={course?.approvedProgramStampUrl || null}
                    thirdPartySignatureUrl={course?.approvedThirdPartySignatureUrl || null}
                                fourthPartySignatureUrl={course?.approvedFourthPartySignatureUrl || null}
                />
            </div>
        </div>
    );
};

// -----------------------------------------------------------------------------
// DRAG & DROP LAYOUT EDITOR
// Renders the real template underneath and puts a draggable handle over each
// block. Dragging converts screen pixels back into millimetres and writes the
// same *Top keys the form edits, so both views stay in agreement.
// -----------------------------------------------------------------------------

const readNum = (data, key, fallback) => {
    const raw = data?.[key];
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
};

const readColor = (data, key) => data?.[key] || CERT_DEFAULTS[key] || '#000000';

/**
 * Describes every selectable element on the certificate: where its handle goes,
 * which config keys it owns, and which property controls to show. The editor is
 * driven entirely off this table, so adding a new adjustable property means
 * adding one entry here rather than touching the UI.
 */
const buildEditorElements = (ctx) => {
    const {
        isArabic, hasStamp, hasThirdParty, hasFourthParty, hasSubCourse, slotFor, sigCount,
        subCourseMode = 'auto', autoSubCourse = '',
        hideManager, hideDirector, showSealNotice, signatureImages = [],
        logoTopDef, logoLeftFor, logoGroupDef = (g) => CERT_DEFAULTS[g], xlogoLeftDef = () => 50, hiddenLogos = {}, extraLogos = [], sharedSigTop, sharedNameFs, sharedRoleFs, sideWidthDef, thirdWidthDef,
        t
    } = ctx;

    // Per-signature controls, generated so every block gets the same set.
    const sigNumbers = (block, widthDef, widthLabel = t('certificates.elements.this_block_width', 'This block width (mm)')) => [
        { key: `${block}SignatureNameFontSize`, label: t('certificates.elements.this_name_size', 'This name size (px)'), def: sharedNameFs, min: 6, max: 60 },
        { key: `${block}SignatureRoleFontSize`, label: t('certificates.elements.this_title_size', 'This title size (px)'), def: sharedRoleFs, min: 6, max: 60 },
        { key: `${block}SignatureWidth`, label: widthLabel, def: widthDef, min: 30, max: 140 }
    ];

    return [
        {
            id: 'logoRow', label: t('certificates.elements.logo_row', 'Logo row (all four)'),
            topKey: 'logoTop', topDef: CERT_DEFAULTS.logoTop,
            box: { widthPct: 96, heightMm: 8 },
            numbers: [
                { key: `logoGroup1Left${isArabic ? 'Ar' : ''}`, label: isArabic ? t('certificates.elements.right_pair_centre', 'Right pair centre (%)') : t('certificates.elements.left_pair_centre', 'Left pair centre (%)'), def: logoGroupDef('logoGroup1Left'), min: 0, max: 100 },
                { key: `logoGroup2Left${isArabic ? 'Ar' : ''}`, label: isArabic ? t('certificates.elements.left_pair_centre', 'Left pair centre (%)') : t('certificates.elements.right_pair_centre', 'Right pair centre (%)'), def: logoGroupDef('logoGroup2Left'), min: 0, max: 100 },
                { key: 'logoSpread', label: t('certificates.elements.gap_pair_centre', 'Gap from pair centre (%)'), def: CERT_DEFAULTS.logoSpread, min: 0, max: 25, step: 0.5 }
            ],
            note: t('certificates.elements.logo_row_note', 'The baseline every logo follows until it is given a position of its own. A logo that has been moved individually ignores this.')
        },
        // One entry per logo: each drags, resizes and uploads on its own.
        ...LOGO_SLOTS.map(slot => ({
            id: `logo${slot.n}`,
            label: t('certificates.elements.logo_slot', 'Logo {{n}} (default: {{name}})', { n: slot.n, name: slot.defaultName }),
            logoKey: slot.imageKey,
            topKey: `logo${slot.n}Top`, topDef: logoTopDef,
            leftKey: logoLeftKey(slot, isArabic), leftDef: logoLeftFor(slot),
            box: { widthPct: 11, heightMm: 34 },
            boxHeightKey: slot.heightKey, boxHeightDef: CERT_DEFAULTS[slot.heightKey],
            numbers: [
                { key: slot.heightKey, label: t('certificates.elements.height_mm', 'Height (mm)'), def: CERT_DEFAULTS[slot.heightKey], min: 5, max: 80 }
            ],
            inactive: !!hiddenLogos[slot.n],
            inactiveNote: t('certificates.elements.logo_hidden_note', 'Hidden. Untick “Hide this logo” below to print it again.'),
            checks: [{ key: `hideLogo${slot.n}`, label: t('certificates.elements.hide_logo', 'Hide this logo') }],
            note: t('certificates.elements.logo_own_note', 'This logo moves and resizes on its own. Reset it to follow the shared logo row again.')
        })),
        // Extra logos added with “Add logo”. Without an image they are placeholders.
        ...extraLogos.map((x, i) => ({
            id: `xlogo:${x.id}`,
            label: `${x.label || t('certificates.elements.logo_n', 'Logo {{n}}', { n: LOGO_SLOTS.length + i + 1 })}${x.src ? '' : ` ${t('certificates.elements.placeholder_suffix', '(placeholder)')}`}`,
            logoKey: xlogoKey(x.id, 'Src'),
            extraLogoId: x.id,
            extraInherited: x.inherited,
            topKey: xlogoKey(x.id, 'Top'), topDef: logoTopDef,
            leftKey: xlogoLeftKey(x.id, isArabic), leftDef: xlogoLeftDef(x.id),
            box: { widthPct: 11, heightMm: 34 },
            boxHeightKey: xlogoKey(x.id, 'Height'), boxHeightDef: EXTRA_LOGO_DEFAULT_HEIGHT,
            numbers: [
                { key: xlogoKey(x.id, 'Height'), label: t('certificates.elements.height_mm', 'Height (mm)'), def: EXTRA_LOGO_DEFAULT_HEIGHT, min: 5, max: 80 }
            ],
            texts: [
                { key: xlogoKey(x.id, 'Label'), label: t('certificates.elements.designer_name', 'Name (shown in the designer only)'), placeholder: t('certificates.elements.partner_logo_ph', 'e.g. Partner logo') }
            ],
            inactive: x.hidden,
            inactiveNote: t('certificates.elements.logo_hidden_note', 'Hidden. Untick “Hide this logo” below to print it again.'),
            checks: [{ key: xlogoKey(x.id, 'Hidden'), label: t('certificates.elements.hide_logo', 'Hide this logo') }],
            note: x.src
                ? t('certificates.elements.added_logo_note', 'An added logo. Drag it anywhere on the page.')
                : t('certificates.elements.placeholder_logo_note', 'A placeholder: position and size it now, upload the image whenever it is ready. Nothing prints until an image is added.')
        })),
        {
            id: 'header', label: t('certificates.elements.header_text', 'Header text'),
            topKey: 'headerTop', topDef: CERT_DEFAULTS.headerTop,
            leftKey: 'headerLeft', leftDef: CERT_DEFAULTS.headerLeft,
            widthKey: 'headerWidth', widthDef: CERT_DEFAULTS.headerWidth,
            box: { widthPct: 48, heightMm: 44 },
            texts: [
                { key: 'headerEn', label: t('certificates.elements.text_en', 'Text (English)'), multiline: true, placeholder: 'Republic of Sudan\nFederal Ministry of Health...' },
                { key: 'headerAr', label: t('certificates.elements.text_ar', 'Text (Arabic)'), multiline: true, rtl: true, placeholder: 'جمهورية السودان\nوزارة الصحة الاتحادية...' }
            ],
            colors: [{ key: 'headerColor', label: t('certificates.elements.text_colour', 'Text colour') }],
            fontKey: 'headerFontSize', fontDef: CERT_DEFAULTS.headerFontSizeEn
        },
        {
            id: 'title', label: t('certificates.elements.certificate_title', 'Certificate title'),
            topKey: 'titleTop', topDef: CERT_DEFAULTS.titleTop,
            leftKey: 'titleLeft', leftDef: CERT_DEFAULTS.titleLeft,
            widthKey: 'titleWidth', widthDef: CERT_DEFAULTS.titleWidth,
            box: { widthPct: 48, heightMm: 22 },
            texts: [
                { key: 'titleEn', label: t('certificates.elements.text_en', 'Text (English)'), placeholder: 'CERTIFICATE' },
                { key: 'titleAr', label: t('certificates.elements.text_ar', 'Text (Arabic)'), rtl: true, placeholder: 'شهادة' }
            ],
            colors: [{ key: 'titleColor', label: t('certificates.elements.text_colour', 'Text colour') }],
            fontKey: 'titleFontSize', fontDef: CERT_DEFAULTS.titleFontSize
        },
        {
            id: 'name', label: t('certificates.elements.participant_name', 'Participant name'),
            topKey: 'nameTop', topDef: CERT_DEFAULTS.nameTop,
            leftKey: 'nameLeft', leftDef: CERT_DEFAULTS.nameLeft,
            widthKey: 'nameWidth', widthDef: CERT_DEFAULTS.nameWidth,
            box: { widthPct: 76, heightMm: 15 },
            colors: [
                { key: 'nameColor', label: t('certificates.elements.name_colour', 'Name colour') },
                { key: 'nameRuleColor', label: t('certificates.elements.dotted_rule_colour', 'Dotted rule colour') }
            ],
            fontKey: 'nameFontSize', fontDef: CERT_DEFAULTS.nameFontSize,
            checks: [{ key: 'rawParticipantName', label: t('certificates.elements.keep_name_raw', 'Keep name exactly as entered') }],
            note: t('certificates.elements.name_note', 'The name comes from the participant record. It is printed with one capital per name part (e.g. "AHMED ALI" prints as "Ahmed Ali") unless you tick the box above.')
        },
        {
            id: 'completion', label: t('certificates.elements.completion_line', 'Completion line'),
            topKey: 'completionTop', topDef: CERT_DEFAULTS.completionTop,
            leftKey: 'completionLeft', leftDef: CERT_DEFAULTS.completionLeft,
            widthKey: 'completionWidth', widthDef: CERT_DEFAULTS.completionWidth,
            box: { widthPct: 56, heightMm: 9 },
            texts: [
                { key: 'completionTextEn', label: t('certificates.elements.text_en', 'Text (English)'), placeholder: 'Has successfully completed:' },
                { key: 'completionTextAr', label: t('certificates.elements.text_ar', 'Text (Arabic)'), rtl: true, placeholder: 'أكمل/ت بنجاح الدورة التدريبية على : ' }
            ],
            colors: [{ key: 'completionColor', label: t('certificates.elements.text_colour', 'Text colour') }],
            fontKey: 'completionFontSize', fontDef: CERT_DEFAULTS.completionFontSize
        },
        {
            id: 'courseTitle', label: t('certificates.elements.course_title', 'Course title'),
            topKey: 'courseTitleTop', topDef: CERT_DEFAULTS.courseTitleTop,
            leftKey: 'courseTitleLeft', leftDef: CERT_DEFAULTS.courseTitleLeft,
            widthKey: 'courseTitleWidth', widthDef: CERT_DEFAULTS.courseTitleWidth,
            box: { widthPct: 90, heightMm: 12 },
            texts: [
                { key: 'courseTitleEn', label: t('certificates.elements.override_title_en', 'Override title (English)'), placeholder: t('certificates.elements.blank_course_name', 'Leave blank to use the course name') },
                { key: 'courseTitleAr', label: t('certificates.elements.override_title_ar', 'Override title (Arabic)'), rtl: true, placeholder: 'اتركه فارغاً لاستخدام اسم الدورة' }
            ],
            colors: [{ key: 'courseTitleColor', label: t('certificates.elements.text_colour', 'Text colour') }],
            fontKey: 'courseTitleFontSize', fontDef: CERT_DEFAULTS.courseTitleFontSize
        },
        {
            id: 'subCourse', label: t('certificates.elements.sub_course_line', 'Sub-course line'),
            topKey: 'subCourseTop', topDef: CERT_DEFAULTS.subCourseTop,
            leftKey: 'subCourseLeft', leftDef: CERT_DEFAULTS.subCourseLeft,
            widthKey: 'subCourseWidth', widthDef: CERT_DEFAULTS.subCourseWidth,
            box: { widthPct: 56, heightMm: 8 },
            inactive: !hasSubCourse,
            inactiveNote: subCourseMode === 'hide'
                ? t('certificates.elements.sub_never_note', 'Set to “Never print”. Change “What prints” below to bring it back.')
                : t('certificates.elements.sub_empty_note', 'Nothing on this line yet. Type the wording below and it appears on the certificate.'),
            selects: [{
                key: 'subCourseMode',
                label: t('certificates.elements.what_prints', 'What prints'),
                def: 'auto',
                options: [
                    { value: 'auto', label: t('certificates.elements.mode_auto', 'Automatic — each participant’s sub-course (or the text below)') },
                    { value: 'customOnly', label: t('certificates.elements.mode_custom', 'Only the text typed below') },
                    { value: 'hide', label: t('certificates.elements.mode_hide', 'Never print this line') }
                ]
            }],
            texts: [
                { key: 'subCourseEn', label: t('certificates.elements.text_en', 'Text (English)'), placeholder: subCourseMode === 'customOnly' ? t('certificates.elements.type_line_ph', 'Type the line to print') : t('certificates.elements.blank_sub_ph', 'Blank = participant’s sub-course') },
                { key: 'subCourseAr', label: t('certificates.elements.text_ar', 'Text (Arabic)'), rtl: true, placeholder: subCourseMode === 'customOnly' ? 'اكتب النص المطلوب' : 'فارغ = النوع الفرعي للمشارك' }
            ],
            colors: [{ key: 'subCourseColor', label: t('certificates.elements.text_colour', 'Text colour') }],
            fontKey: 'subCourseFontSize', fontDef: CERT_DEFAULTS.subCourseFontSize,
            note: subCourseMode === 'auto' && autoSubCourse
                ? t('certificates.elements.sub_auto_note', 'Printing automatically from the participant records: “{{value}}”. Choose “Only the text typed below” or “Never print” if you don’t want it.', { value: subCourseLabel(autoSubCourse) })
                : t('certificates.elements.sub_note', 'Prints in brackets under the course title. Filling only one language makes that text print in both.')
        },
        {
            id: 'placeDate', label: t('certificates.elements.place_date', 'Place & date'),
            topKey: 'placeDateTop', topDef: CERT_DEFAULTS.placeDateTop,
            leftKey: 'placeDateLeft', leftDef: CERT_DEFAULTS.placeDateLeft,
            widthKey: 'placeDateWidth', widthDef: CERT_DEFAULTS.placeDateWidth,
            box: { widthPct: 56, heightMm: 20 },
            texts: [
                { key: 'placeEn', label: t('certificates.elements.place_en', 'Place (English)'), placeholder: 'e.g. Khartoum - Grand Hall' },
                { key: 'placeAr', label: t('certificates.elements.place_ar', 'Place (Arabic)'), rtl: true, placeholder: 'مثال: الخرطوم - القاعة الكبرى' },
                { key: 'placeLabelEn', label: t('certificates.elements.place_label_en', 'Place label (English)'), placeholder: 'Place : ' },
                { key: 'placeLabelAr', label: t('certificates.elements.place_label_ar', 'Place label (Arabic)'), rtl: true, placeholder: 'المكان : ' },
                { key: 'dateLabelEn', label: t('certificates.elements.date_label_en', 'Date label (English)'), placeholder: 'Date : ' },
                { key: 'dateLabelAr', label: t('certificates.elements.date_label_ar', 'Date label (Arabic)'), rtl: true, placeholder: 'التاريخ : ' }
            ],
            dates: true,
            colors: [
                { key: 'placeDateColor', label: t('certificates.elements.value_colour', 'Value colour') },
                { key: 'placeDateLabelColor', label: t('certificates.elements.label_colour', 'Label colour') }
            ],
            fontKey: 'placeDateFontSize', fontDef: CERT_DEFAULTS.placeDateFontSize
        },
        // The manager and director swap sides between LTR and RTL, so these two
        // entries are keyed by ROLE and pick up whichever side key applies. That
        // keeps the name/title fields unambiguous in both languages.
        {
            id: 'sigRow', label: t('certificates.elements.sig_row', 'Signature row (all)'),
            topKey: 'signatureTop', topDef: CERT_DEFAULTS.signatureTop,
            box: { widthPct: 96, heightMm: 8 },
            numbers: [
                { key: 'signatureNameFontSize', label: t('certificates.elements.name_size', 'Name size (px)'), def: CERT_DEFAULTS.signatureNameFontSize, min: 6, max: 60 },
                { key: 'signatureRoleFontSize', label: t('certificates.elements.title_size', 'Title size (px)'), def: CERT_DEFAULTS.signatureRoleFontSize, min: 6, max: 60 },
                { key: 'signatureWidth', label: t('certificates.elements.side_block_width', 'Side block width (mm)'), def: sideWidthDef, min: 30, max: 140 },
                { key: 'thirdSignatureWidth', label: t('certificates.elements.middle_block_width', 'Middle block width (mm)'), def: thirdWidthDef, min: 30, max: 140 }
            ],
            colors: [
                { key: 'signatureColor', label: t('certificates.elements.all_sig_name_colour', 'ALL signatures — name colour') },
                { key: 'signatureRoleColor', label: t('certificates.elements.all_sig_title_colour', 'ALL signatures — title colour') }
            ],
            note: t('certificates.elements.sig_row_note', 'The baseline for every signature. A block that has been given its own height, width or text size ignores this row.')
        },
        {
            id: 'sigManager', label: t('certificates.elements.sig_manager', 'Program Manager signature'),
            topKey: 'managerSignatureTop', topDef: sharedSigTop,
            leftKey: isArabic ? 'sigRightLeft' : 'sigLeftLeft',
            leftDef: slotFor(isArabic ? sigCount - 1 : 0),
            box: { widthPct: 26, heightMm: 22 },
            texts: [
                { key: 'managerTitleEn', label: t('certificates.elements.name_en', 'Name (English)'), placeholder: t('certificates.elements.blank_manager_ph', 'Blank = approved manager name') },
                { key: 'managerTitleAr', label: t('certificates.elements.name_ar', 'Name (Arabic)'), rtl: true, placeholder: 'فارغ = الاسم المعتمد' },
                { key: 'managerRoleEn', label: t('certificates.elements.title_en', 'Title (English)'), placeholder: CERT_DEFAULTS.managerRoleEn },
                { key: 'managerRoleAr', label: t('certificates.elements.title_ar', 'Title (Arabic)'), rtl: true, placeholder: CERT_DEFAULTS.managerRoleAr }
            ],
            inactive: hideManager,
            inactiveNote: t('certificates.elements.sig_hidden_note', 'Currently hidden. Untick “Hide this signature” below to print it.'),
            checks: [{ key: 'hideManager', label: t('certificates.elements.hide_signature', 'Hide this signature') }],
            colors: [
                { key: 'managerSignatureColor', label: t('certificates.elements.this_name_colour', 'This name colour') },
                { key: 'managerSignatureRoleColor', label: t('certificates.elements.this_title_colour', 'This title colour') }
            ],
            numbers: sigNumbers('manager', sideWidthDef),
            note: t('certificates.elements.sig_manager_note', 'Every box here affects this signature only. Leave one blank to follow "Signature row (all)". The signature IMAGE is uploaded from the certificate list, not here.')
        },
        {
            id: 'sigDirector', label: t('certificates.elements.sig_director', 'Course Director signature'),
            topKey: 'directorSignatureTop', topDef: sharedSigTop,
            leftKey: isArabic ? 'sigLeftLeft' : 'sigRightLeft',
            leftDef: slotFor(isArabic ? 0 : sigCount - 1),
            box: { widthPct: 26, heightMm: 22 },
            texts: [
                { key: 'directorTitleEn', label: t('certificates.elements.name_en', 'Name (English)'), placeholder: t('certificates.elements.blank_director_ph', 'Blank = course director name') },
                { key: 'directorTitleAr', label: t('certificates.elements.name_ar', 'Name (Arabic)'), rtl: true, placeholder: 'فارغ = اسم مدير الدورة' },
                { key: 'directorRoleEn', label: t('certificates.elements.title_en', 'Title (English)'), placeholder: CERT_DEFAULTS.directorRoleEn },
                { key: 'directorRoleAr', label: t('certificates.elements.title_ar', 'Title (Arabic)'), rtl: true, placeholder: CERT_DEFAULTS.directorRoleAr },
                { key: 'honorificEn', label: t('certificates.elements.honorific_en', 'Honorific (English)'), placeholder: CERT_DEFAULTS.honorificEn },
                { key: 'honorificAr', label: t('certificates.elements.honorific_ar', 'Honorific (Arabic)'), rtl: true, placeholder: CERT_DEFAULTS.honorificAr }
            ],
            inactive: hideDirector,
            inactiveNote: t('certificates.elements.sig_hidden_note', 'Currently hidden. Untick “Hide this signature” below to print it.'),
            checks: [
                { key: 'hideDirector', label: t('certificates.elements.hide_signature', 'Hide this signature') },
                { key: 'hideHonorific', label: t('certificates.elements.drop_honorific', 'Drop the honorific from both names') }
            ],
            colors: [
                { key: 'directorSignatureColor', label: t('certificates.elements.this_name_colour', 'This name colour') },
                { key: 'directorSignatureRoleColor', label: t('certificates.elements.this_title_colour', 'This title colour') }
            ],
            numbers: sigNumbers('director', sideWidthDef),
            note: t('certificates.elements.sig_director_note', 'Honorific settings apply to the director and manager names together. Every other box here affects this signature only; leave one blank to follow the shared signature row.')
        },
        {
            id: 'sigThird', label: t('certificates.elements.sig_third', 'Signature (third party)'),
            topKey: 'thirdSignatureTop', topDef: sharedSigTop,
            leftKey: 'sigThirdLeft', leftDef: slotFor(1),
            box: { widthPct: 24, heightMm: 22 },
            inactive: !hasThirdParty,
            signatureKey: 'thirdPartySignatureUrl',
            texts: [
                { key: 'thirdPartyNameEn', label: t('certificates.elements.name_en', 'Name (English)') },
                { key: 'thirdPartyNameAr', label: t('certificates.elements.name_ar', 'Name (Arabic)'), rtl: true },
                { key: 'thirdPartyRoleEn', label: t('certificates.elements.title_en', 'Title (English)'), placeholder: CERT_DEFAULTS.thirdPartyRoleEn },
                { key: 'thirdPartyRoleAr', label: t('certificates.elements.title_ar', 'Title (Arabic)'), rtl: true, placeholder: CERT_DEFAULTS.thirdPartyRoleAr }
            ],
            colors: [
                { key: 'thirdSignatureColor', label: t('certificates.elements.this_name_colour', 'This name colour') },
                { key: 'thirdSignatureRoleColor', label: t('certificates.elements.this_title_colour', 'This title colour') }
            ],
            numbers: sigNumbers('third', thirdWidthDef, t('certificates.elements.block_width', 'Block width (mm)')),
            note: t('certificates.elements.sig_third_note', 'Prints as soon as a name or signature image is added. Height, width and text size here apply to this signature only.')
        },
        {
            id: 'sigFourth', label: t('certificates.elements.sig_fourth', 'Signature (fourth party)'),
            topKey: 'fourthSignatureTop', topDef: sharedSigTop,
            leftKey: 'sigFourthLeft', leftDef: slotFor(hasFourthParty ? 2 : 1),
            box: { widthPct: 24, heightMm: 22 },
            inactive: !hasFourthParty,
            signatureKey: 'fourthPartySignatureUrl',
            texts: [
                { key: 'fourthPartyNameEn', label: t('certificates.elements.name_en', 'Name (English)') },
                { key: 'fourthPartyNameAr', label: t('certificates.elements.name_ar', 'Name (Arabic)'), rtl: true },
                { key: 'fourthPartyRoleEn', label: t('certificates.elements.title_en', 'Title (English)'), placeholder: CERT_DEFAULTS.fourthPartyRoleEn },
                { key: 'fourthPartyRoleAr', label: t('certificates.elements.title_ar', 'Title (Arabic)'), rtl: true, placeholder: CERT_DEFAULTS.fourthPartyRoleAr }
            ],
            colors: [
                { key: 'fourthSignatureColor', label: t('certificates.elements.this_name_colour', 'This name colour') },
                { key: 'fourthSignatureRoleColor', label: t('certificates.elements.this_title_colour', 'This title colour') }
            ],
            numbers: sigNumbers('fourth', thirdWidthDef, t('certificates.elements.block_width', 'Block width (mm)')),
            note: t('certificates.elements.sig_fourth_note', 'Prints as soon as a name or signature image is added. Adding it re-spaces all four signatures automatically.')
        },
        // --- Draggable signature IMAGES -------------------------------------
        // Only listed when that signatory actually has an image, since there is
        // nothing to position otherwise. These drag on their own axes: both in
        // millimetres relative to their block, with the vertical value measured
        // UPWARD from the name, so `yInvert` flips the drag direction.
        ...signatureImages.map(({ block, label, blockLeftKey, blockLeftDef }) => ({
            id: `${block}Image`,
            label: t('certificates.elements.image_of', '{{label}} — image', { label }),
            imageOf: block,
            blockLeftKey,
            blockLeftDef,
            axes: {
                xKey: `${block}SignatureImageOffsetX`, xDef: CERT_DEFAULTS.signatureImageOffsetX, xMin: -80, xMax: 80,
                yKey: `${block}SignatureImageBottom`, yDef: CERT_DEFAULTS.signatureImageBottom, yMin: -30, yMax: 70, yInvert: true
            },
            numbers: [
                { key: `${block}SignatureImageWidth`, label: t('certificates.elements.max_width', 'Max width (mm)'), def: CERT_DEFAULTS.signatureImageWidth, min: 5, max: 120 },
                { key: `${block}SignatureImageHeight`, label: t('certificates.elements.max_height', 'Max height (mm)'), def: CERT_DEFAULTS.signatureImageHeight, min: 5, max: 80 },
                { key: `${block}SignatureImageBottom`, label: t('certificates.elements.height_above_name', 'Height above name (mm)'), def: CERT_DEFAULTS.signatureImageBottom, min: -30, max: 70 },
                { key: `${block}SignatureImageOffsetX`, label: t('certificates.elements.nudge_lr', 'Nudge left/right (mm)'), def: CERT_DEFAULTS.signatureImageOffsetX, min: -80, max: 80 }
            ],
            note: t('certificates.elements.image_note', 'Drag the image itself on the canvas, or use the boxes here. Width and height are limits — the scan keeps its own aspect ratio.')
        })),
        {
            id: 'sealNotice', label: t('certificates.elements.seal_notice', 'Seal-required notice'),
            topKey: 'sealNoticeTop', topDef: CERT_DEFAULTS.sealNoticeTop,
            leftKey: 'sealNoticeLeft', leftDef: CERT_DEFAULTS.sealNoticeLeft,
            widthKey: 'sealNoticeWidth', widthDef: CERT_DEFAULTS.sealNoticeWidth,
            box: { widthPct: 60, heightMm: 8 },
            inactive: !showSealNotice,
            inactiveNote: t('certificates.elements.seal_inactive', 'Not printing. Tick “Print this notice” below to add it.'),
            checks: [{ key: 'showSealNotice', label: t('certificates.elements.print_notice', 'Print this notice') }],
            texts: [
                { key: 'sealNoticeEn', label: t('certificates.elements.text_en', 'Text (English)'), placeholder: CERT_DEFAULTS.sealNoticeEn },
                { key: 'sealNoticeAr', label: t('certificates.elements.text_ar', 'Text (Arabic)'), rtl: true, placeholder: CERT_DEFAULTS.sealNoticeAr }
            ],
            colors: [{ key: 'sealNoticeColor', label: t('certificates.elements.text_colour', 'Text colour') }],
            fontKey: 'sealNoticeFontSize', fontDef: CERT_DEFAULTS.sealNoticeFontSize,
            note: t('certificates.elements.seal_note', 'For workflows where the paper is sealed by hand: states on the page that an unsealed printout is not valid.')
        },
        {
            id: 'qr', label: t('certificates.elements.qr_code', 'QR code'),
            topKey: 'qrTop', topDef: CERT_DEFAULTS.qrTop,
            leftKey: 'qrLeft', leftDef: isArabic ? 100 - CERT_DEFAULTS.qrLeft : CERT_DEFAULTS.qrLeft,
            box: { widthPct: 16, heightMm: 34 },
            numbers: [{ key: 'qrSize', label: t('certificates.elements.qr_size', 'QR size (px)'), def: CERT_DEFAULTS.qrSize, min: 40, max: 200 }]
        },
        ...(hasStamp ? [{
            id: 'stamp', label: t('certificates.elements.program_stamp', 'Program stamp'),
            topKey: 'stampTop', topDef: CERT_DEFAULTS.stampTop,
            leftKey: 'stampLeft', leftDef: CERT_DEFAULTS.stampLeft,
            box: { widthMm: 40, heightMm: 40 },
            numbers: [
                { key: 'stampWidth', label: t('certificates.elements.stamp_width_mm', 'Stamp width (mm)'), def: CERT_DEFAULTS.stampWidth, min: 10, max: 120 },
                { key: 'stampOpacity', label: t('certificates.elements.opacity', 'Opacity (0-1)'), def: CERT_DEFAULTS.stampOpacity, min: 0, max: 1, step: 0.05 }
            ]
        }] : [])
    ];
};

// --- Small reusable property controls -----------------------------------------

const PropRow = ({ label, children, hint }) => (
    <div className="mb-3">
        <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">{label}</label>
        {children}
        {hint && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
    </div>
);

const ColorField = ({ value, defaultValue, onChange }) => {
    const { t } = useTranslation();
    return (
    <div className="flex items-center gap-2">
        <input
            type="color"
            value={value || defaultValue}
            onChange={e => onChange(e.target.value)}
            className="h-8 w-10 rounded border border-gray-300 cursor-pointer bg-white p-0.5"
        />
        <input
            type="text"
            value={value || ''}
            placeholder={defaultValue}
            onChange={e => onChange(e.target.value)}
            className="flex-1 border rounded px-2 py-1 text-xs font-mono"
        />
        {value && (
            <button type="button" onClick={() => onChange('')} className="text-[11px] text-gray-500 hover:text-red-600" title={t('certificates.designer.reset_to_default', 'Reset to default')}>{t('certificates.designer.reset_lower', 'reset')}</button>
        )}
    </div>
    );
};

const StepField = ({ value, defaultValue, min, max, step = 1, unit, onChange }) => {
    const current = value === '' || value === undefined || value === null ? defaultValue : Number(value);
    const bump = (d) => {
        const next = Math.min(max, Math.max(min, Number((current + d).toFixed(2))));
        onChange(String(next));
    };
    return (
        <div className="flex items-center gap-1">
            <button type="button" onClick={() => bump(-step)} className="w-7 h-7 border rounded text-sm hover:bg-gray-100">−</button>
            <input
                type="number" inputMode="decimal"
                min={min} max={max} step={step}
                value={value ?? ''}
                placeholder={String(defaultValue)}
                onChange={e => onChange(e.target.value)}
                className="flex-1 border rounded px-2 py-1 text-sm text-center"
            />
            <button type="button" onClick={() => bump(step)} className="w-7 h-7 border rounded text-sm hover:bg-gray-100">+</button>
            {unit && <span className="text-[11px] text-gray-400 w-6">{unit}</span>}
        </div>
    );
};

// -----------------------------------------------------------------------------
// GRID & ALIGNMENT
// The grid is drawn in page millimetres (an SVG with a 297 × 210 viewBox), so it
// lines up exactly with the values stored in the template at every zoom level.
// -----------------------------------------------------------------------------

const PAGE_W_MM = 297;
const PAGE_H_MM = 210;
const SNAP_THRESHOLD_MM = 1.5;
const GRID_PREFS_KEY = 'certDesigner.gridPrefs';

const loadGridPrefs = () => {
    try {
        const raw = window.localStorage?.getItem(GRID_PREFS_KEY);
        if (raw) return { gridSize: 10, snapToGrid: false, smartGuides: true, showRulers: true, ...JSON.parse(raw) };
    } catch (e) { /* storage unavailable */ }
    return { gridSize: 10, snapToGrid: false, smartGuides: true, showRulers: true };
};

const pctToMm = (pct) => (pct / 100) * PAGE_W_MM;
const mmToPct = (mm) => (mm / PAGE_W_MM) * 100;
const round2 = (v) => Math.round(v * 100) / 100;

const GridOverlay = ({ gridSize, showRulers, guides }) => {
    const lines = [];
    if (gridSize > 0) {
        const majorEvery = gridSize >= 10 ? 5 : 10; // a darker line every 50mm
        for (let x = gridSize, i = 1; x < PAGE_W_MM; x += gridSize, i++) {
            const major = i % majorEvery === 0;
            lines.push(<line key={`v${x}`} x1={x} y1={0} x2={x} y2={PAGE_H_MM} stroke={major ? 'rgba(14,116,144,0.45)' : 'rgba(14,116,144,0.18)'} strokeWidth={major ? 0.3 : 0.15} />);
            if (showRulers && major) lines.push(<text key={`vt${x}`} x={x + 0.8} y={3.2} fontSize={2.6} fill="rgba(14,116,144,0.9)">{x}</text>);
        }
        for (let y = gridSize, i = 1; y < PAGE_H_MM; y += gridSize, i++) {
            const major = i % majorEvery === 0;
            lines.push(<line key={`h${y}`} x1={0} y1={y} x2={PAGE_W_MM} y2={y} stroke={major ? 'rgba(14,116,144,0.45)' : 'rgba(14,116,144,0.18)'} strokeWidth={major ? 0.3 : 0.15} />);
            if (showRulers && major) lines.push(<text key={`ht${y}`} x={0.8} y={y - 0.8} fontSize={2.6} fill="rgba(14,116,144,0.9)">{y}</text>);
        }
    }
    return (
        <svg
            viewBox={`0 0 ${PAGE_W_MM} ${PAGE_H_MM}`}
            preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 20 }}
        >
            {lines}
            {/* Page centre lines */}
            <line x1={PAGE_W_MM / 2} y1={0} x2={PAGE_W_MM / 2} y2={PAGE_H_MM} stroke="rgba(239,68,68,0.55)" strokeWidth={0.3} strokeDasharray="2 1.5" />
            <line x1={0} y1={PAGE_H_MM / 2} x2={PAGE_W_MM} y2={PAGE_H_MM / 2} stroke="rgba(239,68,68,0.35)" strokeWidth={0.3} strokeDasharray="2 1.5" />
            {/* Live alignment guides while dragging */}
            {(guides?.v || []).map(mm => (
                <line key={`gv${mm}`} x1={mm} y1={0} x2={mm} y2={PAGE_H_MM} stroke="#d946ef" strokeWidth={0.45} />
            ))}
            {(guides?.h || []).map(mm => (
                <line key={`gh${mm}`} x1={0} y1={mm} x2={PAGE_W_MM} y2={mm} stroke="#d946ef" strokeWidth={0.45} />
            ))}
        </svg>
    );
};

// -----------------------------------------------------------------------------
// APP BRANDING
// Single place to change how the web app identifies itself inside the designer
// so it reads as a page of the site rather than a floating tool. Edit these
// three values (or pass `branding` into CertificateDesigner) to match the rest
// of the app. logoSrc points at a file in /public.
// -----------------------------------------------------------------------------

export const APP_BRANDING = {
    name: 'National Child Health Program',
    subtitle: 'Training & Certification System',
    logoSrc: '/certificate/ch-logo.png'
};

// -----------------------------------------------------------------------------
// REAL CERTIFICATE PREVIEW
// Runs the exact pipeline a download uses (layering, asset inlining, Arabic name
// lookup, html2canvas) and shows the resulting page. Nothing is approximated, so
// what appears here is what the PDF will contain.
//
// `course` is either a stored course (the pipeline re-reads it and applies the
// templates, exactly like a download) or, from the designer, an already-layered
// course marked __certCourseResolved so the UNSAVED edits are what gets drawn.
// -----------------------------------------------------------------------------

const SAMPLE_PARTICIPANT = {
    en: { id: 'preview', name: 'Ahmed Mohamed Ali Hassan' },
    ar: { id: 'preview', name: 'أحمد محمد علي حسن' }
};

// Kept as a local name; the rule itself lives in constants.js so the approval
// snapshot and the printed certificate cannot drift apart.
const subCourseFor = (course, participant) => certificateSubCourseOf(course, participant);

export function CertificatePreviewModal({ course, federalProgramManagerName = '', onClose, defaultLanguage = 'en', note = '', defaultParticipantId = '' }) {
    const { t } = useTranslation();
    const [language, setLanguage] = useState(defaultLanguage);
    const [participants, setParticipants] = useState([]);
    const [listLoaded, setListLoaded] = useState(false);
    const [participantId, setParticipantId] = useState(defaultParticipantId || '__sample');
    const [imageUrl, setImageUrl] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [zoomed, setZoomed] = useState(false);
    const canvasRef = useRef(null);
    const runRef = useRef(0);

    const canListParticipants = !!course?.id && !course.__templateSample;

    useEffect(() => {
        if (!canListParticipants) return;
        let alive = true;
        (async () => {
            try {
                const list = await listAllParticipantsForCourse(course.id, { source: navigator.onLine ? 'server' : 'cache' });
                if (alive) setParticipants((list || []).filter(p => !p.isDeleted).sort((a, b) => (a.name || '').localeCompare(b.name || '')));
            } catch (err) {
                console.warn('[Certificate preview] Could not load participants.', err);
            } finally {
                if (alive) setListLoaded(true);
            }
        })();
        return () => { alive = false; };
    }, [course?.id, canListParticipants]);

    const participant = participantId === '__sample'
        ? SAMPLE_PARTICIPANT[language]
        : participants.find(p => p.id === participantId) || SAMPLE_PARTICIPANT[language];

    const render = useCallback(async () => {
        const run = ++runRef.current;
        setBusy(true);
        setError('');
        try {
            const canvas = await generateCertificatePdf(
                course,
                participant,
                federalProgramManagerName,
                subCourseFor(course, participant),
                language
            );
            if (run !== runRef.current) return; // a newer render started
            if (!canvas) throw new Error(t('certificates.preview.draw_failed', 'The certificate could not be drawn. See the console for details.'));
            canvasRef.current = canvas;
            setImageUrl(canvas.toDataURL('image/jpeg', 0.92));
        } catch (err) {
            if (run === runRef.current) setError(err.message || String(err));
        } finally {
            if (run === runRef.current) setBusy(false);
        }
    }, [course, participant, federalProgramManagerName, language, t]);

    // Redraw whenever the language or participant changes. A participant chosen
    // in advance is drawn once their record has loaded, not as the sample.
    const waitingFor = participantId !== '__sample' && !participants.some(p => p.id === participantId) && !listLoaded;
    useEffect(() => { if (!waitingFor) render(); }, [language, participantId, waitingFor]); // eslint-disable-line react-hooks/exhaustive-deps

    const buildPdf = () => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const pdf = new jsPDF('landscape', 'mm', 'a4');
        pdf.addImage(canvas.toDataURL('image/jpeg', 1), 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
        return pdf;
    };

    const openPdf = async () => {
        const pdf = buildPdf();
        if (!pdf) return;
        if (Capacitor.isNativePlatform()) {
            await saveAndOpenPdf(pdf, `Certificate_Preview_${language.toUpperCase()}.pdf`);
            return;
        }
        const url = pdf.output('bloburl');
        const win = window.open(url, '_blank');
        if (!win) await saveAndOpenPdf(pdf, `Certificate_Preview_${language.toUpperCase()}.pdf`); // pop-up blocked
    };

    const downloadPdf = async () => {
        const pdf = buildPdf();
        if (!pdf) return;
        const who = participantId === '__sample' ? 'Sample' : (participant.name || 'Participant').replace(/\s+/g, '_');
        await saveAndOpenPdf(pdf, `Certificate_Preview_${who}_${language.toUpperCase()}.pdf`);
    };

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-[70] bg-slate-900/80 flex flex-col" role="dialog" aria-modal="true" aria-label={t('certificates.preview.title', 'Certificate preview')}>
            <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-white border-b border-gray-200 shadow">
                <Eye className="h-4 w-4 text-sky-700" />
                <h2 className="font-bold text-gray-900 text-sm mr-2">{t('certificates.preview.title', 'Certificate preview')}</h2>
                <span className="text-[11px] text-gray-500 hidden md:inline">
                    {t('certificates.preview.same_engine', 'Drawn by the same engine as the download — this is exactly what will be produced.')}
                </span>

                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <div className="flex rounded overflow-hidden border border-gray-300">
                        <button type="button" onClick={() => setLanguage('en')} disabled={busy} className={`px-2.5 py-1 text-xs font-semibold ${language === 'en' ? 'bg-sky-600 text-white' : 'bg-white text-gray-700'}`}>EN</button>
                        <button type="button" onClick={() => setLanguage('ar')} disabled={busy} className={`px-2.5 py-1 text-xs font-semibold ${language === 'ar' ? 'bg-sky-600 text-white' : 'bg-white text-gray-700'}`}>عربي</button>
                    </div>

                    <select
                        value={participantId}
                        onChange={e => setParticipantId(e.target.value)}
                        disabled={busy}
                        className="border border-gray-300 rounded px-2 py-1 text-xs bg-white max-w-[14rem]"
                        title={t('certificates.preview.whose', 'Whose certificate to draw')}
                    >
                        <option value="__sample">{t('certificates.preview.sample_name', 'Sample name')}</option>
                        {participants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>

                    <button type="button" onClick={render} disabled={busy} className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-300 rounded bg-white hover:bg-gray-50" title={t('certificates.preview.draw_again', 'Draw again')}>
                        <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> {t('certificates.preview.refresh', 'Refresh')}
                    </button>
                    <button type="button" onClick={openPdf} disabled={busy || !imageUrl} className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-300 rounded bg-white hover:bg-gray-50 disabled:opacity-50">
                        <Eye className="h-3.5 w-3.5" /> {t('certificates.preview.open_pdf', 'Open as PDF')}
                    </button>
                    <button type="button" onClick={downloadPdf} disabled={busy || !imageUrl} className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50">
                        <Download className="h-3.5 w-3.5" /> {t('certificates.preview.download', 'Download')}
                    </button>
                    <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-gray-100" aria-label={t('certificates.preview.close', 'Close preview')}>
                        <X className="h-4 w-4" />
                    </button>
                </div>
            </div>

            {note && (
                <div className="px-4 py-1.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border-b border-amber-200">{note}</div>
            )}

            <div className="flex-1 overflow-auto p-6 flex items-start justify-center">
                {error ? (
                    <div className="bg-white rounded-lg p-6 max-w-md text-center">
                        <p className="font-semibold text-red-700 mb-2">{t('certificates.preview.failed', 'Preview failed')}</p>
                        <p className="text-sm text-gray-600 mb-4">{error}</p>
                        <Button onClick={render}>{t('certificates.preview.try_again', 'Try again')}</Button>
                    </div>
                ) : (
                    <div className="relative" style={{ width: zoomed ? 'min(1600px, 200%)' : 'min(100%, calc((100vh - 140px) * 297 / 210))' }}>
                        {imageUrl && (
                            <img
                                src={imageUrl}
                                alt={t('certificates.preview.title', 'Certificate preview')}
                                onClick={() => setZoomed(z => !z)}
                                className={`w-full h-auto bg-white shadow-2xl ${zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'} ${busy ? 'opacity-40' : ''}`}
                            />
                        )}
                        {busy && (
                            <div className={`${imageUrl ? 'absolute inset-0' : 'bg-white rounded-lg shadow-2xl'} flex flex-col items-center justify-center gap-2`} style={imageUrl ? undefined : { aspectRatio: '297 / 210' }}>
                                <Spinner />
                                <span className="text-xs font-semibold text-gray-700 bg-white/90 rounded px-2 py-0.5">{t('certificates.preview.rendering', 'Rendering certificate…')}</span>
                            </div>
                        )}
                    </div>
                )}
            </div>
            <p className="text-center text-[11px] text-slate-300 pb-2">{t('certificates.preview.zoom_hint', 'Click the page to zoom. Esc closes.')}</p>
        </div>
    );
}

// -----------------------------------------------------------------------------
// FULL-PAGE CERTIFICATE DESIGNER
// Click an element on the canvas (or in the list) to select it, drag it to move
// it on both axes, and edit its text, colour, size and position in the side
// panel. Everything writes into the same customCertificate keys the PDF reads.
// -----------------------------------------------------------------------------

/** Chooses which participants a design is for. */
function DesignParticipantsModal({ people, selected, hasOwnDesign, onClose, onConfirm }) {
    const { t } = useTranslation();
    const [ids, setIds] = useState(selected);
    const [search, setSearch] = useState('');
    const q = search.trim().toLowerCase();
    const shown = people.filter(p => !q || [p.name, p.nameEn, p.nameAr, p.group, p.imci_sub_type].some(v => String(v || '').toLowerCase().includes(q)));
    const toggle = (id) => setIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

    return (
        <Modal isOpen onClose={onClose} title={t('certificates.designer.people_title', 'Give chosen participants their own certificate design')}>
            <div className="p-4 space-y-3">
                <p className="text-sm text-gray-600">{t('certificates.designer.people_intro', 'Choose one or more participants. The design you save will print on their certificates only.')}</p>
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('certificates.designer.people_search', 'Search by name, group or sub-course')} />
                <div className="max-h-[45vh] overflow-y-auto border border-gray-200 rounded divide-y">
                    {shown.map(p => (
                        <label key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50">
                            <input type="checkbox" checked={ids.includes(p.id)} onChange={() => toggle(p.id)} />
                            <span className="flex-1 min-w-0 break-words">{p.name}</span>
                            {hasOwnDesign(p.id) && <span className="shrink-0 text-[11px] font-semibold rounded px-1.5 py-0.5 bg-violet-100 text-violet-800">{t('certificates.designer.has_own_design', 'Special design')}</span>}
                        </label>
                    ))}
                    {!shown.length && <p className="p-4 text-sm text-gray-500 text-center">{t('certificates.designer.people_none', 'No participants match.')}</p>}
                </div>
                {ids.length > 1 && ids.some(hasOwnDesign) && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">{t('certificates.designer.people_overwrite', 'Saving gives everyone chosen the same design and replaces any special design they already have.')}</p>
                )}
                <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={onClose}>{t('certificates.common.cancel', 'Cancel')}</Button>
                    <Button onClick={() => onConfirm(ids)} disabled={!ids.length}>{t('certificates.designer.people_confirm', 'Design for {{count}} selected', { count: ids.length })}</Button>
                </div>
            </div>
        </Modal>
    );
}

export function CertificateDesigner({
    course, onBack, onSaveSuccess, branding = APP_BRANDING,
    // scope.kind: 'course' (this course's own overrides), 'courseType' (the
    // template for scope.courseType) or 'general' (the template for everything).
    scope = { kind: 'course' },
    // For template scopes: the stored template config to start from.
    initialConfig = null,
    // Course scope: open straight on these participants' own design.
    initialParticipantIds = [],
    // Only used for the preview, so the manager's name matches a real download.
    federalProgramManagerName = ''
}) {
    const { t } = useTranslation();
    const scopeKind = scope?.kind || 'course';
    const isTemplateScope = scopeKind !== 'course';
    const templateDocId = scopeKind === 'general'
        ? GENERAL_TEMPLATE_ID
        : scopeKind === 'subCourse'
            ? subCourseTemplateId(scope.courseType, scope.subCourse)
            : scopeKind === 'courseType'
                ? courseTypeTemplateId(scope.courseType)
                : null;
    const excludedKeys = scopeKind === 'general'
        ? GENERAL_TEMPLATE_EXCLUDED_KEYS
        : (scopeKind === 'courseType' || scopeKind === 'subCourse') ? TEMPLATE_EXCLUDED_KEYS : [];
    const scopeLabel = scopeKind === 'general'
        ? t('certificates.designer.scope_general', 'General template (all courses)')
        : scopeKind === 'subCourse'
            ? t('certificates.designer.scope_sub', 'Sub-course template: {{sub}} ({{type}})', { sub: subCourseLabel(scope.subCourse, scope.courseType), type: scope.courseType })
            : scopeKind === 'courseType'
                ? t('certificates.designer.scope_type', 'Course-type template: {{type}} (all sub-courses)', { type: scope.courseType })
                : t('certificates.designer.scope_course', 'This course only');

    // Course scope only: which sub-course this draft is for ('' = all of them).
    const [draftSub, setDraftSub] = useState('');
    // Course scope only: the participants this draft is for. Empty = everybody.
    // Takes the place of draftSub while any are chosen.
    const [draftPeople, setDraftPeople] = useState(() => (isTemplateScope ? [] : initialParticipantIds));
    const peopleMode = draftPeople.length > 0;
    const [people, setPeople] = useState([]);
    const [pickerOpen, setPickerOpen] = useState(false);
    // Drafts saved in this session. The `course` prop is the copy the list
    // handed over and is not refreshed, so switching sub-course after a save
    // would otherwise reload the old draft.
    const savedDraftsRef = useRef({});
    const startingOwn = (sub = draftSub, ids = draftPeople) => {
        if (isTemplateScope) return initialConfig || {};
        const c = { ...(course || {}), ...savedDraftsRef.current };
        // Several participants: start from the first one who has a design.
        if (ids.length) return ids.map(id => participantOwnConfig(c, id)).find(cfg => Object.keys(cfg).length) || {};
        return sub ? subCourseOwnConfig(c, sub) : (c.customCertificate || {});
    };

    // ownData = what this layer stores. inherited = the layers beneath it.
    // data = what actually prints (inherited, then ownData on top); every
    // position / preview calculation reads `data`, every edit writes `ownData`.
    const [ownData, setOwnData] = useState(startingOwn);
    const [inherited, setInherited] = useState({});
    const data = useMemo(() => mergeCertificateConfigs(inherited, ownData), [inherited, ownData]);
    const [language, setLanguage] = useState('en');
    const [selectedId, setSelectedId] = useState('title');
    // Phones only: which pane shows under the certificate.
    const [mobilePane, setMobilePane] = useState('props');
    // Phones only: the tool row (language, zoom, grid, template, preview) folds away.
    const [showTools, setShowTools] = useState(false);
    // The small editor that sits on the certificate next to the selected box.
    const [quickClosed, setQuickClosed] = useState(false);
    const quickInputRef = useRef(null);
    const [isSaving, setIsSaving] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [zoom, setZoom] = useState('fit');
    const [showGuides, setShowGuides] = useState(true);
    const [showRealPreview, setShowRealPreview] = useState(false);
    const [gridPrefs, setGridPrefs] = useState(loadGridPrefs);
    const [activeGuides, setActiveGuides] = useState(null);
    const updateGridPrefs = (patch) => setGridPrefs(prev => {
        const next = { ...prev, ...patch };
        try { window.localStorage?.setItem(GRID_PREFS_KEY, JSON.stringify(next)); } catch (e) { /* ignore */ }
        return next;
    });
    const gridPrefsRef = useRef(gridPrefs);
    useEffect(() => { gridPrefsRef.current = gridPrefs; }, [gridPrefs]);

    const canvasRef = useRef(null);
    const [fitScale, setFitScale] = useState(0.5);
    const scaleRef = useRef(fitScale);
    const dragRef = useRef(null);

    const fileRef = useRef(null);
    const [activeUploadKey, setActiveUploadKey] = useState(null);
    const [uploadingAsset, setUploadingAsset] = useState(null);

    useEffect(() => { savedDraftsRef.current = {}; setOwnData(startingOwn()); setDirty(false); }, [course, initialConfig]); // eslint-disable-line react-hooks/exhaustive-deps


    const scale = zoom === 'fit' ? fitScale : Number(zoom);
    useEffect(() => { scaleRef.current = scale; }, [scale]);

    useEffect(() => {
        const el = canvasRef.current;
        if (!el) return;
        const update = () => { const w = el.clientWidth; if (w > 0) setFitScale(w / PAGE_W_PX); };
        update();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', update);
            return () => window.removeEventListener('resize', update);
        }
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const set = useCallback((key, value) => {
        setOwnData(prev => ({ ...prev, [key]: value }));
        setDirty(true);
    }, []);

    const isArabic = language === 'ar';
    // Course-level signature images (manager, director, stamp) are not part of
    // `data`, so removing one has to be written to Firestore immediately. This
    // shadow layer lets the canvas reflect the removal without waiting for the
    // parent to hand down a refreshed course.
    const [courseOverrides, setCourseOverrides] = useState({});
    const liveCourse = useMemo(() => ({ ...(course || {}), ...courseOverrides }), [course, courseOverrides]);

    const hasStamp = !!liveCourse.approvedProgramStampUrl;
    // Resolved from the UNSAVED edits, not just the stored doc, so typing a name
    // makes the third/fourth signature appear on the canvas immediately.
    const sigInfo = useMemo(
        () => resolveCertificateSignatories({ ...liveCourse, customCertificate: data || {} }),
        [liveCourse, data]
    );
    const hasThirdParty = sigInfo.thirdPartyEnabled;
    const hasFourthParty = sigInfo.fourthPartyEnabled;
    // The sub-course that prints is the PARTICIPANT's, so look where the real
    // download looks: participant records first, then group assignments, then the
    // course. Otherwise the designer can hide a line that still prints.
    const [participantSubCourse, setParticipantSubCourse] = useState('');
    // Every sub-course this course prints, so a draft can be saved for one of them.
    const [courseSubCourses, setCourseSubCourses] = useState([]);
    useEffect(() => {
        setParticipantSubCourse('');
        setCourseSubCourses([]);
        setPeople([]);
        if (isTemplateScope || !course?.id) return;
        let alive = true;
        (async () => {
            try {
                const list = await listAllParticipantsForCourse(course.id, { source: navigator.onLine ? 'default' : 'cache' });
                const live = (list || []).filter(p => !p.isDeleted);
                const found = live.find(p => p.imci_sub_type)?.imci_sub_type || '';
                const subs = [];
                const add = (v) => { const n = String(v || '').trim(); if (n && !subs.some(x => sameSubName(x, n))) subs.push(n); };
                live.forEach(p => add(certificateSubCourseOf(course, p)));
                (course.facilitatorAssignments || []).forEach(a => add(a?.imci_sub_type));
                add(course.director_imci_sub_type);
                Object.keys(course.customCertificateBySub || {}).forEach(add);
                if (alive) {
                    setParticipantSubCourse(found);
                    setCourseSubCourses(subs);
                    setPeople(withoutPractice(live).sort((a, b) => (a.name || '').localeCompare(b.name || '')));
                }
            } catch (err) {
                console.warn('[Certificate designer] Could not check participant sub-courses.', err);
            }
        })();
        return () => { alive = false; };
    }, [course?.id, isTemplateScope]);

    const firstPerson = peopleMode ? people.find(p => p.id === draftPeople[0]) : null;
    const autoSubCourse = (firstPerson && certificateSubCourseOf(course, firstPerson))
        || draftSub
        || participantSubCourse
        || course?.facilitatorAssignments?.find(a => a.imci_sub_type)?.imci_sub_type
        || course?.director_imci_sub_type
        || '';
    // Declared after autoSubCourse on purpose: reading it in the dependency
    // list before its `const` line threw on every render and blanked the designer.
    useEffect(() => {
        let alive = true;
        (async () => {
            let cfg = {};
            if (scopeKind === 'course') {
                const sub = autoSubCourse || course?.director_imci_sub_type || null;
                cfg = await loadInheritedCertificateConfig(course?.course_type, sub);
                // A sub-course draft sits on top of the course's all-sub-courses draft.
                if (peopleMode) {
                    // A participant's design sits on top of everything the course prints for them.
                    const c = { ...(course || {}), ...savedDraftsRef.current };
                    cfg = mergeCertificateConfigs(cfg, c.customCertificate || {}, subCourseOwnConfig(c, sub));
                } else if (draftSub) cfg = mergeCertificateConfigs(cfg, savedDraftsRef.current.customCertificate || course?.customCertificate || {});
            } else if (scopeKind === 'subCourse') {
                cfg = await loadInheritedCertificateConfig(scope.courseType, null); // general + courseType
            } else if (scopeKind === 'courseType') {
                cfg = await loadInheritedCertificateConfig(null); // general only
            }
            if (alive) setInherited(cfg || {});
        })();
        return () => { alive = false; };
    }, [scopeKind, course?.course_type, autoSubCourse, draftSub, peopleMode, course?.customCertificate, scope?.courseType, scope?.subCourse]);

    const subCourseMode = data.subCourseMode || 'auto';
    const typedSubCourse = !!(data.subCourseEn || data.subCourseAr);
    const hasSubCourse = subCourseMode === 'hide'
        ? false
        : subCourseMode === 'customOnly'
            ? typedSubCourse
            : !!(autoSubCourse || course?.course_type === 'IMNCI' || typedSubCourse);

    // Mirrors the template's own signature geometry so the drag handles sit on
    // top of where the blocks actually render.
    const sigCount = 2 + (hasThirdParty ? 1 : 0) + (hasFourthParty ? 1 : 0);
    const defaultSideWidth = sigCount >= 4 ? 65 : sigCount === 3 ? 80 : CERT_DEFAULTS.signatureWidth;
    const sideWidth = readNum(data, 'signatureWidth', defaultSideWidth);
    const sideCentrePct = ((5 + sideWidth / 2) / 297) * 100;
    const slotFor = useCallback(
        (i) => sideCentrePct + ((100 - 2 * sideCentrePct) * i) / (sigCount - 1),
        [sideCentrePct, sigCount]
    );

    // Which signatories actually have an image to position. The manager/director
    // images live on the course document; the third/fourth may also be sitting in
    // the unsaved form state.
    const managerImg = !!liveCourse.approvedByManagerSignatureUrl;
    const directorImg = !!certificateDirectorSignature(liveCourse);
    const thirdImg = !!(data.thirdPartySignatureUrl || liveCourse.approvedThirdPartySignatureUrl);
    const fourthImg = !!(data.fourthPartySignatureUrl || liveCourse.approvedFourthPartySignatureUrl);

    const signatureImages = useMemo(() => {
        const mgrLeftKey = isArabic ? 'sigRightLeft' : 'sigLeftLeft';
        const dirLeftKey = isArabic ? 'sigLeftLeft' : 'sigRightLeft';
        const mgrLeftDef = slotFor(isArabic ? sigCount - 1 : 0);
        const dirLeftDef = slotFor(isArabic ? 0 : sigCount - 1);
        return [
            managerImg && { block: 'manager', label: t('certificates.designer.program_manager', 'Program Manager'), blockLeftKey: mgrLeftKey, blockLeftDef: mgrLeftDef },
            directorImg && { block: 'director', label: t('certificates.designer.course_director', 'Course Director'), blockLeftKey: dirLeftKey, blockLeftDef: dirLeftDef },
            thirdImg && hasThirdParty && { block: 'third', label: t('certificates.designer.third_signature', 'Third signature'), blockLeftKey: 'sigThirdLeft', blockLeftDef: slotFor(1) },
            fourthImg && hasFourthParty && { block: 'fourth', label: t('certificates.designer.fourth_signature', 'Fourth signature'), blockLeftKey: 'sigFourthLeft', blockLeftDef: slotFor(hasFourthParty ? 2 : 1) }
        ].filter(Boolean);
    }, [isArabic, slotFor, sigCount, managerImg, directorImg, thirdImg, fourthImg, hasThirdParty, hasFourthParty, t]);

    // Values a per-element override falls back to. They are read from the live
    // edits, so the placeholder in each box always shows what the certificate
    // would actually print if that box were left blank.
    const sharedSigTop = readNum(data, 'signatureTop', CERT_DEFAULTS.signatureTop);
    const sharedNameFs = readNum(data, 'signatureNameFontSize', CERT_DEFAULTS.signatureNameFontSize);
    const sharedRoleFs = readNum(data, 'signatureRoleFontSize', CERT_DEFAULTS.signatureRoleFontSize);
    const thirdWidthDef = readNum(data, 'thirdSignatureWidth', defaultSideWidth);
    const logoTopDef = defaultLogoTop(data);
    const logoLeftFor = useCallback((slot) => defaultLogoLeft(data, slot, isArabic), [data, isArabic]);
    const logoGroupDef = useCallback((g) => (isArabic ? 100 - logoGroupLeft(data, g) : CERT_DEFAULTS[g]), [data, isArabic]);
    const xlogoLeftDef = useCallback((id) => defaultXlogoLeft(data, id, isArabic), [data, isArabic]);

    // Text boxes show the wording that currently prints, so it can be edited in
    // place. Nothing is stored until the box is actually changed.
    const [editedTexts, setEditedTexts] = useState(() => new Set());
    const currentText = (key) => {
        const lang = key.endsWith('Ar') ? 'ar' : 'en';
        const base = key.replace(/(En|Ar)$/, '');
        // On a course, always prioritize the course's own live director and program manager
        if (scopeKind === 'course') {
            if (base === 'directorTitle') {
                const dir = firstFilled(liveCourse.approvedDirectorName, liveCourse.director);
                if (dir) return stripHonorific(dir);
            }
            if (base === 'managerTitle') {
                const mgr = firstFilled(liveCourse.approvedByManagerName, liveCourse.program_manager, federalProgramManagerName);
                if (mgr) return stripHonorific(mgr);
            }
        }
        if (firstFilled(inherited[key])) return inherited[key];
        if (TEXT_DEFAULTS[key]) return TEXT_DEFAULTS[key];
        if (typeof CERT_DEFAULTS[key] === 'string') return CERT_DEFAULTS[key];
        const subForTitle = scopeKind === 'subCourse' ? scope.subCourse : autoSubCourse;
        if (base === 'courseTitle') return liveCourse.course_type ? getCertificateCourseTitle(liveCourse.course_type, lang, subForTitle) : '';
        if (base === 'managerTitle') return stripHonorific(firstFilled(liveCourse.approvedByManagerName, liveCourse.program_manager, federalProgramManagerName));
        if (base === 'directorTitle') return stripHonorific(certificateDirectorName(liveCourse));
        if (base === 'place') {
            if (isTemplateScope) return '';
            const st = lang === 'ar'
                ? (Array.isArray(liveCourse.states) ? liveCourse.states.map(x => STATE_LOCALITIES[x]?.ar || x).join('، ') : (STATE_LOCALITIES[liveCourse.state]?.ar || liveCourse.state || ''))
                : (Array.isArray(liveCourse.states) ? liveCourse.states.join(', ') : (liveCourse.state || ''));
            const hall = (lang === 'en' && liveCourse.hall_english) ? liveCourse.hall_english : (liveCourse.hall || '');
            return hall ? `${st} - ${hall}` : st;
        }
        return '';
    };
    const textValue = (key) => (editedTexts.has(key) ? (ownData[key] || '') : (ownData[key] || currentText(key)));
    const setText = (key, value) => {
        setEditedTexts(prev => (prev.has(key) ? prev : new Set(prev).add(key)));
        set(key, value);
    };

    const hiddenLogos = useMemo(
        () => Object.fromEntries(LOGO_SLOTS.map(s => [s.n, !!data[`hideLogo${s.n}`]])),
        [data]
    );
    const ownExtraIds = getExtraLogoIds(ownData);
    const extraLogos = useMemo(() => getExtraLogoIds(data).map(id => ({
        id,
        label: data[xlogoKey(id, 'Label')] || '',
        src: data[xlogoKey(id, 'Src')] || '',
        hidden: !!data[xlogoKey(id, 'Hidden')],
        inherited: !ownExtraIds.includes(id)
    })), [data, ownExtraIds.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

    const addExtraLogo = () => {
        const id = newExtraLogoId();
        setOwnData(prev => ({
            ...prev,
            extraLogoIds: [...getExtraLogoIds(prev), id],
            [xlogoKey(id, 'Top')]: String(Math.round(logoTopDef)),
            [xlogoKey(id, 'Left')]: '50',
            [xlogoKey(id, 'Height')]: String(EXTRA_LOGO_DEFAULT_HEIGHT)
        }));
        setDirty(true);
        setSelectedId(`xlogo:${id}`);
    };

    const deleteExtraLogo = async (id) => {
        if (!await confirmDialog(t('certificates.designer.confirm_delete_logo', 'Delete this logo from the template?'))) return;
        setOwnData(prev => {
            const next = {};
            Object.entries(prev).forEach(([k, v]) => { if (!k.startsWith(`xlogo_${id}_`)) next[k] = v; });
            next.extraLogoIds = getExtraLogoIds(prev).filter(x => x !== id);
            return next;
        });
        setDirty(true);
        setSelectedId('logoRow');
    };

    const elements = useMemo(
        () => buildEditorElements({
            isArabic, hasStamp, hasThirdParty, hasFourthParty, hasSubCourse, slotFor, sigCount,
            subCourseMode, autoSubCourse,
            hideManager: !!data.hideManager, hideDirector: !!data.hideDirector,
            showSealNotice: !!data.showSealNotice, signatureImages,
            logoTopDef, logoLeftFor, logoGroupDef, xlogoLeftDef, hiddenLogos, extraLogos,
            sharedSigTop, sharedNameFs, sharedRoleFs,
            sideWidthDef: defaultSideWidth, thirdWidthDef, t
        }),
        [isArabic, hasStamp, hasThirdParty, hasFourthParty, hasSubCourse, slotFor, sigCount, subCourseMode, autoSubCourse,
         data.hideManager, data.hideDirector, data.showSealNotice, signatureImages,
         logoTopDef, logoLeftFor, logoGroupDef, xlogoLeftDef, hiddenLogos, extraLogos, sharedSigTop, sharedNameFs, sharedRoleFs, defaultSideWidth, thirdWidthDef, t]
    );

    const selected = elements.find(e => e.id === selectedId) || elements[0];

    // Text blocks that sit on top of each other (like a sub-course line under a
    // moved place/date block). Box sizes are the designer's estimates of each
    // block's printed footprint, so this is a warning, not a guarantee.
    const overlaps = useMemo(() => {
        const TEXT_IDS = ['header', 'title', 'name', 'completion', 'courseTitle', 'subCourse', 'placeDate', 'sealNotice'];
        const boxes = elements
            .filter(el => TEXT_IDS.includes(el.id) && !el.inactive)
            .map(el => {
                const top = readNum(data, el.topKey, el.topDef);
                const centre = el.leftKey ? readNum(data, el.leftKey, el.leftDef) : 50;
                return { el, top, bottom: top + el.box.heightMm, left: centre - el.box.widthPct / 2, right: centre + el.box.widthPct / 2 };
            });
        const pairs = [];
        for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i], b = boxes[j];
                const vertical = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                const horizontal = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                if (vertical > 1 && horizontal > 0) pairs.push([a.el, b.el]);
            }
        }
        return pairs;
    }, [elements, data]);
    const overlappingIds = useMemo(() => new Set(overlaps.flat().map(el => el.id)), [overlaps]);

    const previewCourse = useMemo(() => ({ ...liveCourse, customCertificate: data || {} }), [liveCourse, data]);

    // For the real preview: already layered with the unsaved edits, and marked
    // resolved so the pipeline doesn't re-read the stored copy over them.
    const realPreviewCourse = useMemo(() => ({
        ...liveCourse,
        ...savedDraftsRef.current,
        ...(peopleMode
            // Only the chosen participants show the draft; anybody else picked
            // in the preview shows what they really print.
            ? {
                customCertificate: inherited,
                __ownCustomCertificate: savedDraftsRef.current.customCertificate || liveCourse.customCertificate || {},
                customCertificateByParticipant: {
                    ...(savedDraftsRef.current.customCertificateByParticipant || liveCourse.customCertificateByParticipant || {}),
                    ...Object.fromEntries(draftPeople.map(id => [id, ownData]))
                }
            }
            : { customCertificate: data || {}, __ownCustomCertificate: ownData }),
        __certCourseResolved: true
    }), [liveCourse, data, ownData, inherited, peopleMode, draftPeople]);

    // Where each positioned element sits, in page millimetres. Used by the smart
    // guides and by the “Align” tools. Signature images are left out: they move
    // in their own block-relative frame.
    const anchorOf = useCallback((el) => {
        if (!el || el.axes || !el.topKey) return null;
        const top = readNum(data, el.topKey, el.topDef);
        const height = el.boxHeightKey ? readNum(data, el.boxHeightKey, el.boxHeightDef) : null;
        return {
            id: el.id,
            top,
            bottom: height !== null ? top + height : null,
            centreX: el.leftKey ? pctToMm(readNum(data, el.leftKey, el.leftDef)) : null
        };
    }, [data]);

    // --- dragging ---
    const onMove = useCallback((e) => {
        const d = dragRef.current;
        if (!d) return;
        const s = scaleRef.current;
        const dyMm = (e.clientY - d.startY) / (MM_TO_PX * s);
        const dxMm = (e.clientX - d.startX) / (MM_TO_PX * s);
        const clamp = (v, lo, hi) => Math.round(Math.min(hi, Math.max(lo, v)));

        // Signature images use a different frame from the layout blocks: both axes
        // are in millimetres relative to their own block, and the vertical value is
        // a distance UP from the baseline, so dragging down has to decrease it.
        if (d.axes) {
            const a = d.axes;
            if (a.xKey) set(a.xKey, String(clamp(d.startX2 + dxMm, a.xMin, a.xMax)));
            if (a.yKey) set(a.yKey, String(clamp(d.startY2 + (a.yInvert ? -dyMm : dyMm), a.yMin, a.yMax)));
            return;
        }

        const prefs = gridPrefsRef.current;
        const grid = Number(prefs.gridSize) || 0;
        const clampF = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

        let top = d.startTop + dyMm;
        let centreX = d.leftKey ? pctToMm(d.startLeft) + dxMm : null;
        const guides = { v: [], h: [] };

        // 1. Snap to the grid.
        if (prefs.snapToGrid && grid > 0 && !e.altKey) {
            top = Math.round(top / grid) * grid;
            if (centreX !== null) centreX = Math.round(centreX / grid) * grid;
        }

        // 2. Smart guides win over the grid: line up with the page centre or with
        //    another element's top, bottom or centre. Hold Alt to move freely.
        if (prefs.smartGuides && !e.altKey) {
            const bestMatch = (value, candidates) => {
                let best = null;
                candidates.forEach(c => {
                    if (c === null || c === undefined) return;
                    const dist = Math.abs(c - value);
                    if (dist <= SNAP_THRESHOLD_MM && (!best || dist < best.dist)) best = { value: c, dist };
                });
                return best;
            };
            const heightMm = d.heightMm || 0;
            const yTargets = [PAGE_H_MM / 2];
            d.others.forEach(o => { yTargets.push(o.top); if (o.bottom !== null) yTargets.push(o.bottom); });

            const topHit = bestMatch(top, yTargets);
            const bottomHit = heightMm ? bestMatch(top + heightMm, yTargets) : null;
            if (topHit && (!bottomHit || topHit.dist <= bottomHit.dist)) {
                top = topHit.value; guides.h.push(topHit.value);
            } else if (bottomHit) {
                top = bottomHit.value - heightMm; guides.h.push(bottomHit.value);
            }

            if (centreX !== null) {
                const xTargets = [PAGE_W_MM / 2, ...d.others.map(o => o.centreX)];
                const xHit = bestMatch(centreX, xTargets);
                if (xHit) { centreX = xHit.value; guides.v.push(xHit.value); }
            }
        }

        set(d.topKey, String(round2(clampF(top, 0, 205))));
        if (d.leftKey && centreX !== null) {
            set(d.leftKey, String(round2(clampF(mmToPct(centreX), 0, 100))));
        }
        setActiveGuides(guides.v.length || guides.h.length ? guides : null);
    }, [set]);

    const onUp = useCallback(() => {
        dragRef.current = null;
        setActiveGuides(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
    }, [onMove]);

    const startDrag = (e, el) => {
        e.preventDefault();
        e.stopPropagation();
        setSelectedId(el.id);
        setQuickClosed(false);
        dragRef.current = el.axes
            ? {
                axes: el.axes,
                startY: e.clientY,
                startX: e.clientX,
                startX2: readNum(data, el.axes.xKey, el.axes.xDef),
                startY2: readNum(data, el.axes.yKey, el.axes.yDef)
            }
            : {
                topKey: el.topKey,
                leftKey: el.leftKey || null,
                heightMm: el.boxHeightKey ? readNum(data, el.boxHeightKey, el.boxHeightDef) : 0,
                // Snapshot of everything else on the page to align against.
                others: elements
                    .filter(o => o.id !== el.id && !o.inactive)
                    .map(anchorOf)
                    .filter(Boolean),
                startY: e.clientY,
                startX: e.clientX,
                startTop: readNum(data, el.topKey, el.topDef),
                startLeft: el.leftKey ? readNum(data, el.leftKey, el.leftDef) : null
            };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    useEffect(() => () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
    }, [onMove, onUp]);

    // Arrow keys nudge the selected element.
    useEffect(() => {
        const onKey = (e) => {
            if (!selected) return;
            const tag = (e.target.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            const gridStep = Number(gridPrefsRef.current.gridSize) || 5;
            const step = e.shiftKey ? gridStep : 1;

            // Image elements move on their own mm axes, with the vertical value
            // measured upward, so Up must increase it.
            if (selected.axes) {
                const a = selected.axes;
                const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    const cur = readNum(data, a.yKey, a.yDef);
                    set(a.yKey, String(clamp(cur + (e.key === 'ArrowUp' ? step : -step), a.yMin, a.yMax)));
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    e.preventDefault();
                    const cur = readNum(data, a.xKey, a.xDef);
                    set(a.xKey, String(clamp(cur + (e.key === 'ArrowRight' ? step : -step), a.xMin, a.xMax)));
                }
                return;
            }

            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                const cur = readNum(data, selected.topKey, selected.topDef);
                set(selected.topKey, String(Math.min(205, Math.max(0, cur + (e.key === 'ArrowDown' ? step : -step)))));
            } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && selected.leftKey) {
                e.preventDefault();
                const cur = readNum(data, selected.leftKey, selected.leftDef);
                set(selected.leftKey, String(Math.min(100, Math.max(0, cur + (e.key === 'ArrowRight' ? step : -step)))));
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [selected, data, set]);

    // --- asset upload (signature / logo / stamp images) ---
    const triggerUpload = (key) => { setActiveUploadKey(key); fileRef.current?.click(); };
    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file || !activeUploadKey) return;
        setUploadingAsset(activeUploadKey);
        try {
            // Signature images stay inline (never uploaded to Storage); decorative
            // logos are not sensitive and keep using Storage to save document space.
            const isSignature = /Signature/i.test(activeUploadKey);
            const url = isSignature
                ? await fileToSignatureDataUrl(file)
                : await uploadFile(
                    await shrinkLogoFile(file),
                    isTemplateScope
                        ? `certificate_templates/${templateDocId}/${activeUploadKey}_${Date.now()}`
                        : `courses/${course.id}/certificate_assets/${activeUploadKey}_${Date.now()}`
                );
            set(activeUploadKey, url);
        } catch (err) {
            console.error(err);
            notify(t('certificates.designer.upload_failed_reason', 'Upload failed: {{error}}', { error: err?.message || '' }));
        } finally {
            setUploadingAsset(null);
            setActiveUploadKey(null);
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const peopleLabel = draftPeople.length === 1 && firstPerson
        ? firstPerson.name
        : t('certificates.designer.n_participants', '{{count}} participant(s)', { count: draftPeople.length });
    const hasOwnDesign = (id) => Object.keys(participantOwnConfig({ ...(course || {}), ...savedDraftsRef.current }, id)).length > 0;

    /** Stores `config` as these participants' own design (null removes it). False when it does not fit. */
    const writePeopleDesigns = async (ids, config) => {
        const base = { ...course, ...savedDraftsRef.current };
        const map = { ...(base.customCertificateByParticipant || {}) };
        ids.forEach(id => { if (config) map[id] = config; else delete map[id]; });
        if (config && approxDocBytes({ ...base, customCertificateByParticipant: map }) > COURSE_DOC_SAFE_BYTES) {
            notify(t('certificates.approvals.record_full', 'This course record has no room for another image. Remove an image you no longer need, or crop this one closer to the signature, then try again.'));
            return false;
        }
        // One field per participant, so nobody else's design is touched.
        const fields = ids.flatMap(id => [new FieldPath('customCertificateByParticipant', id), config || deleteField()]);
        await updateDoc(doc(db, 'courses', course.id), ...fields, 'lastUpdatedAt', serverTimestamp());
        savedDraftsRef.current = { ...savedDraftsRef.current, customCertificateByParticipant: map };
        return true;
    };

    const switchDraftPeople = async (ids) => {
        if (dirty && !await confirmDialog(t('certificates.designer.confirm_switch_sub', 'You have unsaved changes. Switch without saving them?'))) return;
        setPickerOpen(false);
        setDraftSub('');
        setDraftPeople(ids);
        setOwnData(startingOwn('', ids));
        setEditedTexts(new Set());
        setDirty(false);
    };

    const removePeopleDesigns = async () => {
        if (!await confirmDialog(t('certificates.designer.confirm_remove_own_design', 'Remove the special design for {{who}}? Their certificate will follow the course design again.', { who: peopleLabel }))) return;
        setIsSaving(true);
        try {
            await writePeopleDesigns(draftPeople, null);
            setOwnData({});
            setEditedTexts(new Set());
            setDirty(false);
            if (onSaveSuccess) onSaveSuccess();
        } catch (err) {
            console.error(err);
            notify(t('certificates.designer.save_failed', 'Could not save the template. Please try again.'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            let dataToSave = { ...ownData };
            if (isTemplateScope) {
                const sampleDir = (course?.approvedDirectorName || course?.director || '').trim();
                if (!dataToSave.directorTitleEn && sampleDir) {
                    dataToSave.directorTitleEn = sampleDir;
                }
            }
            const cleaned = cleanCertificateConfig(dataToSave, scopeKind);

            // Inline signatures live in this document, so guard the 1 MiB ceiling
            // with a readable message rather than letting Firestore reject it.
            const approxBytes = new Blob([JSON.stringify(cleaned)]).size;
            if (approxBytes > MAX_CUSTOM_CERT_BYTES) {
                notify(
                    t('certificates.designer.too_large', 'This template is too large to save ({{size}} KB, limit {{limit}} KB). Signature images are stored inside the course record for security. Remove or re-crop one of the signature images and try again.', { size: Math.round(approxBytes / 1024), limit: Math.round(MAX_CUSTOM_CERT_BYTES / 1024) })
                );
                setIsSaving(false);
                return;
            }

            if (isTemplateScope) {
                await setDoc(doc(db, CERT_TEMPLATES_COLLECTION, templateDocId), {
                    scope: scopeKind,
                    courseType: (scopeKind === 'courseType' || scopeKind === 'subCourse') ? scope.courseType : null,
                    subCourse: scopeKind === 'subCourse' ? scope.subCourse : null,
                    config: cleaned,
                    updatedAt: serverTimestamp()
                });
                invalidateCertificateTemplateCache();
            } else if (peopleMode) {
                if (!await writePeopleDesigns(draftPeople, Object.keys(cleaned).length ? cleaned : null)) return;
            } else if (draftSub) {
                // Only this sub-course's draft changes; the others are untouched.
                const base = { ...course, ...savedDraftsRef.current };
                const key = subCourseOwnKey(base, draftSub);
                const projected = { ...base, customCertificateBySub: { ...(base.customCertificateBySub || {}), [key]: cleaned } };
                if (approxDocBytes(projected) > COURSE_DOC_SAFE_BYTES) {
                    notify(t('certificates.approvals.record_full', 'This course record has no room for another image. Remove an image you no longer need, or crop this one closer to the signature, then try again.'));
                    setIsSaving(false);
                    return;
                }
                await updateDoc(doc(db, 'courses', course.id),
                    new FieldPath('customCertificateBySub', key), cleaned,
                    'lastUpdatedAt', serverTimestamp());
                savedDraftsRef.current = { ...savedDraftsRef.current, customCertificateBySub: projected.customCertificateBySub };
            } else {
                await updateDoc(doc(db, 'courses', course.id), {
                    customCertificate: cleaned,
                    lastUpdatedAt: serverTimestamp()
                });
                savedDraftsRef.current = { ...savedDraftsRef.current, customCertificate: cleaned };
            }
            setDirty(false);
            if (onSaveSuccess) onSaveSuccess();
            notify(isTemplateScope
                ? t('certificates.designer.template_saved', 'Template saved.')
                : peopleMode
                    ? t('certificates.designer.draft_saved_people', 'Design saved for {{who}} only.', { who: peopleLabel })
                    : draftSub
                    ? t('certificates.designer.draft_saved_sub', 'Draft saved for {{sub}} only.', { sub: draftSub })
                    : t('certificates.designer.draft_saved', 'Draft saved for this course.'));
        } catch (err) {
            console.error(err);
            notify(t('certificates.designer.save_failed', 'Could not save the template. Please try again.'));
        } finally {
            setIsSaving(false);
        }
    };

    // Course scope only: push this course's overrides into a shared template so
    // other courses pick them up. The course's own overrides can then be cleared
    // (signature images and dates stay on the course either way).
    const promoteToTemplate = async (target) => {
        if (!course?.id || isTemplateScope || peopleMode) return;
        const kind = target === 'general' ? 'general' : target === 'subCourse' ? 'subCourse' : 'courseType';
        if ((kind === 'courseType' || kind === 'subCourse') && !course.course_type) return;
        const currentSub = autoSubCourse || course.director_imci_sub_type || course.facilitatorAssignments?.find(a => a?.imci_sub_type)?.imci_sub_type;
        if (kind === 'subCourse' && !currentSub) return;

        const id = kind === 'general'
            ? GENERAL_TEMPLATE_ID
            : kind === 'subCourse'
                ? subCourseTemplateId(course.course_type, currentSub)
                : courseTypeTemplateId(course.course_type);

        const targetName = kind === 'general'
            ? t('certificates.designer.target_general', 'the GENERAL template (all courses)')
            : kind === 'subCourse'
                ? t('certificates.designer.target_sub', 'the "{{sub}}" template for {{type}}', { sub: currentSub, type: course.course_type })
                : t('certificates.designer.target_type', 'the "{{type}}" template (all {{type}} courses)', { type: course.course_type });

        if (!await confirmDialog(t('certificates.designer.confirm_promote', "Copy this course's layout into {{target}}? Settings already in that template are kept unless this course changes them.", { target: targetName }))) return;

        setIsSaving(true);
        try {
            const snap = await getDoc(doc(db, CERT_TEMPLATES_COLLECTION, id));
            const existing = snap.exists() ? (snap.data().config || {}) : {};

            // If template doesn't have a director name, save this course's director as the default
            const toMerge = { ...ownData };
            const courseDir = (course.approvedDirectorName || course.director || '').trim();
            if (courseDir && !toMerge.directorTitleEn) {
                toMerge.directorTitleEn = courseDir;
            }

            const config = cleanCertificateConfig(mergeCertificateConfigs(existing, toMerge), kind);
            await setDoc(doc(db, CERT_TEMPLATES_COLLECTION, id), {
                scope: kind,
                courseType: (kind === 'courseType' || kind === 'subCourse') ? course.course_type : null,
                subCourse: kind === 'subCourse' ? currentSub : null,
                config,
                updatedAt: serverTimestamp()
            });
            invalidateCertificateTemplateCache();

            if (await confirmDialog(t('certificates.designer.confirm_clear_own', "Saved to the template. Clear this course's own overrides so it simply follows the template now?"))) {
                // Whatever the template could not take stays on the course.
                const courseOnlyKeys = kind === 'general' ? GENERAL_TEMPLATE_EXCLUDED_KEYS : TEMPLATE_EXCLUDED_KEYS;
                const keep = cleanCertificateConfig(
                    Object.fromEntries(Object.entries(ownData).filter(([k]) => courseOnlyKeys.includes(k))),
                    'course'
                );
                if (draftSub) {
                    await updateDoc(doc(db, 'courses', course.id),
                        new FieldPath('customCertificateBySub', subCourseOwnKey(course, draftSub)), keep,
                        'lastUpdatedAt', serverTimestamp());
                } else {
                    await updateDoc(doc(db, 'courses', course.id), { customCertificate: keep, lastUpdatedAt: serverTimestamp() });
                }
                setOwnData(keep);
                setDirty(false);
            }
            const fresh = await loadInheritedCertificateConfig(course.course_type, currentSub);
            setInherited(draftSub ? mergeCertificateConfigs(fresh || {}, course.customCertificate || {}) : (fresh || {}));
            if (onSaveSuccess) onSaveSuccess();
        } catch (err) {
            console.error(err);
            notify(t('certificates.designer.save_to_template_failed', 'Could not save to the template. Please try again.'));
        } finally {
            setIsSaving(false);
        }
    };

    const switchDraftSub = async (next) => {
        if (next === draftSub) return;
        if (dirty && !await confirmDialog(t('certificates.designer.confirm_switch_sub', 'You have unsaved changes. Switch without saving them?'))) return;
        setDraftSub(next);
        setOwnData(startingOwn(next));
        setDirty(false);
    };

    const handleBack = async () => {
        if (dirty && !await confirmDialog(t('certificates.designer.confirm_leave', 'You have unsaved changes. Leave without saving?'))) return;
        onBack?.();
    };

    // Which stored fields hold each signatory's image. Manager/director/stamp are
    // course-level only; third/fourth are mirrored in customCertificate as well.
    const IMAGE_FIELDS = {
        manager: { courseKey: 'approvedByManagerSignatureUrl' },
        director: { courseKey: 'approvedDirectorSignatureUrl' },
        stamp: { courseKey: 'approvedProgramStampUrl' },
        third: { courseKey: 'approvedThirdPartySignatureUrl', customKey: 'thirdPartySignatureUrl' },
        fourth: { courseKey: 'approvedFourthPartySignatureUrl', customKey: 'fourthPartySignatureUrl' }
    };

    const [removingImage, setRemovingImage] = useState(null);

    /**
     * Deletes a signature or stamp image. This writes to Firestore straight away
     * rather than waiting for Save, because the course-level fields are not part
     * of the template `data` that Save persists — deferring would silently lose
     * the removal. The name and title are left alone; only the image goes.
     */
    const removeSignatureImage = async (block) => {
        const field = IMAGE_FIELDS[block];
        if (!field || !course?.id || isTemplateScope) return;
        if (peopleMode) {
            // The course's images belong to everybody: only drop this design's own one.
            if (field.customKey) set(field.customKey, '');
            return;
        }
        if (!await confirmDialog(t('certificates.designer.confirm_remove_sig', 'Remove this signature image? The stored image is deleted immediately and will have to be uploaded again.'))) return;

        setRemovingImage(block);
        try {
            const payload = { lastUpdatedAt: serverTimestamp(), [field.courseKey]: null };
            if (field.customKey) payload[`customCertificate.${field.customKey}`] = deleteField();
            await updateDoc(doc(db, 'courses', course.id), payload);

            setCourseOverrides(prev => ({ ...prev, [field.courseKey]: null }));
            if (field.customKey) setOwnData(prev => ({ ...prev, [field.customKey]: '' }));
            if (onSaveSuccess) onSaveSuccess();
        } catch (err) {
            console.error(err);
            notify(t('certificates.designer.remove_failed', 'Could not remove the image. Please try again.'));
        } finally {
            setRemovingImage(null);
        }
    };

    // What colour this field would actually print if left blank. Mirrors the
    // template's own fallback chain so an empty swatch shows the inherited
    // colour rather than a misleading black.
    const effectiveColor = (key) => {
        if (key === 'signatureColor') return CERT_DEFAULTS.signatureColor;
        if (key === 'signatureRoleColor') return data.signatureColor || CERT_DEFAULTS.signatureColor;
        const m = key.match(/^(manager|director|third|fourth)Signature(Role)?Color$/);
        if (m) {
            if (m[2]) {
                return data.signatureRoleColor
                    || data[`${m[1]}SignatureColor`]
                    || data.signatureColor
                    || CERT_DEFAULTS.signatureColor;
            }
            return data.signatureColor || CERT_DEFAULTS.signatureColor;
        }
        return CERT_DEFAULTS[key] || '#000000';
    };

    // What a blank box falls back to: the inherited template value, else the default.
    const inh = (key, def) => readNum(inherited, key, def);

    // Where an element's box sits on the canvas (shared by the boxes and the quick editor).
    const geomOf = (el) => {
        let topMm, leftPct, boxW, boxH;

        if (el.imageOf) {
            // Reconstruct where the <img> lands: it is anchored to the
            // BOTTOM of its block's text, which is the name line plus the
            // role line, then lifted by `...ImageBottom` millimetres.
            const b = el.imageOf;
            const px = (k, sharedK) => readNum(data, `${b}${k}`, readNum(data, sharedK, CERT_DEFAULTS[sharedK]));
            const imgW = px('SignatureImageWidth', 'signatureImageWidth');
            const imgH = px('SignatureImageHeight', 'signatureImageHeight');
            const imgBottom = px('SignatureImageBottom', 'signatureImageBottom');
            const imgOffsetX = px('SignatureImageOffsetX', 'signatureImageOffsetX');

            // Text sizes and the row height are read per block, since each
            // signature can now carry its own.
            const nameFs = readNum(data, `${b}SignatureNameFontSize`, readNum(data, 'signatureNameFontSize', CERT_DEFAULTS.signatureNameFontSize));
            const roleFs = readNum(data, `${b}SignatureRoleFontSize`, readNum(data, 'signatureRoleFontSize', CERT_DEFAULTS.signatureRoleFontSize));
            const textMm = ((nameFs + roleFs) * 1.25) / MM_TO_PX + 1;

            const blockTop = readNum(data, `${b}SignatureTop`, readNum(data, 'signatureTop', CERT_DEFAULTS.signatureTop));
            const blockLeft = readNum(data, el.blockLeftKey, el.blockLeftDef);

            topMm = blockTop + textMm - imgBottom - imgH;
            leftPct = blockLeft + (imgOffsetX / 297) * 100;
            boxW = imgW * MM_TO_PX * scale;
            boxH = imgH * MM_TO_PX * scale;
        } else {
            topMm = readNum(data, el.topKey, el.topDef);
            leftPct = el.leftKey ? readNum(data, el.leftKey, el.leftDef) : 50;
            boxW = el.box.widthMm
                ? el.box.widthMm * MM_TO_PX * scale
                : (el.box.widthPct / 100) * PAGE_W_PX * scale;
            const hMm = el.boxHeightKey ? readNum(data, el.boxHeightKey, el.boxHeightDef) : el.box.heightMm;
            if (el.boxHeightKey) boxW = Math.max(hMm * 1.2, 12) * MM_TO_PX * scale;
            boxH = Math.max(16, hMm * MM_TO_PX * scale);
        }
        return { topMm, leftPct, boxW, boxH };
    };
    const resetSelected = () => {
        if (!selected) return;
        const keys = [
            selected.topKey, selected.leftKey, selected.widthKey, selected.fontKey,
            ...(selected.colors || []).map(c => c.key),
            ...(selected.numbers || []).map(n => n.key),
            ...(selected.texts || []).map(t => t.key),
            ...(selected.checks || []).map(c => c.key),
            ...(selected.selects || []).map(c => c.key)
        ].filter(Boolean);
        setOwnData(prev => {
            const next = { ...prev };
            keys.forEach(k => { next[k] = ''; });
            return next;
        });
        setEditedTexts(prev => {
            const next = new Set(prev);
            (selected.texts || []).forEach(x => next.delete(x.key));
            return next;
        });
        setDirty(true);
    };

    return (
        <div className="fixed inset-0 z-[65] bg-gray-100 flex flex-col">
            <input type="file" ref={fileRef} onChange={handleFileChange} accept="image/png, image/jpeg, image/webp" className="hidden" />

            {/* ---- Site brand bar ---- */}
            <div className="bg-sky-800 text-white shrink-0 max-lg:landscape:hidden">
                <div className="flex items-center gap-3 px-4 py-2">
                    {branding?.logoSrc && (
                        <img
                            src={branding.logoSrc}
                            alt=""
                            className="h-8 w-auto bg-white/95 rounded p-0.5 shrink-0"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                    )}
                    <div className="min-w-0 leading-tight">
                        <div className="text-sm font-bold truncate">{branding?.name}</div>
                        {branding?.subtitle && <div className="text-[11px] text-sky-200 truncate">{branding.subtitle}</div>}
                    </div>
                    <div className="ml-auto flex items-center gap-2 text-[11px] text-sky-100">
                        <Award className="h-4 w-4" />
                        <span className="hidden sm:inline">{t('certificates.designer.certificate_designer', 'Certificate Designer')}</span>
                    </div>
                </div>
            </div>

            {/* ---- Page toolbar ---- */}
            {/* Phones: row 1 = Back, title, Save (always visible); row 2 = the tools, wrapping.
                Large screens: everything on one row, as before. */}
            <header className="flex flex-wrap lg:flex-nowrap items-center gap-2 lg:gap-3 px-3 lg:px-4 py-2 lg:py-2.5 bg-white border-b border-gray-200 shadow-sm shrink-0">
                <button
                    type="button"
                    onClick={handleBack}
                    className="order-1 shrink-0 flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded text-sm font-semibold text-gray-700 hover:bg-gray-100 border border-gray-300"
                >
                    <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">{t('certificates.designer.back', 'Back')}</span>
                </button>

                <div className="hidden lg:block order-1 h-6 w-px bg-gray-200" />

                <nav className="order-1 hidden sm:flex flex-1 lg:flex-initial min-w-0 text-xs text-gray-500 items-center gap-1.5 truncate">
                    <span className="hidden sm:inline hover:text-gray-700 cursor-pointer" onClick={handleBack}>{t('certificates.approvals.title', 'Certificate Approvals')}</span>
                    <span className="hidden sm:inline text-gray-300">/</span>
                    <span className="font-semibold text-gray-800 truncate">
                        {scopeKind === 'general' ? t('certificates.templates.general_template', 'General template') : scopeKind === 'courseType' ? t('certificates.designer.type_template', '{{type}} template', { type: scope.courseType }) : (course?.course_type || t('certificates.designer.course', 'Course'))}
                    </span>
                    <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${isTemplateScope ? 'bg-violet-100 text-violet-700' : 'bg-sky-100 text-sky-700'}`}>
                        <Layers className="inline h-3 w-3 mr-0.5 -mt-0.5" />{peopleMode ? t('certificates.designer.scope_people', 'Specific participants') : scopeLabel}
                    </span>
                    {!isTemplateScope && (course?.state || course?.locality) && (
                        <span className="text-gray-400 truncate hidden md:inline">— {courseLocationText(course, ' ')}</span>
                    )}
                </nav>

                <div className="order-2 lg:order-3 shrink-0 ms-auto sm:ms-0 flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setShowTools(v => !v)}
                        aria-expanded={showTools}
                        className={`lg:hidden h-9 px-2.5 rounded border text-sm font-semibold flex items-center gap-1 ${showTools ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-gray-300 text-gray-700'}`}
                        title={t('certificates.designer.tools', 'Tools')}
                    >
                        <Settings className="h-4 w-4" /><span className="hidden sm:inline">{t('certificates.designer.tools', 'Tools')}</span>
                    </button>
                    {dirty && <span className="text-[11px] leading-tight font-semibold text-amber-600 max-w-[5.5rem] lg:max-w-none">{t('certificates.designer.unsaved', 'Unsaved changes')}</span>}
                    {!isTemplateScope && people.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setPickerOpen(true)}
                            disabled={isSaving}
                            className={`h-9 max-w-[11rem] flex items-center gap-1 rounded border px-2 text-xs font-semibold ${peopleMode ? 'border-violet-500 bg-violet-50 text-violet-800' : 'border-gray-300 bg-white text-gray-700'}`}
                            title={t('certificates.designer.people_title', 'Give chosen participants their own certificate design')}
                        >
                            <Users className="h-4 w-4 shrink-0" />
                            <span className={peopleMode ? 'truncate' : 'hidden sm:inline truncate'}>{peopleMode ? peopleLabel : t('certificates.designer.people_button', 'Specific participants')}</span>
                        </button>
                    )}
                    {!isTemplateScope && !peopleMode && courseSubCourses.length > 1 && (
                        <select
                            value={draftSub}
                            onChange={e => switchDraftSub(e.target.value)}
                            disabled={isSaving}
                            className="h-9 max-w-[11rem] border border-gray-300 rounded px-2 text-xs bg-white"
                            title={t('certificates.designer.draft_for_title', 'Which sub-course this draft is for')}
                        >
                            <option value="">{t('certificates.designer.draft_for_all', 'All sub-courses')}</option>
                            {courseSubCourses.map(sub => <option key={sub} value={sub}>{subCourseLabel(sub, course?.course_type)}</option>)}
                        </select>
                    )}
                    <Button variant="primary" onClick={handleSave} disabled={isSaving || !!uploadingAsset} className="px-3 lg:px-4 whitespace-nowrap">
                        {isSaving ? <Spinner size="sm" /> : isTemplateScope
                            ? t('certificates.common.save_template', 'Save Template')
                            : t('certificates.designer.save_draft', 'Save draft')}
                    </Button>
                </div>

                <div className={`${showTools ? 'flex' : 'hidden'} lg:flex order-3 lg:order-2 w-full lg:w-auto lg:min-w-0 lg:ms-auto flex-wrap lg:justify-end items-center gap-2`}>
                    <div className="flex rounded overflow-hidden border border-gray-300">
                        <button type="button" onClick={() => setLanguage('en')} className={`px-2.5 py-1 text-xs font-semibold ${!isArabic ? 'bg-sky-600 text-white' : 'bg-white text-gray-700'}`}>EN</button>
                        <button type="button" onClick={() => setLanguage('ar')} className={`px-2.5 py-1 text-xs font-semibold ${isArabic ? 'bg-sky-600 text-white' : 'bg-white text-gray-700'}`}>عربي</button>
                    </div>

                    <select
                        value={zoom}
                        onChange={e => setZoom(e.target.value)}
                        className="border border-gray-300 rounded px-2 py-1 text-xs bg-white"
                    >
                        <option value="fit">{t('certificates.designer.fit', 'Fit')}</option>
                        <option value="0.5">50%</option>
                        <option value="0.75">75%</option>
                        <option value="1">100%</option>
                    </select>

                    <div className="flex flex-wrap lg:flex-nowrap items-center gap-x-1.5 gap-y-1 border border-gray-300 rounded px-2 py-0.5 bg-white whitespace-nowrap">
                        <label className="flex items-center gap-1 text-xs text-gray-600 cursor-pointer select-none" title={t('certificates.designer.grid_title', 'Show the grid, rulers and centre lines')}>
                            <input type="checkbox" checked={showGuides} onChange={e => setShowGuides(e.target.checked)} />
                            {t('certificates.designer.grid', 'Grid')}
                        </label>
                        <select
                            value={String(gridPrefs.gridSize)}
                            onChange={e => updateGridPrefs({ gridSize: Number(e.target.value) })}
                            className="text-xs bg-transparent outline-none"
                            title={t('certificates.designer.grid_spacing', 'Grid spacing')}
                        >
                            <option value="0">{t('certificates.designer.centre_lines_only', 'Centre lines only')}</option>
                            <option value="2">2 mm</option>
                            <option value="5">5 mm</option>
                            <option value="10">10 mm</option>
                            <option value="20">20 mm</option>
                        </select>
                        <span className="h-4 w-px bg-gray-200" />
                        <label className="flex items-center gap-1 text-xs text-gray-600 cursor-pointer select-none" title={t('certificates.designer.snap_title', 'Moved elements jump to the nearest grid line')}>
                            <input type="checkbox" checked={!!gridPrefs.snapToGrid} disabled={!gridPrefs.gridSize} onChange={e => updateGridPrefs({ snapToGrid: e.target.checked })} />
                            {t('certificates.designer.snap', 'Snap')}
                        </label>
                        <label className="flex items-center gap-1 text-xs text-gray-600 cursor-pointer select-none" title={t('certificates.designer.smart_guides_title', 'Pink lines appear and the element locks on when it lines up with another element or the page centre')}>
                            <input type="checkbox" checked={!!gridPrefs.smartGuides} onChange={e => updateGridPrefs({ smartGuides: e.target.checked })} />
                            {t('certificates.designer.smart_guides', 'Smart guides')}
                        </label>
                        <label className="flex items-center gap-1 text-xs text-gray-600 cursor-pointer select-none" title={t('certificates.designer.rulers_title', 'Millimetre labels along the edges')}>
                            <input type="checkbox" checked={!!gridPrefs.showRulers} onChange={e => updateGridPrefs({ showRulers: e.target.checked })} />
                            {t('certificates.designer.mm', 'mm')}
                        </label>
                    </div>

                    {!isTemplateScope && !peopleMode && (
                        <select
                            value=""
                            disabled={isSaving}
                            onChange={e => { const v = e.target.value; e.target.value = ''; if (v) promoteToTemplate(v); }}
                            className="border border-gray-300 rounded px-2 py-1 text-xs bg-white"
                            title={t('certificates.designer.promote_title', 'Copy this layout into a shared template')}
                        >
                            <option value="">{t('certificates.designer.save_as_template', 'Save as template…')}</option>
                            {course?.course_type && (
                                <option value="courseType">
                                    {t('certificates.designer.for_all_type', 'For all {{type}} courses', { type: course.course_type })}
                                </option>
                            )}
                            {course?.course_type && (autoSubCourse || course?.director_imci_sub_type) && (
                                <option value="subCourse">
                                    {t('certificates.designer.for_sub_only', 'For specific sub-course: {{sub}}', { sub: subCourseLabel(autoSubCourse || course?.director_imci_sub_type, course?.course_type) })}
                                </option>
                            )}
                            <option value="general">{t('certificates.designer.as_general', 'As the general template')}</option>
                        </select>
                    )}

                    <button
                        type="button"
                        onClick={() => setShowRealPreview(true)}
                        disabled={!!uploadingAsset}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-semibold border border-sky-600 text-sky-700 bg-white hover:bg-sky-50 disabled:opacity-50 whitespace-nowrap"
                        title={t('certificates.designer.preview_title', 'Render the actual certificate, exactly as the PDF will be')}
                    >
                        <Eye className="h-4 w-4" /> {t('certificates.designer.preview_certificate', 'Preview certificate')}
                    </button>

                    <Button variant="secondary" onClick={handleBack} disabled={isSaving} className="hidden lg:flex">{t('certificates.common.cancel', 'Cancel')}</Button>
                </div>
            </header>

            {pickerOpen && (
                <DesignParticipantsModal
                    people={people}
                    selected={draftPeople}
                    hasOwnDesign={hasOwnDesign}
                    onClose={() => setPickerOpen(false)}
                    onConfirm={switchDraftPeople}
                />
            )}

            {peopleMode && (
                <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 lg:px-4 py-1.5 text-xs bg-violet-50 text-violet-900 border-b border-violet-200">
                    <span className="font-semibold">{t('certificates.designer.people_banner', 'Designing for {{who}} only. All other certificates stay as they are.', { who: peopleLabel })}</span>
                    <button type="button" onClick={() => switchDraftPeople([])} disabled={isSaving} className="underline font-semibold">{t('certificates.designer.back_to_course', 'Back to the course design')}</button>
                    {draftPeople.some(hasOwnDesign) && (
                        <button type="button" onClick={removePeopleDesigns} disabled={isSaving} className="underline font-semibold text-red-700">{t('certificates.designer.remove_own_design', 'Remove this special design')}</button>
                    )}
                </div>
            )}

            {showRealPreview && (
                <CertificatePreviewModal
                    defaultParticipantId={draftPeople[0] || ''}
                    course={realPreviewCourse}
                    federalProgramManagerName={federalProgramManagerName || liveCourse.approvedByManagerName || ''}
                    defaultLanguage={language}
                    onClose={() => setShowRealPreview(false)}
                    note={[
                        dirty ? t('certificates.designer.note_unsaved', 'Includes your unsaved changes.') : '',
                        isTemplateScope ? t('certificates.designer.note_template', 'Template preview: uses a sample course, so no signatures or stamp are shown.') : ''
                    ].filter(Boolean).join(' ')}
                />
            )}

            {/* Phones: certificate on top, then Elements / Settings tabs below it.
                Large screens: three columns. */}
            <div className="flex-1 flex flex-col max-lg:landscape:flex-row lg:flex-row min-h-0">
                {/* Phones: tabs + the two panels share this column. Large screens: lg:contents lets
                    the two panels sit either side of the canvas again. */}
                <div className="order-2 flex-1 min-h-0 min-w-0 flex flex-col max-lg:landscape:flex-none max-lg:landscape:w-[44%] max-lg:landscape:border-s max-lg:landscape:border-gray-200 lg:contents">
                <div className="lg:hidden shrink-0 flex bg-white border-y border-gray-200">
                    {[['elements', t('certificates.designer.elements', 'Elements')], ['props', selected?.label || t('certificates.designer.settings', 'Settings')]].map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setMobilePane(key)}
                            className={`flex-1 min-w-0 truncate px-3 py-2.5 text-sm font-semibold border-b-2 ${mobilePane === key ? 'border-sky-600 text-sky-800 bg-sky-50' : 'border-transparent text-gray-600'}`}
                        >
                            {key === 'props' && <Settings className="inline h-4 w-4 me-1 -mt-0.5" />}{label}
                        </button>
                    ))}
                </div>

                {/* ---- Element list ---- */}
                <aside className={`${mobilePane === 'elements' ? 'flex-1' : 'hidden'} lg:order-1 lg:block lg:flex-none min-h-0 lg:w-52 shrink-0 bg-white lg:border-r border-gray-200 overflow-y-auto`}>
                    <div className="px-3 py-2 border-b flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">{t('certificates.designer.elements', 'Elements')}</span>
                        <button
                            type="button"
                            onClick={addExtraLogo}
                            className="flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-900 border border-sky-200 rounded px-1.5 py-0.5 hover:bg-sky-50"
                            title={t('certificates.designer.add_logo_title', 'Add a logo placeholder')}
                        >
                            <Plus className="h-3 w-3" /> {t('certificates.designer.add_logo', 'Add logo')}
                        </button>
                    </div>
                    <p className="px-3 py-2 text-[10px] leading-snug text-gray-500 bg-gray-50 border-b">
                        {scopeKind === 'general' && t('certificates.designer.scope_general_help', 'Applies to every course unless a course-type template or the course itself changes it.')}
                        {scopeKind === 'courseType' && t('certificates.designer.scope_type_help', 'Applies to every {{type}} course. Blank boxes follow the general template.', { type: scope.courseType })}
                        {peopleMode && t('certificates.designer.scope_people_help', 'Changes here apply to the chosen participants only. Blank boxes follow the course design.')}
                        {scopeKind === 'course' && !peopleMode && t('certificates.designer.scope_course_help', 'Changes here apply to this course only. Blank boxes follow the course-type and general templates.')}
                    </p>
                    {elements.map(el => (
                        <button
                            key={el.id}
                            type="button"
                            onClick={() => { setSelectedId(el.id); setQuickClosed(false); setMobilePane('props'); }}
                            className={`w-full text-left px-3 py-2.5 lg:py-2 text-sm border-b border-gray-100 flex items-center gap-2 ${selectedId === el.id ? 'bg-sky-50 text-sky-800 font-semibold border-l-4 border-l-sky-600' : el.inactive ? 'text-gray-400 hover:bg-gray-50' : 'text-gray-700 hover:bg-gray-50'}`}
                        >
                            <span className="truncate">{el.label}</span>
                            {el.inactive && <span className="ml-auto text-[10px] border border-gray-300 rounded px-1 text-gray-500">{t('certificates.designer.add_badge', 'add')}</span>}
                            {!el.inactive && overlappingIds.has(el.id) && <span className="ml-auto text-[10px] font-bold text-red-600" title={t('certificates.designer.overlaps_title', 'Overlaps another element')}>{t('certificates.designer.overlap', 'overlap')}</span>}
                        </button>
                    ))}
                </aside>


                {/* ---- Properties panel ---- */}
                <aside className={`${mobilePane === 'props' ? 'flex-1' : 'hidden'} lg:order-3 lg:block lg:flex-none min-h-0 lg:w-80 shrink-0 bg-white lg:border-l border-gray-200 overflow-y-auto p-4 pb-8`}>
                    {selected && (
                        <>
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="font-bold text-gray-900">{selected.label}</h3>
                                <button type="button" onClick={resetSelected} className="text-[11px] text-gray-500 hover:text-red-600 underline">{t('certificates.designer.reset', 'Reset')}</button>
                            </div>

                            {selected.inactive && (
                                <p className="text-[11px] font-semibold text-amber-700 mb-3 bg-amber-50 border border-amber-200 rounded p-2">
                                    {selected.inactiveNote || t('certificates.designer.not_on_cert', 'Not on the certificate yet. Enter a name below (or upload a signature image) and it will appear.')}
                                </p>
                            )}

                            {selected.note && <p className="text-[11px] text-gray-500 mb-3 bg-gray-50 border border-gray-200 rounded p-2">{selected.note}</p>}

                            <PropRow label={t('certificates.designer.vertical_position', 'Vertical position')} hint={t('certificates.designer.vertical_hint', 'Millimetres from the top of the page (0–210)')}>
                                <StepField
                                    value={ownData[selected.topKey]}
                                    defaultValue={inh(selected.topKey, selected.topDef)}
                                    min={0} max={205} unit="mm"
                                    onChange={v => set(selected.topKey, v)}
                                />
                            </PropRow>

                            {selected.leftKey && (
                                <PropRow label={t('certificates.designer.horizontal_position', 'Horizontal position')} hint={t('certificates.designer.horizontal_hint', 'Centre of the element, as % of page width')}>
                                    <StepField
                                        value={ownData[selected.leftKey]}
                                        defaultValue={inh(selected.leftKey, selected.leftDef)}
                                        min={0} max={100} unit="%"
                                        onChange={v => set(selected.leftKey, v)}
                                    />
                                </PropRow>
                            )}

                            {!selected.axes && selected.topKey && (() => {
                                const targets = elements.filter(o => o.id !== selected.id && !o.inactive && !o.axes && o.topKey);
                                const withHeight = targets.filter(o => o.boxHeightKey);
                                const alignTo = (mode, targetId) => {
                                    const t = anchorOf(elements.find(o => o.id === targetId));
                                    if (!t) return;
                                    if (mode === 'top') set(selected.topKey, String(round2(t.top)));
                                    if (mode === 'bottom' && t.bottom !== null) {
                                        const h = readNum(data, selected.boxHeightKey, selected.boxHeightDef);
                                        set(selected.topKey, String(round2(t.bottom - h)));
                                    }
                                    if (mode === 'centre' && t.centreX !== null && selected.leftKey) {
                                        set(selected.leftKey, String(round2(mmToPct(t.centreX))));
                                    }
                                };
                                const AlignSelect = ({ mode, label, options }) => (
                                    <select
                                        value=""
                                        onChange={e => { const v = e.target.value; if (v) alignTo(mode, v); }}
                                        className="w-full border rounded px-1.5 py-1 text-xs bg-white"
                                    >
                                        <option value="">{label}</option>
                                        {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                                    </select>
                                );
                                return (
                                    <PropRow label={t('certificates.designer.align', 'Align')} hint={t('certificates.designer.align_hint', 'Lines this element up with another one. Logos align best by top or bottom edge.')}>
                                        <div className="grid grid-cols-2 gap-1.5">
                                            {selected.leftKey && (
                                                <button type="button" onClick={() => set(selected.leftKey, '50')} className="border rounded px-1.5 py-1 text-xs hover:bg-gray-100">
                                                    ⇔ {t('certificates.designer.centre_on_page', 'Centre on page')}
                                                </button>
                                            )}
                                            {gridPrefs.gridSize > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const g = Number(gridPrefs.gridSize);
                                                        const a = anchorOf(selected);
                                                        set(selected.topKey, String(Math.round(a.top / g) * g));
                                                        if (selected.leftKey && a.centreX !== null) set(selected.leftKey, String(round2(mmToPct(Math.round(a.centreX / g) * g))));
                                                    }}
                                                    className="border rounded px-1.5 py-1 text-xs hover:bg-gray-100"
                                                >
                                                    ⌗ {t('certificates.designer.snap_to_grid', 'Snap to grid')}
                                                </button>
                                            )}
                                            <AlignSelect mode="top" label={t('certificates.designer.top_with', 'Top with…')} options={targets} />
                                            {selected.leftKey && (
                                                <AlignSelect mode="centre" label={t('certificates.designer.centre_with', 'Centre with…')} options={targets.filter(o => o.leftKey)} />
                                            )}
                                            {selected.boxHeightKey && withHeight.length > 0 && (
                                                <AlignSelect mode="bottom" label={t('certificates.designer.bottom_with', 'Bottom with…')} options={withHeight} />
                                            )}
                                        </div>
                                    </PropRow>
                                );
                            })()}

                            {selected.widthKey && (
                                <PropRow label={t('certificates.designer.block_width', 'Block width')} hint={t('certificates.designer.block_width_hint', 'Wider blocks wrap less; narrower blocks wrap sooner')}>
                                    <StepField
                                        value={ownData[selected.widthKey]}
                                        defaultValue={inh(selected.widthKey, selected.widthDef)}
                                        min={10} max={100} unit="%"
                                        onChange={v => set(selected.widthKey, v)}
                                    />
                                </PropRow>
                            )}

                            {selected.fontKey && (
                                <PropRow label={t('certificates.designer.font_size', 'Font size')}>
                                    <StepField
                                        value={ownData[selected.fontKey]}
                                        defaultValue={inh(selected.fontKey, selected.fontDef)}
                                        min={6} max={140} unit="px"
                                        onChange={v => set(selected.fontKey, v)}
                                    />
                                </PropRow>
                            )}

                            {(selected.numbers || []).map(n => (
                                <PropRow key={n.key} label={n.label}>
                                    <StepField
                                        value={ownData[n.key]}
                                        defaultValue={inh(n.key, n.def)}
                                        min={n.min} max={n.max} step={n.step || 1}
                                        onChange={v => set(n.key, v)}
                                    />
                                </PropRow>
                            ))}

                            {(selected.selects || []).map(sel => {
                                const inheritedValue = inherited[sel.key] || sel.def;
                                const inheritedLabel = sel.options.find(o => o.value === inheritedValue)?.label || inheritedValue;
                                return (
                                    <PropRow key={sel.key} label={sel.label}>
                                        <select
                                            value={ownData[sel.key] || ''}
                                            onChange={e => set(sel.key, e.target.value)}
                                            className="w-full border rounded px-2 py-1 text-sm bg-white"
                                        >
                                            <option value="">{isTemplateScope && scopeKind === 'general' ? t('certificates.designer.default', 'Default') : t('certificates.designer.inherit', 'Inherit')}: {inheritedLabel}</option>
                                            {sel.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                        </select>
                                    </PropRow>
                                );
                            })}

                            {(selected.checks || []).map(c => (
                                <label key={c.key} className="flex items-center gap-2 mb-2 text-sm text-gray-700 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={!!data[c.key]}
                                        onChange={e => set(c.key, e.target.checked)}
                                    />
                                    {c.label}
                                </label>
                            ))}

                            {(selected.colors || []).map(c => (
                                <PropRow key={c.key} label={c.label}>
                                    <ColorField
                                        value={ownData[c.key]}
                                        defaultValue={inherited[c.key] || effectiveColor(c.key)}
                                        onChange={v => set(c.key, v)}
                                    />
                                </PropRow>
                            ))}

                            {(selected.texts || []).filter(t => !excludedKeys.includes(t.key)).map(t => (
                                <PropRow key={t.key} label={t.label}>
                                    {t.multiline ? (
                                        <textarea
                                            dir={t.rtl ? 'rtl' : 'ltr'}
                                            value={textValue(t.key)}
                                            placeholder={inherited[t.key] || t.placeholder}
                                            onChange={e => setText(t.key, e.target.value)}
                                            className="w-full border rounded p-2 text-sm h-24"
                                        />
                                    ) : (
                                        <input
                                            dir={t.rtl ? 'rtl' : 'ltr'}
                                            value={textValue(t.key)}
                                            placeholder={inherited[t.key] || t.placeholder}
                                            onChange={e => setText(t.key, e.target.value)}
                                            className="w-full border rounded px-2 py-1 text-sm"
                                        />
                                    )}
                                </PropRow>
                            ))}

                            {selected.dates && !isTemplateScope && (
                                <div className="border-t pt-3 mt-3">
                                    <PropRow label={t('certificates.common.start_date', 'Start date')}>
                                        <input type="date" value={data.dateStart || ''} onChange={e => set('dateStart', e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
                                    </PropRow>
                                    <PropRow label={t('certificates.common.end_date', 'End date')}>
                                        <input type="date" value={data.dateEnd || ''} min={data.dateStart || undefined} onChange={e => set('dateEnd', e.target.value)} className="w-full border rounded px-2 py-1 text-sm" />
                                    </PropRow>
                                    {data.dateStart && (
                                        <p className="text-xs bg-gray-50 border rounded p-2">
                                            <span className="text-gray-500 mr-1">{t('certificates.common.prints_as', 'Prints as')}</span>
                                            <span dangerouslySetInnerHTML={{ __html: formatCertificateDateRange(data.dateStart, data.dateEnd, isArabic) }} />
                                        </p>
                                    )}
                                    <div className="flex gap-2 mt-2">
                                        <button
                                            type="button"
                                            className="text-[11px] underline text-sky-700"
                                            onClick={() => {
                                                const start = course?.start_date || '';
                                                const dur = Number(course?.course_duration) || 1;
                                                setOwnData(prev => ({ ...prev, dateStart: start, dateEnd: addDaysISO(start, dur - 1) }));
                                                setDirty(true);
                                            }}
                                        >{t('certificates.designer.fill_from_course', 'Fill from course')}</button>
                                        <button
                                            type="button"
                                            className="text-[11px] underline text-gray-500"
                                            onClick={() => { setOwnData(prev => ({ ...prev, dateStart: '', dateEnd: '' })); setDirty(true); }}
                                        >{t('certificates.common.clear', 'Clear')}</button>
                                    </div>
                                </div>
                            )}

                            {!isTemplateScope && !peopleMode && (selected.imageOf || selected.id === 'stamp') && (
                                <PropRow label={t('certificates.designer.stored_image', 'Stored image')}>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        {(() => {
                                            const blk = selected.imageOf || 'stamp';
                                            const f = IMAGE_FIELDS[blk];
                                            const src = (f.customKey && data[f.customKey]) || liveCourse[f.courseKey] || null;
                                            return src
                                                ? <img src={src} alt="" className="h-10 border rounded bg-white px-1" />
                                                : <span className="text-xs text-gray-400">{t('certificates.designer.none', 'None')}</span>;
                                        })()}
                                        <Button
                                            size="sm"
                                            variant="danger"
                                            className="text-xs"
                                            disabled={!!removingImage}
                                            onClick={() => removeSignatureImage(selected.imageOf || 'stamp')}
                                        >
                                            {removingImage === (selected.imageOf || 'stamp') ? <Spinner size="sm" /> : t('certificates.designer.remove_image', 'Remove image')}
                                        </Button>
                                    </div>
                                    <p className="text-[11px] text-gray-500 mt-1">
                                        {t('certificates.designer.remove_image_help', 'Deletes the stored image straight away — it is not part of Save. The name and title stay.')}
                                    </p>
                                </PropRow>
                            )}

                            {isTemplateScope && selected.signatureKey && (
                                <p className="text-[11px] text-gray-500 bg-gray-50 border border-gray-200 rounded p-2 mb-3">
                                    {t('certificates.designer.no_sig_in_template', 'Signature images are never stored in a shared template. Upload them on each course.')}
                                </p>
                            )}

                            {!isTemplateScope && selected.signatureKey && (() => {
                                const blk = selected.signatureKey === 'fourthPartySignatureUrl' ? 'fourth' : 'third';
                                const courseKey = IMAGE_FIELDS[blk].courseKey;
                                const src = data[selected.signatureKey] || liveCourse[courseKey] || null;
                                return (
                                    <PropRow label={t('certificates.designer.signature_image', 'Signature image')}>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            {src
                                                ? <img src={src} alt="" className="h-8 border rounded bg-white px-1" />
                                                : <span className="text-xs text-gray-400">{t('certificates.designer.none', 'None')}</span>}
                                            <Button size="sm" variant="secondary" className="text-xs" onClick={() => triggerUpload(selected.signatureKey)} disabled={!!uploadingAsset || !!removingImage}>
                                                {uploadingAsset === selected.signatureKey ? <Spinner size="sm" /> : (src ? t('certificates.designer.replace', 'Replace') : t('certificates.designer.upload', 'Upload'))}
                                            </Button>
                                            {src && (!peopleMode || ownData[selected.signatureKey]) && (
                                                // Clears BOTH copies. Clearing only the customCertificate
                                                // key would leave the approved* fallback in place and the
                                                // signature would keep printing.
                                                <Button size="sm" variant="danger" className="text-xs" disabled={!!removingImage} onClick={() => removeSignatureImage(blk)}>
                                                    {removingImage === blk ? <Spinner size="sm" /> : t('certificates.designer.remove', 'Remove')}
                                                </Button>
                                            )}
                                        </div>
                                    </PropRow>
                                );
                            })()}

                            {selected.logoKey && (
                                <div className="border-t pt-3 mt-3">
                                    <PropRow label={t('certificates.designer.image', 'Image')} hint={t('certificates.designer.image_hint', 'Blank uses the built-in default logo.')}>
                                        <div className="flex items-center gap-2">
                                            {data[selected.logoKey] && <img src={data[selected.logoKey]} alt="" className="h-8 border rounded bg-white" />}
                                            <Button size="sm" variant="secondary" className="text-xs" onClick={() => triggerUpload(selected.logoKey)} disabled={!!uploadingAsset}>
                                                {uploadingAsset === selected.logoKey ? <Spinner size="sm" /> : (data[selected.logoKey] ? t('certificates.designer.replace', 'Replace') : t('certificates.designer.upload', 'Upload'))}
                                            </Button>
                                            {ownData[selected.logoKey] && (
                                                <button type="button" onClick={() => set(selected.logoKey, '')} className="text-[11px] text-red-600 underline">{t('certificates.designer.remove', 'Remove')}</button>
                                            )}
                                        </div>
                                        {!ownData[selected.logoKey] && inherited[selected.logoKey] && (
                                            <p className="text-[11px] text-gray-400 mt-1">{t('certificates.designer.image_from_template', 'Image comes from a template. Upload to replace it here, or tick “Hide this logo”.')}</p>
                                        )}
                                    </PropRow>
                                    {selected.extraLogoId && (
                                        selected.extraInherited ? (
                                            <p className="text-[11px] text-gray-500 bg-gray-50 border border-gray-200 rounded p-2">
                                                {t('certificates.designer.added_by_template', 'Added by a template. Edit that template to delete it, or hide it here.')}
                                            </p>
                                        ) : (
                                            <Button size="sm" variant="danger" className="text-xs flex items-center gap-1" onClick={() => deleteExtraLogo(selected.extraLogoId)}>
                                                <Trash2 className="h-3 w-3" /> {t('certificates.designer.delete_logo', 'Delete this logo')}
                                            </Button>
                                        )
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </aside>
                </div>

                {/* ---- Canvas ---- */}
                <main className="order-1 lg:order-2 shrink-0 lg:shrink lg:flex-1 min-w-0 max-h-[46vh] max-lg:landscape:max-h-none max-lg:landscape:flex-1 max-lg:landscape:shrink lg:max-h-none overflow-auto p-3 lg:p-6 bg-gray-200">
                    <div
                        ref={canvasRef}
                        className="mx-auto bg-white shadow-lg"
                        style={{ width: zoom === 'fit' ? '100%' : PAGE_W_PX * scale, maxWidth: '100%', position: 'relative', height: PAGE_H_PX * scale, touchAction: 'none' }}
                    >
                        <div
                            style={{
                                width: PAGE_W_PX, height: PAGE_H_PX,
                                transform: `scale(${scale})`, transformOrigin: 'top left',
                                position: 'absolute', top: 0, left: 0, pointerEvents: 'none'
                            }}
                        >
                            <CertificateTemplate
                                course={previewCourse}
                                participant={{ name: isArabic ? 'اسم المشارك' : 'Participant Name', id: 'preview' }}
                                federalProgramManagerName={liveCourse.approvedByManagerName || ''}
                                participantSubCourse={autoSubCourse || null}
                                language={language}
                                programManagerSignatureUrl={liveCourse.approvedByManagerSignatureUrl || null}
                                directorName={certificateDirectorName(liveCourse)}
                                directorSignatureUrl={certificateDirectorSignature(liveCourse)}
                                programStampUrl={liveCourse.approvedProgramStampUrl || null}
                                thirdPartySignatureUrl={liveCourse.approvedThirdPartySignatureUrl || null}
                                fourthPartySignatureUrl={liveCourse.approvedFourthPartySignatureUrl || null}
                                showPlaceholders
                            />
                        </div>

                        {(showGuides || activeGuides) && (
                            <GridOverlay
                                gridSize={showGuides ? Number(gridPrefs.gridSize) || 0 : 0}
                                showRulers={showGuides && gridPrefs.showRulers}
                                guides={activeGuides}
                            />
                        )}

                        {elements.filter(el => !el.inactive).map(el => {
                            const isSel = selectedId === el.id;

                            const { topMm, leftPct, boxW, boxH } = geomOf(el);

                            return (
                                <div
                                    key={el.id}
                                    onPointerDown={(e) => startDrag(e, el)}
                                    onDoubleClick={() => quickInputRef.current?.focus()}
                                    title={t('certificates.designer.drag_to_move', '{{label}} — drag to move', { label: el.label })}
                                    style={{
                                        position: 'absolute',
                                        top: topMm * MM_TO_PX * scale,
                                        left: `calc(${leftPct}% - ${boxW / 2}px)`,
                                        width: boxW,
                                        height: Math.max(12, boxH),
                                        cursor: 'move',
                                        zIndex: isSel ? 45 : (el.imageOf ? 35 : 30),
                                        border: `1px ${isSel ? 'solid' : 'dashed'} ${isSel ? '#0284c7' : overlappingIds.has(el.id) ? '#dc2626' : el.imageOf ? 'rgba(217,119,6,0.65)' : 'rgba(2,132,199,0.4)'}`,
                                        background: isSel ? 'rgba(2,132,199,0.16)' : overlappingIds.has(el.id) ? 'rgba(220,38,38,0.12)' : (el.imageOf ? 'rgba(217,119,6,0.10)' : 'rgba(2,132,199,0.04)'),
                                        borderRadius: 3
                                    }}
                                >
                                    {isSel && (
                                        <span style={{
                                            position: 'absolute', top: -16, left: -1,
                                            fontSize: 9, lineHeight: '15px', padding: '0 5px',
                                            background: '#0284c7', color: 'white',
                                            borderRadius: '3px 3px 0 0', whiteSpace: 'nowrap'
                                        }}>
                                            {el.imageOf
                                                ? t('certificates.designer.image_pos', '{{label}} · {{up}}mm up · {{across}}mm across', { label: el.label, up: readNum(data, el.axes.yKey, el.axes.yDef), across: readNum(data, el.axes.xKey, el.axes.xDef) })
                                                : `${el.label} · ${Math.round(topMm)}mm${el.leftKey ? ` · ${Math.round(leftPct)}%` : ''}`}
                                        </span>
                                    )}
                                </div>
                            );
                        })}

                        {/* ---- Quick editor on the certificate: type the text, change the size or the image right here ---- */}
                        {selected && !selected.inactive && !quickClosed && (() => {
                            const g = geomOf(selected);
                            const canvasW = PAGE_W_PX * scale;
                            const w = Math.max(200, Math.min(320, canvasW - 8));
                            const boxTop = g.topMm * MM_TO_PX * scale;
                            const below = g.topMm < 120;
                            const allTexts = (selected.texts || []).filter(x => !excludedKeys.includes(x.key));
                            const langTexts = allTexts.filter(x => !!x.rtl === isArabic);
                            const quickTexts = (langTexts.length ? langTexts : allTexts).slice(0, 2);
                            // Text grows by font size; a logo grows by its height in mm.
                            const size = selected.fontKey
                                ? { key: selected.fontKey, def: selected.fontDef, min: 6, max: 140, unit: 'px' }
                                : selected.boxHeightKey ? { key: selected.boxHeightKey, def: selected.boxHeightDef, min: 5, max: 80, unit: 'mm' } : null;
                            const sizeNow = size ? readNum(data, size.key, size.def) : null;
                            const stepSize = (d) => set(size.key, String(Math.min(size.max, Math.max(size.min, Math.round(sizeNow + d)))));
                            if (!quickTexts.length && !size && !selected.logoKey) return null;
                            const iconBtn = 'h-8 min-w-8 px-2 rounded border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-1';
                            return (
                                <div
                                    onPointerDown={e => e.stopPropagation()}
                                    className="rounded-lg border border-sky-300 bg-white/95 shadow-lg p-1.5 flex flex-col gap-1.5"
                                    style={{
                                        position: 'absolute', zIndex: 60, width: w,
                                        left: `clamp(4px, calc(${g.leftPct}% - ${w / 2}px), ${canvasW - w - 4}px)`,
                                        top: below ? boxTop + Math.max(12, g.boxH) + 6 : boxTop - 20,
                                        transform: below ? 'none' : 'translateY(-100%)'
                                    }}
                                >
                                    {quickTexts.map((x, i) => {
                                        const common = {
                                            ref: i === 0 ? quickInputRef : undefined,
                                            dir: x.rtl ? 'rtl' : 'ltr',
                                            value: textValue(x.key),
                                            placeholder: inherited[x.key] || x.placeholder || x.label,
                                            'aria-label': x.label,
                                            onChange: e => setText(x.key, e.target.value),
                                            className: 'w-full border border-gray-300 rounded px-2 py-1 text-base lg:text-sm'
                                        };
                                        return x.multiline ? <textarea key={x.key} {...common} rows={3} /> : <input key={x.key} {...common} />;
                                    })}
                                    <div className="flex items-center gap-1">
                                        {size && (
                                            <>
                                                <button type="button" className={iconBtn} onClick={() => stepSize(-1)} title={t('certificates.designer.smaller', 'Smaller')}>{size.unit === 'px' ? 'A−' : '−'}</button>
                                                <span className="text-xs text-gray-500 tabular-nums w-11 text-center">{Math.round(sizeNow)}{size.unit}</span>
                                                <button type="button" className={iconBtn} onClick={() => stepSize(1)} title={t('certificates.designer.larger', 'Larger')}>{size.unit === 'px' ? 'A+' : '+'}</button>
                                            </>
                                        )}
                                        {selected.logoKey && (
                                            <button type="button" className={iconBtn} onClick={() => triggerUpload(selected.logoKey)} disabled={!!uploadingAsset}>
                                                {uploadingAsset === selected.logoKey ? <Spinner size="sm" /> : <><Upload className="h-4 w-4" />{data[selected.logoKey] ? t('certificates.designer.replace', 'Replace') : t('certificates.designer.upload', 'Upload')}</>}
                                            </button>
                                        )}
                                        <span className="flex-1" />
                                        <button type="button" className={`${iconBtn} lg:hidden`} onClick={() => setMobilePane('props')} title={t('certificates.designer.more_settings', 'More settings')}>
                                            <Settings className="h-4 w-4" />
                                        </button>
                                        <button type="button" className={iconBtn} onClick={() => setQuickClosed(true)} title={t('certificates.common.close', 'Close')}>
                                            <X className="h-4 w-4" />
                                        </button>
                                    </div>
                                </div>
                            );
                        })()}
                    </div>

                    {overlaps.length > 0 && (
                        <div className="max-w-3xl mx-auto mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                            <span className="font-bold">{t('certificates.designer.overlapping', 'Overlapping on the certificate:')} </span>
                            {overlaps.map(([a, b], i) => (
                                <span key={`${a.id}-${b.id}`}>
                                    {i > 0 && ' · '}
                                    <button type="button" className="underline font-semibold" onClick={() => setSelectedId(a.id)}>{a.label}</button>
                                    {` ${t('certificates.designer.and', 'and')} `}
                                    <button type="button" className="underline font-semibold" onClick={() => setSelectedId(b.id)}>{b.label}</button>
                                </span>
                            ))}
                            <span className="text-red-600"> — {t('certificates.designer.overlap_fix', 'move one of them, or hide the line you don’t need.')}</span>
                        </div>
                    )}

                    <p className="lg:hidden text-center text-xs text-gray-600 mt-2">
                        {t('certificates.designer.canvas_help_touch', 'Tap a box to pick it, drag to move it, and type in the small editor to change its text.')}
                    </p>
                    <p className="hidden lg:block text-center text-xs text-gray-500 mt-3">
                        {t('certificates.designer.canvas_help', 'Drag any box to move it — pink lines show when it lines up with something (hold Alt to move freely). Arrow keys nudge by 1mm, Shift+Arrow by one grid step.')}
                    </p>
                </main>
            </div>
        </div>
    );
}

// -----------------------------------------------------------------------------
// COMPONENT: CertificateCustomizerModal
// -----------------------------------------------------------------------------
export function CertificateCustomizerModal({ isOpen, onClose, course, onSaveSuccess, onOpenDesigner }) {
    const { t } = useTranslation();
    const [data, setData] = useState({});
    
    const [isSaving, setIsSaving] = useState(false);
    const [uploadingAsset, setUploadingAsset] = useState(null);
    const fileRef = useRef(null);
    const [activeUploadKey, setActiveUploadKey] = useState(null);
    const [previewLang, setPreviewLang] = useState('en');
    const [showPreview, setShowPreview] = useState(true);
    const [editorMode, setEditorMode] = useState('form');

    useEffect(() => {
        if (isOpen && course) {
            setData(course.customCertificate || {});
        }
    }, [isOpen, course]);

    const handleInputChange = (field, value) => {
        setData(prev => ({ ...prev, [field]: value }));
    };

    // Mirrors the certificate's own visibility rule so the modal can never claim
    // something different from what actually gets printed.
    const thirdPartyHasContent = !!firstFilled(data.thirdPartyNameEn, data.thirdPartyNameAr, data.thirdPartySignatureUrl);
    const thirdPartyWillPrint = thirdPartyHasContent && data.thirdPartyEnabled !== false;

    const handleFileTrigger = (key) => {
        setActiveUploadKey(key);
        if (fileRef.current) fileRef.current.click();
    };

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file || !activeUploadKey) return;
        const key = activeUploadKey;
        setUploadingAsset(key);
        try {
            const isSignature = /Signature/i.test(key);
            const url = isSignature
                ? await fileToSignatureDataUrl(file)
                : await uploadFile(await shrinkLogoFile(file), `courses/${course.id}/logos/${key}_${Date.now()}`);
            setData(prev => ({ ...prev, [key]: url }));
        } catch (err) {
            notify(t('certificates.customizer.upload_failed', 'Upload failed: {{error}}', { error: err.message }));
        } finally {
            setUploadingAsset(null);
            setActiveUploadKey(null);
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            // Drop empty strings so the template falls back to system defaults cleanly.
            const cleaned = Object.fromEntries(
                Object.entries(data).filter(([, v]) => !(v === '' || v === undefined || v === null))
            );

            await updateDoc(doc(db, 'courses', course.id), {
                customCertificate: cleaned,
                lastUpdatedAt: serverTimestamp()
            });
            if (onSaveSuccess) onSaveSuccess();
            onClose();
        } catch (err) {
            notify(t('certificates.customizer.save_failed', 'Failed to save template: {{error}}', { error: err.message }));
        } finally {
            setIsSaving(false);
        }
    };

    const handleClear = async () => {
        if (await confirmDialog(t('certificates.customizer.confirm_revert', 'Revert to the default template? This erases every custom override for this course.'))) {
            setData({});
        }
    };

    if (!isOpen) return null;

    return (
        <Modal isOpen={isOpen} onClose={isSaving ? null : onClose} title={t('certificates.customizer.title', 'Customize Certificate Template')} size="2xl">
            <input type="file" ref={fileRef} onChange={handleFileChange} accept="image/png, image/jpeg, image/webp" className="hidden" />
            <CardBody className="p-6 max-h-[70vh] overflow-y-auto space-y-6">

                <div className="flex items-center gap-1 border-b border-gray-200 -mx-6 px-6 -mt-6 pt-4 pb-0 sticky top-0 z-30 bg-white">
                    <button
                        type="button"
                        onClick={() => setEditorMode('form')}
                        className={`px-3 py-1.5 text-sm font-semibold rounded-t border-b-2 ${editorMode === 'form' ? 'border-sky-600 text-sky-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                    >{t('certificates.customizer.edit_fields', 'Edit fields')}</button>
                    <button
                        type="button"
                        onClick={() => setEditorMode('drag')}
                        className={`px-3 py-1.5 text-sm font-semibold rounded-t border-b-2 ${editorMode === 'drag' ? 'border-sky-600 text-sky-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                    >{t('certificates.customizer.designer_full', 'Designer (full screen)')}</button>
                    <div className="ml-auto flex rounded overflow-hidden border border-gray-300 mb-1">
                        <button
                            type="button"
                            onClick={() => setPreviewLang('en')}
                            className={`px-2 py-0.5 text-xs font-semibold ${previewLang === 'en' ? 'bg-sky-600 text-white' : 'bg-white text-gray-700'}`}
                        >EN</button>
                        <button
                            type="button"
                            onClick={() => setPreviewLang('ar')}
                            className={`px-2 py-0.5 text-xs font-semibold ${previewLang === 'ar' ? 'bg-sky-600 text-white' : 'bg-white text-gray-700'}`}
                        >عربي</button>
                    </div>
                </div>

                {editorMode === 'drag' ? (
                    <div className="text-center py-10">
                        <p className="text-sm text-gray-700 mb-1 font-semibold">{t('certificates.customizer.full_designer', 'Full-screen Certificate Designer')}</p>
                        <p className="text-xs text-gray-500 mb-5 max-w-md mx-auto">
                            {t('certificates.customizer.designer_help', 'Drag elements on a large canvas, pick colours, resize logos and edit text with everything visible at once. Unsaved changes here are kept.')}
                        </p>
                        <Button variant="primary" onClick={() => onOpenDesigner?.()}>{t('certificates.customizer.open_designer', 'Open the Designer')}</Button>
                    </div>
                ) : (
                <>

                <div className="rounded border border-gray-200 bg-gray-50 p-3">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-gray-600">{t('certificates.customizer.live_preview', 'Live Preview')}</span>
                        <button
                            type="button"
                            onClick={() => setShowPreview(p => !p)}
                            className="text-xs font-semibold text-sky-700 hover:underline"
                        >{showPreview ? t('certificates.customizer.hide', 'Hide') : t('certificates.customizer.show', 'Show')}</button>
                    </div>
                    {showPreview && <LiveCertificatePreview course={course} data={data} language={previewLang} />}
                    {showPreview && (
                        <p className="text-[11px] text-gray-500 mt-1">
                            {t('certificates.customizer.preview_help', 'Updates as you type. Participant name and QR code are placeholders. Use the “Drag & drop layout” tab to move things by hand.')}
                        </p>
                    )}
                </div>
                
                <div className="bg-sky-50 p-4 rounded-lg text-sm text-sky-800 mb-4 border border-sky-100">
                    <p className="font-semibold mb-1">{t('certificates.customizer.customize_for', 'Customize Template for: {{type}}', { type: course?.course_type })}</p>
                    <p>{t('certificates.customizer.intro', 'Leave a field blank to use the default system value (FMOH/NCHP logos, computed place and date, default text). Everything set here applies to this course only.')}</p>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3">{t('certificates.customizer.s1', '1. Custom Logos')}</h3>
                    <p className="text-xs text-gray-500 mb-3">
                        {t('certificates.customizer.s1_help', 'Every logo is uploaded, moved and sized on its own. Leave a position box blank and that logo follows the shared logo row (section 8) and the centre of its side of the page.')}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                        {LOGO_SLOTS.map(slot => (
                            <div key={slot.imageKey} className="space-y-2">
                                <AssetUploader
                                    label={t('certificates.customizer.logo_slot', 'Logo {{n}} (Default: {{name}})', { n: slot.n, name: slot.defaultName })}
                                    fieldKey={slot.imageKey}
                                    value={data[slot.imageKey]}
                                    uploading={uploadingAsset === slot.imageKey}
                                    onPick={handleFileTrigger}
                                    onClear={k => handleInputChange(k, '')}
                                />
                                <div className="grid grid-cols-3 gap-2">
                                    <FormGroup label={t('certificates.customizer.top_mm', 'Top mm')}>
                                        <Input
                                            type="number" inputMode="decimal"
                                            value={data[`logo${slot.n}Top`] ?? ''}
                                            onChange={e => handleInputChange(`logo${slot.n}Top`, e.target.value)}
                                            placeholder={String(defaultLogoTop(data))}
                                        />
                                    </FormGroup>
                                    <FormGroup label={t('certificates.customizer.left_pct', 'Left %')}>
                                        <Input
                                            type="number" inputMode="decimal"
                                            value={data[logoLeftKey(slot, previewLang === 'ar')] ?? ''}
                                            onChange={e => handleInputChange(logoLeftKey(slot, previewLang === 'ar'), e.target.value)}
                                            placeholder={String(Math.round(defaultLogoLeft(data, slot, previewLang === 'ar')))}
                                        />
                                    </FormGroup>
                                    <FormGroup label={t('certificates.customizer.height_mm', 'Height mm')}>
                                        <Input
                                            type="number" inputMode="decimal"
                                            value={data[slot.heightKey] ?? ''}
                                            onChange={e => handleInputChange(slot.heightKey, e.target.value)}
                                            placeholder={String(CERT_DEFAULTS[slot.heightKey])}
                                        />
                                    </FormGroup>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s2', '2. Headers & Main Titles')}</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FormGroup label={t('certificates.customizer.header_en', 'Header Text (English)')}>
                            <textarea className="w-full border rounded p-2 text-sm h-24" value={data.headerEn || ''} onChange={e => handleInputChange('headerEn', e.target.value)} placeholder="Republic of Sudan&#10;Federal Ministry of Health..." />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.header_ar', 'Header Text (Arabic) - نص الرأسية')}>
                            <textarea className="w-full border rounded p-2 text-sm h-24 text-right" dir="rtl" value={data.headerAr || ''} onChange={e => handleInputChange('headerAr', e.target.value)} placeholder="جمهورية السودان&#10;وزارة الصحة الاتحادية..." />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.cert_label_en', 'Certificate Label (English)')}><Input value={data.titleEn || ''} onChange={e => handleInputChange('titleEn', e.target.value)} placeholder="CERTIFICATE" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.cert_label_ar', 'Certificate Label (Arabic) - عنوان الشهادة')}><Input dir="rtl" value={data.titleAr || ''} onChange={e => handleInputChange('titleAr', e.target.value)} placeholder="شهادة" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.completion_en', 'Completion Text (English)')}><Input value={data.completionTextEn || ''} onChange={e => handleInputChange('completionTextEn', e.target.value)} placeholder="Has successfully completed:" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.completion_ar', 'Completion Text (Arabic) - نص الإكمال')}><Input dir="rtl" value={data.completionTextAr || ''} onChange={e => handleInputChange('completionTextAr', e.target.value)} placeholder="أكمل/ت بنجاح الدورة التدريبية على : " /></FormGroup>
                    </div>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s3', '3. Course Name Overrides')}</h3>
                    <p className="text-xs text-gray-500 mb-3">
                        {t('certificates.customizer.s3_help', 'The sub-course line prints in brackets under the course title. It works on any course, not only the ones that carry a sub-type, and filling in one language alone makes that wording print in both.')}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FormGroup label={t('certificates.customizer.main_title_en', 'Main Course Title (English)')}><Input value={data.courseTitleEn || ''} onChange={e => handleInputChange('courseTitleEn', e.target.value)} placeholder={t('certificates.customizer.default_if_empty', 'Default used if empty')} /></FormGroup>
                        <FormGroup label={t('certificates.customizer.main_title_ar', 'Main Course Title (Arabic)')}><Input dir="rtl" value={data.courseTitleAr || ''} onChange={e => handleInputChange('courseTitleAr', e.target.value)} placeholder="الافتراضي يستخدم اذا كان فارغ" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.sub_title_en', 'Sub-course Title (English)')}><Input value={data.subCourseEn || ''} onChange={e => handleInputChange('subCourseEn', e.target.value)} placeholder={t('certificates.customizer.blank_for_default', 'Leave blank for default')} /></FormGroup>
                        <FormGroup label={t('certificates.customizer.sub_title_ar', 'Sub-course Title (Arabic)')}><Input dir="rtl" value={data.subCourseAr || ''} onChange={e => handleInputChange('subCourseAr', e.target.value)} placeholder="يترك فارغاً للافتراضي" /></FormGroup>
                    </div>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s4', '4. Place & Date')}</h3>
                    <p className="text-xs text-gray-500 mb-3">{t('certificates.customizer.s4_help', 'Blank keeps the automatic values: place comes from the course state and hall, date is calculated from the start date and duration.')}</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FormGroup label={t('certificates.customizer.place_en', 'Place (English)')}><Input value={data.placeEn || ''} onChange={e => handleInputChange('placeEn', e.target.value)} placeholder="e.g. Khartoum - Grand Hall" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.place_ar', 'Place (Arabic) - المكان')}><Input dir="rtl" value={data.placeAr || ''} onChange={e => handleInputChange('placeAr', e.target.value)} placeholder="مثال: الخرطوم - القاعة الكبرى" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.place_label_en', 'Place Label (English)')}><Input value={data.placeLabelEn || ''} onChange={e => handleInputChange('placeLabelEn', e.target.value)} placeholder="Place : " /></FormGroup>
                        <FormGroup label={t('certificates.customizer.place_label_ar', 'Place Label (Arabic)')}><Input dir="rtl" value={data.placeLabelAr || ''} onChange={e => handleInputChange('placeLabelAr', e.target.value)} placeholder="المكان : " /></FormGroup>

                        <FormGroup label={t('certificates.customizer.date_label_en', 'Date Label (English)')}><Input value={data.dateLabelEn || ''} onChange={e => handleInputChange('dateLabelEn', e.target.value)} placeholder="Date : " /></FormGroup>
                        <FormGroup label={t('certificates.customizer.date_label_ar', 'Date Label (Arabic)')}><Input dir="rtl" value={data.dateLabelAr || ''} onChange={e => handleInputChange('dateLabelAr', e.target.value)} placeholder="التاريخ : " /></FormGroup>
                    </div>

                    <div className="mt-4 border border-gray-200 rounded-lg p-4 bg-gray-50">
                        <p className="text-sm font-semibold text-gray-800 mb-1">{t('certificates.customizer.course_dates', 'Course dates')}</p>
                        <p className="text-xs text-gray-500 mb-3">
                            {t('certificates.customizer.dates_help', 'Pick the start and end dates from the calendar. They are formatted automatically for each language — ordinal suffixes in English, Arabic month names in Arabic — and the month or year is collapsed when both dates share one. Leave blank to use the dates calculated from the course record.')}
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormGroup label={t('certificates.common.start_date', 'Start date')}>
                                <Input
                                    type="date"
                                    value={data.dateStart || ''}
                                    onChange={e => handleInputChange('dateStart', e.target.value)}
                                />
                            </FormGroup>
                            <FormGroup label={t('certificates.common.end_date', 'End date')}>
                                <Input
                                    type="date"
                                    value={data.dateEnd || ''}
                                    min={data.dateStart || undefined}
                                    onChange={e => handleInputChange('dateEnd', e.target.value)}
                                />
                            </FormGroup>
                        </div>

                        {data.dateStart && data.dateEnd && data.dateEnd < data.dateStart && (
                            <p className="text-xs font-semibold text-red-600 mt-2">
                                {t('certificates.customizer.end_before_start', 'The end date is before the start date.')}
                            </p>
                        )}

                        {data.dateStart && (
                            <div className="mt-3 text-sm bg-white border border-gray-200 rounded p-2">
                                <span className="text-xs text-gray-500 uppercase tracking-wide mr-2">{t('certificates.common.prints_as', 'Prints as')}</span>
                                <span dangerouslySetInnerHTML={{ __html: formatCertificateDateRange(data.dateStart, data.dateEnd, previewLang === 'ar') }} />
                            </div>
                        )}

                        <div className="flex flex-wrap gap-2 mt-3">
                            <Button
                                size="sm"
                                variant="secondary"
                                className="text-xs"
                                disabled={!course?.start_date}
                                onClick={() => {
                                    const start = course?.start_date || '';
                                    const dur = Number(course?.course_duration) || 1;
                                    setData(prev => ({ ...prev, dateStart: start, dateEnd: addDaysISO(start, dur - 1) }));
                                }}
                            >{t('certificates.customizer.fill_from_record', 'Fill from course record')}</Button>
                            <Button
                                size="sm"
                                variant="secondary"
                                className="text-xs"
                                onClick={() => setData(prev => ({ ...prev, dateStart: '', dateEnd: '' }))}
                            >{t('certificates.customizer.clear_dates', 'Clear dates')}</Button>
                        </div>

                        <details className="mt-3">
                            <summary className="text-xs text-gray-600 cursor-pointer">{t('certificates.customizer.type_date_manually', 'Type the date manually instead')}</summary>
                            <p className="text-xs text-gray-500 mt-2 mb-2">
                                {t('certificates.customizer.manual_date_help', "Only used when no start date is picked above. Useful for wording the calendar can't produce, such as “Every Tuesday, January – June 2026”.")}
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormGroup label={t('certificates.customizer.date_text_en', 'Date text (English)')}><Input value={data.dateEn || ''} onChange={e => handleInputChange('dateEn', e.target.value)} placeholder="e.g. 3rd - 7th March 2026" disabled={!!data.dateStart} /></FormGroup>
                                <FormGroup label={t('certificates.customizer.date_text_ar', 'Date text (Arabic) - التاريخ')}><Input dir="rtl" value={data.dateAr || ''} onChange={e => handleInputChange('dateAr', e.target.value)} placeholder="مثال: 3 - 7 مارس 2026" disabled={!!data.dateStart} /></FormGroup>
                            </div>
                        </details>
                    </div>
                    <div className="flex flex-wrap gap-6 mt-3">
                        <CheckRow label={t('certificates.customizer.hide_place', 'Hide place line')} checked={data.hidePlace} onChange={v => handleInputChange('hidePlace', v)} />
                        <CheckRow label={t('certificates.customizer.hide_date', 'Hide date line')} checked={data.hideDate} onChange={v => handleInputChange('hideDate', v)} />
                    </div>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s5', '5. Signatories')}</h3>

                    <div className="flex flex-wrap gap-6 mb-4">
                        <CheckRow label={t('certificates.customizer.no_honorific', 'No honorific prefix')} hint={t('certificates.customizer.no_honorific_hint', 'Removes Dr. / د. in front of both names')} checked={data.hideHonorific} onChange={v => handleInputChange('hideHonorific', v)} />
                        <CheckRow label={t('certificates.customizer.hide_director', 'Hide course director')} checked={data.hideDirector} onChange={v => handleInputChange('hideDirector', v)} />
                        <CheckRow label={t('certificates.customizer.hide_manager', 'Hide national program manager')} checked={data.hideManager} onChange={v => handleInputChange('hideManager', v)} />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FormGroup label={t('certificates.customizer.honorific_en', 'Honorific (English)')}><Input value={data.honorificEn || ''} onChange={e => handleInputChange('honorificEn', e.target.value)} placeholder="Dr." disabled={!!data.hideHonorific} /></FormGroup>
                        <FormGroup label={t('certificates.customizer.honorific_ar', 'Honorific (Arabic)')}><Input dir="rtl" value={data.honorificAr || ''} onChange={e => handleInputChange('honorificAr', e.target.value)} placeholder="د." disabled={!!data.hideHonorific} /></FormGroup>

                        <FormGroup label={t('certificates.customizer.director_name_en', 'Course Director Name (English)')}><Input value={data.directorTitleEn || ''} onChange={e => handleInputChange('directorTitleEn', e.target.value)} placeholder="e.g. Omer Ali" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.director_name_ar', 'Course Director Name (Arabic)')}><Input dir="rtl" value={data.directorTitleAr || ''} onChange={e => handleInputChange('directorTitleAr', e.target.value)} placeholder="اسم مدير الدورة" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.director_title_en', 'Course Director Title (English)')}><Input value={data.directorRoleEn || ''} onChange={e => handleInputChange('directorRoleEn', e.target.value)} placeholder="Course Director" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.director_title_ar', 'Course Director Title (Arabic)')}><Input dir="rtl" value={data.directorRoleAr || ''} onChange={e => handleInputChange('directorRoleAr', e.target.value)} placeholder="مدير الدورة" /></FormGroup>

                        <FormGroup label={t('certificates.customizer.manager_name_en', 'National Program Manager Name (English)')}><Input value={data.managerTitleEn || ''} onChange={e => handleInputChange('managerTitleEn', e.target.value)} placeholder="e.g. Ali Ahmed" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.manager_name_ar', 'National Program Manager Name (Arabic)')}><Input dir="rtl" value={data.managerTitleAr || ''} onChange={e => handleInputChange('managerTitleAr', e.target.value)} placeholder="اسم مدير البرنامج" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.manager_title_en', 'National Program Manager Title (English)')}><Input value={data.managerRoleEn || ''} onChange={e => handleInputChange('managerRoleEn', e.target.value)} placeholder="National Program Manager" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.manager_title_ar', 'National Program Manager Title (Arabic)')}><Input dir="rtl" value={data.managerRoleAr || ''} onChange={e => handleInputChange('managerRoleAr', e.target.value)} placeholder="مدير البرنامج" /></FormGroup>
                    </div>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s6', '6. Third Signature (centre bottom)')}</h3>
                    <p className="text-xs text-gray-500 mb-3">{t('certificates.customizer.s6_help', 'Adds a third signatory between the director and the program manager — for a partner organisation, donor, or state ministry.')}</p>

                    <CheckRow
                        label={t('certificates.customizer.add_third', 'Add a third signature')}
                        hint={t('certificates.customizer.add_third_hint', 'Prints as soon as a name or a signature image is provided')}
                        checked={thirdPartyWillPrint || !!data.thirdPartyEnabled}
                        onChange={v => handleInputChange('thirdPartyEnabled', v)}
                    />

                    <div className={`mt-2 text-xs font-semibold ${thirdPartyWillPrint ? 'text-green-700' : 'text-amber-700'}`}>
                        {thirdPartyWillPrint
                            ? t('certificates.customizer.third_will_print', 'This third signature WILL be printed on the certificate.')
                            : data.thirdPartyEnabled === false
                                ? t('certificates.customizer.third_off', 'Turned off — it will not be printed.')
                                : t('certificates.customizer.third_not_yet', 'Not printed yet: enter a name or upload a signature image below.')}
                    </div>

                    {(data.thirdPartyEnabled || thirdPartyHasContent) && (
                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormGroup label={t('certificates.customizer.third_name_en', 'Third Party Name (English)')}><Input value={data.thirdPartyNameEn || ''} onChange={e => handleInputChange('thirdPartyNameEn', e.target.value)} placeholder="e.g. Dr. Sara Mohamed" /></FormGroup>
                            <FormGroup label={t('certificates.customizer.third_name_ar', 'Third Party Name (Arabic)')}><Input dir="rtl" value={data.thirdPartyNameAr || ''} onChange={e => handleInputChange('thirdPartyNameAr', e.target.value)} placeholder="اسم ممثل الجهة" /></FormGroup>
                            <FormGroup label={t('certificates.customizer.third_title_en', 'Third Party Title (English)')}><Input value={data.thirdPartyRoleEn || ''} onChange={e => handleInputChange('thirdPartyRoleEn', e.target.value)} placeholder="Partner Representative" /></FormGroup>
                            <FormGroup label={t('certificates.customizer.third_title_ar', 'Third Party Title (Arabic)')}><Input dir="rtl" value={data.thirdPartyRoleAr || ''} onChange={e => handleInputChange('thirdPartyRoleAr', e.target.value)} placeholder="ممثل الجهة الشريكة" /></FormGroup>
                            <div className="md:col-span-2">
                                <AssetUploader
                                    label={t('certificates.customizer.third_sig_image', 'Third Party Signature Image')}
                                    fieldKey="thirdPartySignatureUrl"
                                    value={data.thirdPartySignatureUrl}
                                    uploading={uploadingAsset === 'thirdPartySignatureUrl'}
                                    onPick={handleFileTrigger}
                                    onClear={k => handleInputChange(k, '')}
                                    height="h-16"
                                />
                            </div>
                        </div>
                    )}
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s7', '7. Font Sizes (pixels)')}</h3>
                    <p className="text-xs text-gray-500 mb-3">{t('certificates.customizer.s7_help', 'Leave blank to use the default size for each title.')}</p>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <FormGroup label={t('certificates.customizer.fs_header', 'Header text (default {{en}}/{{ar}})', { en: CERT_DEFAULTS.headerFontSizeEn, ar: CERT_DEFAULTS.headerFontSizeAr })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.headerFontSize ?? ''} onChange={e => handleInputChange('headerFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.headerFontSizeEn)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_title', '"CERTIFICATE" title (default {{value}})', { value: CERT_DEFAULTS.titleFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.titleFontSize ?? ''} onChange={e => handleInputChange('titleFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.titleFontSize)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_name', 'Participant name (default {{value}})', { value: CERT_DEFAULTS.nameFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.nameFontSize ?? ''} onChange={e => handleInputChange('nameFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.nameFontSize)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_completion', 'Completion line (default {{value}})', { value: CERT_DEFAULTS.completionFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.completionFontSize ?? ''} onChange={e => handleInputChange('completionFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.completionFontSize)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_course_title', 'Course title (default {{value}})', { value: CERT_DEFAULTS.courseTitleFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.courseTitleFontSize ?? ''} onChange={e => handleInputChange('courseTitleFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.courseTitleFontSize)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_sub_course', 'Sub-course line (default {{value}})', { value: CERT_DEFAULTS.subCourseFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.subCourseFontSize ?? ''} onChange={e => handleInputChange('subCourseFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.subCourseFontSize)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_place_date', 'Place & date (default {{value}})', { value: CERT_DEFAULTS.placeDateFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.placeDateFontSize ?? ''} onChange={e => handleInputChange('placeDateFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.placeDateFontSize)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_sig_names', 'Signature names (default {{value}})', { value: CERT_DEFAULTS.signatureNameFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.signatureNameFontSize ?? ''} onChange={e => handleInputChange('signatureNameFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.signatureNameFontSize)} />
                        </FormGroup>
                        <FormGroup label={t('certificates.customizer.fs_sig_titles', 'Signature titles (default {{value}})', { value: CERT_DEFAULTS.signatureRoleFontSize })}>
                            <Input type="number" inputMode="decimal" min="8" value={data.signatureRoleFontSize ?? ''} onChange={e => handleInputChange('signatureRoleFontSize', e.target.value)} placeholder={String(CERT_DEFAULTS.signatureRoleFontSize)} />
                        </FormGroup>
                    </div>
                    <p className="text-xs text-gray-500 mt-2">{t('certificates.customizer.s7_footer', 'Signature sizes apply to all three signatories. Lower the title size if a long role caption wraps past the border.')}</p>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s8', '8. Vertical Spacing (millimetres from top)')}</h3>
                    <p className="text-xs text-gray-500 mb-3">
                        {t('certificates.customizer.s8_help', 'Use ▲ / ▼ to nudge a line up or down by 1mm, or type an exact value. Blank uses the default. The page is 210mm tall, so keep values between 0 and 210 and in increasing order down the page.')}
                    </p>

                    <div className="flex flex-wrap gap-2 mb-4">
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setData(prev => ({
                                ...prev,
                                logoTop: '22', headerTop: '12', titleTop: '55', nameTop: '86',
                                completionTop: '104', courseTitleTop: '116', subCourseTop: '131',
                                placeDateTop: '145', qrTop: '55', signatureTop: '172'
                            }))}
                            className="text-xs"
                        >{t('certificates.customizer.preset_room', 'Preset: more breathing room')}</Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setData(prev => {
                                const next = { ...prev };
                                [
                                    'logoTop','headerTop','titleTop','nameTop','completionTop','courseTitleTop',
                                    'subCourseTop','placeDateTop','qrTop','signatureTop',
                                    // per-logo and per-signature overrides go back to following the row
                                    'logo1Top','logo2Top','logo3Top','logo4Top',
                                    'logo1Left','logo2Left','logo3Left','logo4Left',
                                    'logo1LeftAr','logo2LeftAr','logo3LeftAr','logo4LeftAr',
                                    'managerSignatureTop','directorSignatureTop','thirdSignatureTop','fourthSignatureTop'
                                ].forEach(k => { next[k] = ''; });
                                return next;
                            })}
                            className="text-xs"
                        >{t('certificates.customizer.reset_spacing', 'Reset spacing to defaults')}</Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
                        <div>
                            <NudgeRow label={t('certificates.customizer.nr_logos', 'Logos')} fieldKey="logoTop" value={data.logoTop} defaultValue={CERT_DEFAULTS.logoTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_header', 'Header text')} fieldKey="headerTop" value={data.headerTop} defaultValue={CERT_DEFAULTS.headerTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_title', '"CERTIFICATE" title')} fieldKey="titleTop" value={data.titleTop} defaultValue={CERT_DEFAULTS.titleTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_name', 'Participant name')} fieldKey="nameTop" value={data.nameTop} defaultValue={CERT_DEFAULTS.nameTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_qr', 'QR code')} fieldKey="qrTop" value={data.qrTop} defaultValue={CERT_DEFAULTS.qrTop} onChange={handleInputChange} />
                        </div>
                        <div>
                            <NudgeRow label={t('certificates.customizer.nr_completion', 'Completion line')} fieldKey="completionTop" value={data.completionTop} defaultValue={CERT_DEFAULTS.completionTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_course_title', 'Course title')} fieldKey="courseTitleTop" value={data.courseTitleTop} defaultValue={CERT_DEFAULTS.courseTitleTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_sub_course', 'Sub-course line')} fieldKey="subCourseTop" value={data.subCourseTop} defaultValue={CERT_DEFAULTS.subCourseTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_place_date', 'Place & date')} fieldKey="placeDateTop" value={data.placeDateTop} defaultValue={CERT_DEFAULTS.placeDateTop} onChange={handleInputChange} />
                            <NudgeRow label={t('certificates.customizer.nr_sig_row', 'Signature row')} fieldKey="signatureTop" value={data.signatureTop} defaultValue={CERT_DEFAULTS.signatureTop} onChange={handleInputChange} />
                        </div>
                    </div>
                </div>

                <div>
                    <h3 className="font-bold border-b pb-2 mb-3 mt-6">{t('certificates.customizer.s9', '9. Signature & Stamp Layout (millimetres)')}</h3>

                    <p className="text-xs text-gray-500 mb-2">
                        {t('certificates.customizer.s9_help', 'Each signature can sit at its own height, width and text size. Blank boxes follow the shared signature row above, so you only fill in the ones you want to move.')}
                    </p>
                    <div className="overflow-x-auto mb-5">
                        <table className="w-full text-xs border border-gray-200 rounded">
                            <thead className="bg-gray-50 text-gray-600">
                                <tr>
                                    <th className="text-left font-semibold px-2 py-1.5">{t('certificates.customizer.th_signature', 'Signature')}</th>
                                    <th className="font-semibold px-2 py-1.5">{t('certificates.customizer.th_top', 'Top (mm)')}</th>
                                    <th className="font-semibold px-2 py-1.5">{t('certificates.customizer.th_width', 'Width (mm)')}</th>
                                    <th className="font-semibold px-2 py-1.5">{t('certificates.customizer.th_name', 'Name (px)')}</th>
                                    <th className="font-semibold px-2 py-1.5">{t('certificates.customizer.th_title', 'Title (px)')}</th>
                                    <th className="font-semibold px-2 py-1.5">{t('certificates.customizer.th_lift', 'Image lift (mm)')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {[
                                    { block: 'manager', label: t('certificates.designer.program_manager', 'Program Manager') },
                                    { block: 'director', label: t('certificates.designer.course_director', 'Course Director') },
                                    { block: 'third', label: t('certificates.designer.third_signature', 'Third signature') },
                                    { block: 'fourth', label: t('certificates.designer.fourth_signature', 'Fourth signature') }
                                ].map(({ block, label }) => (
                                    <tr key={block} className="border-t border-gray-100">
                                        <td className="px-2 py-1.5 font-medium text-gray-700 whitespace-nowrap">{label}</td>
                                        {[
                                            { key: `${block}SignatureTop`, ph: data.signatureTop || CERT_DEFAULTS.signatureTop },
                                            { key: `${block}SignatureWidth`, ph: (block === 'third' || block === 'fourth') ? (data.thirdSignatureWidth || CERT_DEFAULTS.thirdSignatureWidth) : (data.signatureWidth || CERT_DEFAULTS.signatureWidth) },
                                            { key: `${block}SignatureNameFontSize`, ph: data.signatureNameFontSize || CERT_DEFAULTS.signatureNameFontSize },
                                            { key: `${block}SignatureRoleFontSize`, ph: data.signatureRoleFontSize || CERT_DEFAULTS.signatureRoleFontSize },
                                            { key: `${block}SignatureImageBottom`, ph: data.signatureImageBottom || CERT_DEFAULTS.signatureImageBottom }
                                        ].map(({ key, ph }) => (
                                            <td key={key} className="px-1 py-1">
                                                <input
                                                    type="number" inputMode="decimal"
                                                    value={data[key] ?? ''}
                                                    onChange={e => handleInputChange(key, e.target.value)}
                                                    placeholder={String(ph)}
                                                    className="w-full text-center border rounded px-1 py-0.5 text-xs"
                                                />
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <p className="text-[11px] text-gray-500 mt-1">
                            {t('certificates.customizer.lift_help', '“Image lift” is how far the scanned signature is raised above its name — smaller sits closer to the name, larger floats it higher.')}
                        </p>
                    </div>

                    <p className="text-xs text-gray-500 mb-3">{t('certificates.customizer.widths_help', 'Fine-tune the shared widths if the third signature and the stamp overlap. The page is 297 × 210 mm.')}</p>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                        <FormGroup label={t('certificates.customizer.side_sig_width', 'Side signature width')}><Input type="number" inputMode="decimal" value={data.signatureWidth ?? ''} onChange={e => handleInputChange('signatureWidth', e.target.value)} placeholder={thirdPartyWillPrint ? '80' : String(CERT_DEFAULTS.signatureWidth)} /></FormGroup>
                        <FormGroup label={t('certificates.customizer.third_sig_width', 'Third signature width')}><Input type="number" inputMode="decimal" value={data.thirdSignatureWidth ?? ''} onChange={e => handleInputChange('thirdSignatureWidth', e.target.value)} placeholder={String(CERT_DEFAULTS.thirdSignatureWidth)} /></FormGroup>
                        <FormGroup label={t('certificates.customizer.stamp_top', 'Stamp top')}><Input type="number" inputMode="decimal" value={data.stampTop ?? ''} onChange={e => handleInputChange('stampTop', e.target.value)} placeholder={data.thirdPartyEnabled ? '168' : '162'} /></FormGroup>
                        <FormGroup label={t('certificates.customizer.stamp_left', 'Stamp left (%)')}><Input type="number" inputMode="decimal" value={data.stampLeft ?? ''} onChange={e => handleInputChange('stampLeft', e.target.value)} placeholder="50" /></FormGroup>
                        <FormGroup label={t('certificates.customizer.stamp_width', 'Stamp width')}><Input type="number" inputMode="decimal" value={data.stampWidth ?? ''} onChange={e => handleInputChange('stampWidth', e.target.value)} placeholder={data.thirdPartyEnabled ? '32' : '40'} /></FormGroup>
                        <FormGroup label={t('certificates.customizer.stamp_opacity', 'Stamp opacity')}><Input type="number" inputMode="decimal" step="0.05" min="0" max="1" value={data.stampOpacity ?? ''} onChange={e => handleInputChange('stampOpacity', e.target.value)} placeholder={data.thirdPartyEnabled ? '0.55' : '0.9'} /></FormGroup>
                    </div>
                </div>
                </>
                )}

            </CardBody>
            <CardFooter className="flex justify-between items-center bg-gray-50 border-t">
                <Button variant="danger" onClick={handleClear} disabled={isSaving}>{t('certificates.customizer.revert', 'Revert to Defaults')}</Button>
                <div className="flex gap-2">
                    <Button variant="secondary" onClick={onClose} disabled={isSaving}>{t('certificates.common.cancel', 'Cancel')}</Button>
                    <Button variant="primary" onClick={handleSave} disabled={isSaving || !!uploadingAsset}>
                        {isSaving ? <Spinner size="sm" /> : t('certificates.common.save_template', 'Save Template')}
                    </Button>
                </div>
            </CardFooter>
        </Modal>
    );
}

// ============================================================================
// PUBLIC & ADMIN CERTIFICATE VIEWS
// ============================================================================

export function CertificateVerificationView({ participant, course }) {
    const { t } = useTranslation();
    if (!participant || !course) return <EmptyState message={t('certificates.verify.invalid', 'Invalid certificate data.')} />;
    return (
        <div className="max-w-md mx-auto mt-10 p-6 bg-white rounded-lg shadow-lg text-center border border-gray-100">
            <div className="mx-auto flex items-center justify-center h-20 w-20 rounded-full bg-green-100 mb-6 shadow-inner">
                <CheckCircle className="h-10 w-10 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-800 mb-2">{t('certificates.verify.verified', 'Certificate Verified')}</h2>
            <p className="text-gray-600 mb-4 font-medium">{t('certificates.verify.issued_to', 'This certificate was authentically issued to:')}</p>
            <h3 className="text-2xl font-black text-sky-700 mb-2">{participant.name}</h3>
            <p className="text-sm text-gray-500 mb-6 font-semibold uppercase tracking-wider">{t('certificates.verify.for_completing', 'For completing: {{type}}', { type: course.course_type })}</p>
            <div className="bg-gray-50 p-5 rounded-xl border border-gray-200 text-left text-sm text-gray-700 space-y-2">
                <p className="flex justify-between border-b border-gray-200 pb-2"><strong className="text-gray-500 uppercase tracking-wide text-xs">{t('certificates.verify.location', 'Course Location:')}</strong> <span className="font-bold">{courseLocationText(course)}</span></p>
                <p className="flex justify-between"><strong className="text-gray-500 uppercase tracking-wide text-xs">{t('certificates.verify.date', 'Date:')}</strong> <span className="font-bold">{course.start_date}</span></p>
            </div>
        </div>
    );
}

export function PublicCertificateDownloadView({ participantId }) {
    const { t } = useTranslation();
    const { facilitators, federalCoordinators, fetchFacilitators, fetchFederalCoordinators } = useDataCache();
    useEffect(() => { fetchFacilitators(); fetchFederalCoordinators(); }, []);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [downloading, setDownloading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        const load = async () => {
            try {
                const p = await getParticipantById(participantId, 'server');
                if (!p) throw new Error(i18n.t('certificates.public.participant_not_found', 'Participant not found.'));
                const c = await getCourseById(p.courseId, 'server');
                if (!c) throw new Error(i18n.t('certificates.public.course_not_found', 'Course not found.'));
                if (!c.isCertificateApproved) throw new Error(i18n.t('certificates.public.not_approved', 'Certificates for this course are not yet approved or have been revoked.'));
                // Approval was given for a particular name and sub-course. If
                // either has been changed since, this certificate has not been
                // signed in the form it would now print.
                if (certificateApprovalState(p, c).state === 'stale') {
                    throw new Error(
                        i18n.t('certificates.public.awaiting_reapproval_error', "This certificate is waiting to be approved again, because the participant's details were changed after the course was approved. Please contact the course director.")
                    );
                }
                // Approved for other sub-courses only.
                if (!certificateApprovedFor(c, certificateSubCourseOf(c, p))) {
                    throw new Error(i18n.t('certificates.public.not_approved', 'Certificates for this course are not yet approved or have been revoked.'));
                }
                setData({ participant: p, course: c });
            } catch(e) { setError(e.message); }
            finally { setLoading(false); }
        };
        load();
    }, [participantId]);

    const handleDownload = async (lang) => {
        setDownloading(true);
        try {
            const managerName = data.course.approvedByManagerName || "Federal Program Manager";
            let subcourse = data.participant.imci_sub_type || data.course.director_imci_sub_type;
            const canvas = await generateCertificatePdf(data.course, data.participant, managerName, subcourse, lang, facilitators, federalCoordinators);
            if (canvas) {
                const doc = new jsPDF('landscape', 'mm', 'a4');
                doc.addImage(canvas.toDataURL('image/jpeg', 1.0), 'JPEG', 0, 0, 297, 210);
                await saveAndOpenPdf(doc, `Certificate_${data.participant.name.replace(/\s+/g, '_')}_${lang}.pdf`);
            }
        } catch(e) { notify(t('certificates.public.download_failed', 'Download failed: {{error}}', { error: e.message })); }
        finally { setDownloading(false); }
    };

    if (loading) return <div className="flex justify-center p-10"><Spinner /></div>;
    if (error) return <EmptyState message={error} />;

    return (
        <div className="max-w-md mx-auto mt-10 p-8 bg-white rounded-2xl shadow-xl text-center border border-gray-100">
            <div className="mx-auto flex items-center justify-center h-20 w-20 rounded-full bg-sky-100 mb-6 shadow-inner">
                <Award className="h-10 w-10 text-sky-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-800 mb-2">{t('certificates.public.download_certificate', 'Download Certificate')}</h2>
            <p className="text-gray-500 mb-6 text-sm">{t('certificates.public.participant', 'Participant:')}</p>
            <h3 className="text-xl font-bold text-sky-700 mb-8">{data.participant.name}</h3>
            <div className="flex flex-col gap-3">
                {certificateApprovalState(data.participant, data.course, 'en').state === 'approved' && (
                    <Button onClick={() => handleDownload('en')} disabled={downloading} className="w-full justify-center shadow-md">
                        {downloading ? <Spinner size="sm" /> : t('certificates.public.download_en', 'Download (English)')}
                    </Button>
                )}
                {certificateApprovalState(data.participant, data.course, 'ar').state === 'approved' && (
                    <Button onClick={() => handleDownload('ar')} disabled={downloading} variant="secondary" className="w-full justify-center">
                        {downloading ? <Spinner size="sm" /> : t('certificates.public.download_ar', 'Download (Arabic - عربي)')}
                    </Button>
                )}
            </div>
        </div>
    );
}

export function PublicCourseCertificatesView({ courseId }) {
    const { t } = useTranslation();
    const { facilitators, federalCoordinators, fetchFacilitators, fetchFederalCoordinators } = useDataCache();
    useEffect(() => { fetchFacilitators(); fetchFederalCoordinators(); }, []);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [downloadingId, setDownloadingId] = useState(null);

    useEffect(() => {
        const load = async () => {
            try {
                const c = await getCourseById(courseId, 'server');
                if (!c) throw new Error(i18n.t('certificates.public.course_not_found', 'Course not found.'));
                if (!c.isCertificateApproved) throw new Error(i18n.t('certificates.public.not_approved', 'Certificates for this course are not yet approved or have been revoked.'));
                const parts = await listAllParticipantsForCourse(courseId, { source: 'server' });
                // Anyone altered since approval is listed but not downloadable:
                // removing them from the page entirely would look like a lost
                // record to the person looking for their own name.
                const activeParts = parts.filter(p => !p.isDeleted && certificateApprovedFor(c, certificateSubCourseOf(c, p))).map(p => ({
                    ...p,
                    awaitingReapproval: certificateApprovalState(p, c).state === 'stale',
                }));
                setData({ course: c, participants: activeParts });
            } catch(e) { setError(e.message); }
            finally { setLoading(false); }
        };
        load();
    }, [courseId]);

    const handleDownload = async (p, lang) => {
        if (p.awaitingReapproval) {
            notify(t('certificates.public.awaiting_toast', 'This certificate is waiting to be approved again and cannot be downloaded yet.'));
            return;
        }
        if (certificateApprovalState(p, data.course, lang).state !== 'approved') {
            notify(t('certificates.public.lang_not_approved', 'This certificate is not approved in this language yet.'));
            return;
        }
        setDownloadingId(p.id);
        try {
            const managerName = data.course.approvedByManagerName || "Federal Program Manager";
            let subcourse = p.imci_sub_type || data.course.director_imci_sub_type;
            const canvas = await generateCertificatePdf(data.course, p, managerName, subcourse, lang, facilitators, federalCoordinators);
            if (canvas) {
                const doc = new jsPDF('landscape', 'mm', 'a4');
                doc.addImage(canvas.toDataURL('image/jpeg', 1.0), 'JPEG', 0, 0, 297, 210);
                await saveAndOpenPdf(doc, `Certificate_${p.name.replace(/\s+/g, '_')}_${lang}.pdf`);
            }
        } catch(e) { notify(t('certificates.public.download_failed', 'Download failed: {{error}}', { error: e.message })); }
        finally { setDownloadingId(null); }
    };

    if (loading) return <div className="flex justify-center p-10"><Spinner /></div>;
    if (error) return <EmptyState message={error} />;

    return (
        <Card className="p-4 sm:p-6">
            <PageHeader title={t('certificates.public.course_certificates', 'Course Certificates')} subtitle={`${data.course.course_type} - ${courseLocationText(data.course, ' / ')}`} />
            
            <div className="bg-sky-50 text-sky-800 p-4 rounded-lg text-sm border border-sky-100 mb-6 flex items-start">
                <Award className="w-5 h-5 mr-3 shrink-0" />
                <p>{t('certificates.public.welcome', 'Welcome. You can download certificates for any active participant from this course using the buttons below.')}</p>
            </div>

            <div className="hidden sm:block overflow-x-auto rounded-lg border border-gray-200 shadow-sm">
                <Table headers={[t('certificates.public.th_name', 'Participant Name'), t('certificates.public.th_job', 'Job Title'), t('certificates.public.th_action', 'Download Action')]}>
                    {data.participants.map(p => (
                        <tr key={p.id} className="hover:bg-sky-50/50 transition-colors">
                            <td className="p-4 font-bold text-gray-800">{p.name}</td>
                            <td className="p-4 text-gray-600 font-medium">{p.job_title}</td>
                            <td className="p-4 text-right">
                                {p.awaitingReapproval ? (
                                    <span className="text-xs font-semibold text-amber-700">{t('certificates.public.awaiting', 'Awaiting re-approval')}</span>
                                ) : (
                                    <div className="flex justify-end gap-2">
                                        <Button size="sm" onClick={() => handleDownload(p, 'en')} disabled={!!downloadingId || certificateApprovalState(p, data.course, 'en').state !== 'approved'}>
                                            {downloadingId === p.id ? <Spinner size="sm" /> : t('certificates.public.english', 'English')}
                                        </Button>
                                        <Button size="sm" variant="secondary" onClick={() => handleDownload(p, 'ar')} disabled={!!downloadingId || certificateApprovalState(p, data.course, 'ar').state !== 'approved'}>
                                            {downloadingId === p.id ? <Spinner size="sm" /> : 'عربي'}
                                        </Button>
                                    </div>
                                )}
                            </td>
                        </tr>
                    ))}
                </Table>
            </div>

            {/* A phone gets a card each: the three-column table put the download
                buttons off the right-hand edge, and this page is opened on a
                phone more often than anywhere else. */}
            <div className="grid gap-3 sm:hidden">
                {data.participants.map(p => (
                    <div key={p.id} className="rounded-lg border border-gray-200 shadow-sm p-3 bg-white">
                        <div className="font-bold text-gray-800 break-words">{p.name}</div>
                        <div className="text-xs text-gray-500 mb-2 break-words">{p.job_title}</div>
                        {p.awaitingReapproval ? (
                            <div className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                                {t('certificates.public.awaiting_long', 'Awaiting re-approval — the details on this certificate changed after the course was approved.')}
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 gap-2">
                                <Button onClick={() => handleDownload(p, 'en')} disabled={!!downloadingId || certificateApprovalState(p, data.course, 'en').state !== 'approved'} className="w-full justify-center">
                                    {downloadingId === p.id ? <Spinner size="sm" /> : t('certificates.public.english', 'English')}
                                </Button>
                                <Button variant="secondary" onClick={() => handleDownload(p, 'ar')} disabled={!!downloadingId || certificateApprovalState(p, data.course, 'ar').state !== 'approved'} className="w-full justify-center">
                                    {downloadingId === p.id ? <Spinner size="sm" /> : 'عربي'}
                                </Button>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </Card>
    );
}

// -----------------------------------------------------------------------------
// APPROVAL DIALOG: signatory preview row
// -----------------------------------------------------------------------------

// "Approved: English and Arabic (all sub-courses)" — one line per scope.
const describeApprovalScopes = (course, t) => {
    if (!course?.isCertificateApproved) return '';
    const langName = (l) => (l === 'ar' ? t('certificates.approvals.lang_ar', 'Arabic') : t('certificates.approvals.lang_en', 'English'));
    const scopes = course.certificateApprovalScopes && typeof course.certificateApprovalScopes === 'object'
        ? course.certificateApprovalScopes
        : { [ALL_SUB_COURSES]: CERT_LANGUAGES };
    const parts = Object.entries(scopes)
        .filter(([, langs]) => Array.isArray(langs) && langs.length)
        .map(([sub, langs]) => {
            const where = sub === ALL_SUB_COURSES
                ? t('certificates.approvals.all_subs', 'all sub-courses')
                : (sub || t('certificates.approvals.no_sub', 'no sub-course'));
            return `${CERT_LANGUAGES.filter(l => langs.includes(l)).map(langName).join(' + ')} (${where})`;
        });
    return parts.length ? t('certificates.approvals.approved_scope', 'Approved: {{list}}', { list: parts.join('; ') }) : '';
};

const ApprovalSignatoryRow = ({ position, roleEn, roleAr, nameEn, nameAr, isCustom, isHidden }) => {
    const { t } = useTranslation();
    return (
    <div className={`p-3 rounded-lg border ${isHidden ? 'bg-gray-100 border-gray-200 opacity-70' : 'bg-white border-gray-200'}`}>
        <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{position}</span>
            {isCustom && !isHidden && (
                <span className="text-[9px] font-bold uppercase tracking-wider bg-sky-100 text-sky-700 px-1.5 py-0.5 rounded">{t('certificates.signatory.customized', 'Customized')}</span>
            )}
            {isHidden && (
                <span className="text-[9px] font-bold uppercase tracking-wider bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded">{t('certificates.signatory.hidden', 'Hidden')}</span>
            )}
        </div>
        {isHidden ? (
            <p className="text-sm text-gray-500 italic">{t('certificates.signatory.not_printed', 'Not printed on this certificate.')}</p>
        ) : (
            <>
                <p className="text-sm font-bold text-gray-900">{nameEn || <span className="text-red-600 font-medium">{t('certificates.signatory.missing', 'Missing')}</span>}</p>
                <p className="text-xs text-gray-500">{roleEn}</p>
                <p className="text-sm font-bold text-gray-900 mt-2 text-right" dir="rtl">{nameAr || <span className="text-red-600 font-medium">غير محدد</span>}</p>
                <p className="text-xs text-gray-500 text-right" dir="rtl">{roleAr}</p>
            </>
        )}
    </div>
    );
};

// -----------------------------------------------------------------------------
// TEMPLATES PANEL — general template + one template per course type
// -----------------------------------------------------------------------------

const templateSummary = (tpl, t) => {
    const cfg = tpl?.config || {};
    const n = Object.keys(cfg).filter(k => k !== 'extraLogoIds').length;
    const logos = getExtraLogoIds(cfg).length;
    if (!tpl) return t('certificates.templates.not_set', 'Not set — built-in layout');
    const settings = n === 1 ? t('certificates.templates.one_setting', '{{count}} setting', { count: n }) : t('certificates.templates.n_settings', '{{count}} settings', { count: n });
    const extra = logos === 1 ? t('certificates.templates.one_extra_logo', '{{count}} extra logo', { count: logos }) : t('certificates.templates.n_extra_logos', '{{count}} extra logos', { count: logos });
    return `${settings}${logos ? ` · ${extra}` : ''}`;
};

const CertificateTemplatesPanel = ({ templateDocs, courseTypes, activeType = null, canEdit, onEdit, onClear, busy, allCourses = [] }) => {
    const { t } = useTranslation();
    const [newType, setNewType] = useState('');
    const [expandedTypes, setExpandedTypes] = useState({});
    const [newSubCourse, setNewSubCourse] = useState({});
    const subCoursesOf = useSubCourses();
    const general = templateDocs[GENERAL_TEMPLATE_ID];

    const getSubCoursesForType = (type) => {
        const set = new Set(subCoursesOf(type));
        (allCourses || []).forEach(c => {
            if (c.course_type === type) {
                if (c.director_imci_sub_type) set.add(c.director_imci_sub_type);
                if (Array.isArray(c.facilitatorAssignments)) {
                    c.facilitatorAssignments.forEach(a => { if (a?.imci_sub_type) set.add(a.imci_sub_type); });
                }
            }
        });
        Object.values(templateDocs || {}).forEach(doc => {
            if (doc?.scope === 'subCourse' && doc?.courseType === type && doc?.subCourse) {
                set.add(doc.subCourse);
            }
        });
        return Array.from(set).filter(Boolean).sort();
    };

    // Inside a course package only that package's template is relevant.
    const rows = (activeType ? [activeType] : courseTypes).map(ct => ({
        type: ct,
        tpl: templateDocs[courseTypeTemplateId(ct)],
        subCourses: getSubCoursesForType(ct)
    }));

    return (
        <div className="mb-6 rounded-xl border border-violet-200 bg-violet-50/40">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-violet-200">
                <Layers className="h-4 w-4 text-violet-700" />
                <h3 className="font-bold text-gray-800 text-sm">{t('certificates.templates.title', 'Certificate templates')}</h3>
                <span className="text-[11px] text-gray-500 hidden md:inline">
                    {t('certificates.templates.layers', 'Each certificate is built from: General → Course type → Sub-course → the course’s own changes.')}
                </span>
            </div>

            <div className="p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-3 bg-white border border-gray-200 rounded-lg p-3">
                    <div className="min-w-0 flex-1">
                        <div className="font-semibold text-gray-800 text-sm">{t('certificates.templates.general_template', 'General template')}</div>
                        <div className="text-[11px] text-gray-500">{templateSummary(general, t)} · {t('certificates.templates.used_by_every', 'used by every course')}</div>
                    </div>
                    {canEdit && (
                        <div className="flex gap-2">
                            <Button size="sm" variant="primary" className="text-xs" disabled={busy} onClick={() => onEdit({ kind: 'general' })}>
                                {general ? t('certificates.templates.edit', 'Edit') : t('certificates.templates.set_up', 'Set up')}
                            </Button>
                            {general && (
                                <Button size="sm" variant="danger" className="text-xs" disabled={busy} onClick={() => onClear(GENERAL_TEMPLATE_ID, t('certificates.templates.the_general', 'the general template'))}>
                                    {t('certificates.common.clear', 'Clear')}
                                </Button>
                            )}
                        </div>
                    )}
                </div>

                <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 text-[11px] uppercase tracking-wider text-gray-500">
                            <tr>
                                <th className="text-left px-3 py-2 font-semibold">{t('certificates.templates.course_type', 'Course type / Sub-courses')}</th>
                                <th className="text-left px-3 py-2 font-semibold">{t('certificates.templates.template', 'Template')}</th>
                                {canEdit && <th className="px-3 py-2" />}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 && (
                                <tr><td colSpan={3} className="px-3 py-3 text-xs text-gray-500">{t('certificates.templates.no_types', 'No course types yet.')}</td></tr>
                            )}
                            {rows.map(({ type, tpl, subCourses }) => {
                                const isExpanded = !!expandedTypes[type];
                                return (
                                    <React.Fragment key={type}>
                                        <tr className="border-t border-gray-100 hover:bg-gray-50/50">
                                            <td className="px-3 py-2 font-medium text-gray-800">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    {subCourses.length > 0 ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedTypes(prev => ({ ...prev, [type]: !prev[type] }))}
                                                            className="p-0.5 rounded hover:bg-violet-100 text-violet-700 transition-colors"
                                                            title={isExpanded ? t('certificates.templates.collapse_subcourses', 'Collapse sub-courses') : t('certificates.templates.expand_subcourses', 'Expand sub-courses')}
                                                        >
                                                            {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                                        </button>
                                                    ) : <span className="w-4" />}
                                                    <span className="font-semibold text-gray-900">{type}</span>
                                                    <span className="text-[10px] text-gray-500 bg-gray-100 border border-gray-200 px-1.5 py-0.5 rounded font-normal">
                                                        {t('certificates.templates.all_type_badge', 'All sub-courses')}
                                                    </span>
                                                    {subCourses.length > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedTypes(prev => ({ ...prev, [type]: !prev[type] }))}
                                                            className="text-[11px] text-violet-600 hover:underline cursor-pointer"
                                                        >
                                                            ({subCourses.length} {t('certificates.templates.subcourses_count', 'sub-courses')})
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 text-xs">
                                                {tpl
                                                    ? <span className="text-violet-700 font-semibold">{templateSummary(tpl, t)}</span>
                                                    : <span className="text-gray-400">{t('certificates.templates.uses_general', 'Uses general template')}</span>}
                                            </td>
                                            {canEdit && (
                                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                                    <Button size="sm" variant="secondary" className="text-xs mr-1" disabled={busy} onClick={() => onEdit({ kind: 'courseType', courseType: type })}>
                                                        {tpl ? t('certificates.templates.edit', 'Edit') : t('certificates.templates.create', 'Create')}
                                                    </Button>
                                                    {tpl && (
                                                        <Button size="sm" variant="danger" className="text-xs" disabled={busy} onClick={() => onClear(courseTypeTemplateId(type), t('certificates.templates.the_type', 'the {{type}} template', { type }))}>
                                                            {t('certificates.common.clear', 'Clear')}
                                                        </Button>
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                        {isExpanded && subCourses.map(sub => {
                                            const subTpl = templateDocs[subCourseTemplateId(type, sub)];
                                            return (
                                                <tr key={`${type}__${sub}`} className="border-t border-gray-100 bg-violet-50/20">
                                                    <td className="px-3 py-2 pl-8">
                                                        <div className="flex items-center gap-1.5 text-xs text-gray-700 font-medium">
                                                            <span className="text-violet-400 font-mono">↳</span>
                                                            <span>{subCourseLabel(sub, type)}</span>
                                                            <span className="text-[9px] text-indigo-700 bg-indigo-50 border border-indigo-200 px-1 py-0.5 rounded font-semibold uppercase">
                                                                {t('certificates.templates.sub_badge', 'Sub-course')}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2 text-xs">
                                                        {subTpl ? (
                                                            <span className="text-indigo-700 font-semibold">{templateSummary(subTpl, t)}</span>
                                                        ) : (
                                                            <span className="text-gray-400 italic">
                                                                {tpl ? t('certificates.templates.uses_type', 'Uses {{type}} template', { type }) : t('certificates.templates.uses_general', 'Uses general template')}
                                                            </span>
                                                        )}
                                                    </td>
                                                    {canEdit && (
                                                        <td className="px-3 py-2 text-right whitespace-nowrap">
                                                            <Button
                                                                size="sm"
                                                                variant="secondary"
                                                                className="text-xs mr-1"
                                                                disabled={busy}
                                                                onClick={() => onEdit({ kind: 'subCourse', courseType: type, subCourse: sub })}
                                                            >
                                                                {subTpl ? t('certificates.templates.edit', 'Edit') : t('certificates.templates.customize', 'Customize')}
                                                            </Button>
                                                            {subTpl && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="danger"
                                                                    className="text-xs"
                                                                    disabled={busy}
                                                                    onClick={() => onClear(subCourseTemplateId(type, sub), t('certificates.templates.the_sub', 'the {{sub}} template', { sub: subCourseLabel(sub, type) }))}
                                                                >
                                                                    {t('certificates.common.clear', 'Clear')}
                                                                </Button>
                                                            )}
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                        {isExpanded && canEdit && (
                                            <tr className="border-t border-gray-100 bg-violet-50/10">
                                                <td colSpan={3} className="px-3 py-2 pl-8">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="text-xs text-gray-500">{t('certificates.templates.add_sub_template', 'Add sub-course template:')}</span>
                                                        <input
                                                            type="text"
                                                            value={newSubCourse[type] || ''}
                                                            onChange={e => setNewSubCourse(prev => ({ ...prev, [type]: e.target.value }))}
                                                            placeholder={t('certificates.templates.sub_ph', 'Sub-course name, e.g. IMCI in service 6 days')}
                                                            className="border border-gray-300 rounded px-2 py-1 text-xs bg-white min-w-[200px]"
                                                        />
                                                        <Button
                                                            size="sm"
                                                            variant="secondary"
                                                            className="text-xs"
                                                            disabled={busy || !newSubCourse[type]?.trim()}
                                                            onClick={() => {
                                                                const val = newSubCourse[type]?.trim();
                                                                if (!val) return;
                                                                setNewSubCourse(prev => ({ ...prev, [type]: '' }));
                                                                onEdit({ kind: 'subCourse', courseType: type, subCourse: val });
                                                            }}
                                                        >
                                                            <Plus className="inline h-3 w-3 mr-1" />{t('certificates.templates.create', 'Create')}
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {canEdit && !activeType && (
                    <div className="flex flex-wrap items-end gap-2">
                        <FormGroup label={t('certificates.templates.another_type', 'Template for another course type')}>
                            <Input value={newType} onChange={e => setNewType(e.target.value)} placeholder={t('certificates.templates.type_ph', 'Course type exactly as stored, e.g. ETAT')} />
                        </FormGroup>
                        <Button
                            size="sm"
                            variant="secondary"
                            className="text-xs mb-1"
                            disabled={busy || !newType.trim()}
                            onClick={() => { onEdit({ kind: 'courseType', courseType: newType.trim() }); setNewType(''); }}
                        >
                            <Plus className="inline h-3 w-3 mr-1" />{t('certificates.templates.create', 'Create')}
                        </Button>
                    </div>
                )}
                {!canEdit && (
                    <p className="text-[11px] text-gray-500">{t('certificates.templates.only_fpm', 'Only the Federal Program Manager can change shared templates.')}</p>
                )}
            </div>
        </div>
    );
};

// -----------------------------------------------------------------------------
// SEPARATED CERTIFICATE APPROVALS VIEW
// -----------------------------------------------------------------------------
/**
 * The participants on one course whose certificate details changed after it was
 * signed off, and the manager's chance to sign them again.
 *
 * Participants are loaded when this opens rather than with the course list: the
 * approvals screen shows every course in the programme, and reading every
 * participant of every one of them to find the handful that changed would cost
 * thousands of reads to render a table.
 */
const CertificateChangesModal = ({ course, managerName, onClose, onDone, setToast }) => {
    const { t } = useTranslation();
    const [state, setState] = React.useState({ loading: true, error: '', stale: [] });
    const [busyId, setBusyId] = React.useState(null);

    const load = React.useCallback(async () => {
        setState((s) => ({ ...s, loading: true, error: '' }));
        try {
            const parts = await listAllParticipantsForCourse(course.id, { source: 'server' });
            setState({ loading: false, error: '', stale: staleCertificateParticipants(parts, course) });
        } catch (err) {
            setState({ loading: false, error: err.message || i18n.t('certificates.changes.read_failed', 'The participants could not be read.'), stale: [] });
        }
    }, [course]);

    React.useEffect(() => { load(); }, [load]);

    const approveOne = async (p) => {
        setBusyId(p.id);
        try {
            await approveParticipantCertificate(p, course, managerName);
            setState((s) => ({ ...s, stale: s.stale.filter((x) => x.id !== p.id) }));
            setToast({ show: true, message: t('certificates.changes.one_approved', "{{name}}'s certificate approved.", { name: p.name }), type: 'success' });
            onDone?.();
        } catch (err) {
            setToast({ show: true, message: err.message, type: 'error' });
        } finally { setBusyId(null); }
    };

    const approveAll = async () => {
        if (!await confirmDialog(
            t('certificates.changes.confirm_all', "Approve all {{count}} changed certificate(s) for this course?\n\nYou are signing the details as they now stand.", { count: state.stale.length })
        )) return;
        setBusyId('all');
        try {
            await recordCertificateApprovals(course, state.stale, managerName);
            setToast({ show: true, message: t('certificates.changes.n_approved', '{{count}} certificate(s) approved.', { count: state.stale.length }), type: 'success' });
            setState((s) => ({ ...s, stale: [] }));
            onDone?.();
        } catch (err) {
            setToast({ show: true, message: err.message, type: 'error' });
        } finally { setBusyId(null); }
    };

    return (
        <Modal isOpen onClose={onClose} title={t('certificates.changes.title', 'Changes since approval')} size="lg">
            <CardBody className="p-4 sm:p-6 space-y-4">
                <p className="text-sm text-slate-600">
                    {t('certificates.changes.intro', 'A certificate prints the participant’s name and sub-course. Where either has changed since this course was approved, the certificate is held back until it is approved again — only for that participant.')}
                </p>

                {state.loading && <div className="flex justify-center p-6"><Spinner /></div>}

                {!!state.error && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-800">{state.error}</div>
                )}

                {!state.loading && !state.error && state.stale.length === 0 && (
                    <div className="p-4 bg-green-50 border border-green-200 rounded text-sm text-green-800 flex items-center gap-2">
                        <CheckCircle size={16} className="shrink-0" />
                        {t('certificates.changes.nothing', 'Nothing has changed since this course was approved.')}
                    </div>
                )}

                {state.stale.map((p) => {
                    const info = certificateApprovalState(p, course);
                    const now = certificateSubCourseOf(course, p) || '—';
                    return (
                        <div key={p.id} className="border border-amber-300 bg-amber-50/60 rounded-lg p-3 space-y-2">
                            <div className="font-bold text-slate-800 break-words">{p.name}</div>

                            <div className="text-xs space-y-1">
                                {info.changed.includes('name') && (
                                    <div className="flex flex-col sm:flex-row sm:gap-2">
                                        <span className="font-semibold text-slate-500 w-24 shrink-0">{t('certificates.changes.name', 'Name')}</span>
                                        <span className="break-words">
                                            <span className="line-through text-slate-500">{info.signedName || '—'}</span>
                                            {' → '}
                                            <strong className="text-slate-900">{p.name}</strong>
                                        </span>
                                    </div>
                                )}
                                {info.changed.includes('subCourse') && (
                                    <div className="flex flex-col sm:flex-row sm:gap-2">
                                        <span className="font-semibold text-slate-500 w-24 shrink-0">{t('certificates.changes.sub_course', 'Sub-course')}</span>
                                        <span className="break-words">
                                            <span className="line-through text-slate-500">{info.signedSubCourse || '—'}</span>
                                            {' → '}
                                            <strong className="text-slate-900">{now}</strong>
                                        </span>
                                    </div>
                                )}
                            </div>

                            <Button
                                variant="success"
                                onClick={() => approveOne(p)}
                                disabled={!!busyId}
                                className="w-full sm:w-auto justify-center text-xs"
                            >
                                {busyId === p.id ? <Spinner size="sm" /> : t('certificates.changes.approve_one', 'Approve this certificate')}
                            </Button>
                        </div>
                    );
                })}
            </CardBody>
            <CardFooter className="flex flex-col sm:flex-row sm:justify-end gap-2">
                <Button variant="secondary" onClick={onClose} disabled={!!busyId} className="w-full sm:w-auto justify-center">{t('certificates.changes.close', 'Close')}</Button>
                {state.stale.length > 1 && (
                    <Button variant="success" onClick={approveAll} disabled={!!busyId} className="w-full sm:w-auto justify-center">
                        {busyId === 'all' ? <Spinner size="sm" /> : t('certificates.changes.approve_all', 'Approve all {{count}}', { count: state.stale.length })}
                    </Button>
                )}
            </CardFooter>
        </Modal>
    );
};

// Who may do what here comes from the person's permissions (Admin > Manage
// Role Permissions), never from their role name:
//   canApproveCertificates  approve and revoke, sign as programme manager,
//                           upload the programme stamp, and edit the shared
//                           templates (General / course type / sub-course).
// Seeing the page and customising a course's own certificate is
// canManageCertificates, checked by the page that opens this view.
export const CertificateApprovalsView = ({ allCourses: everyCourse, setToast, canApproveCertificates = false, singleCourseMode = false, courseType = null }) => {
    const { t } = useTranslation();
    // Inside a course package, only that package's courses are listed.
    const allCourses = React.useMemo(
        () => (courseType ? everyCourse.filter(c => c.course_type === courseType) : everyCourse),
        [everyCourse, courseType]
    );
    const [openId, setOpenId] = React.useState(singleCourseMode ? (everyCourse[0]?.id || null) : null);
    const { fetchCourses } = useDataCache(); 
    const [managerName, setManagerName] = React.useState('');
    const [loadingApprovals, setLoadingApprovals] = React.useState(false);
    const [isProcessing, setIsProcessing] = React.useState(false);

    const [localCourseUpdates, setLocalCourseUpdates] = React.useState({});

    const fileInputRef = React.useRef(null);
    const [uploadContext, setUploadContext] = React.useState({ course: null, assetType: null });
    const [courseToApprove, setCourseToApprove] = React.useState(null);
    // { scope: {kind, courseType}, course, initialConfig } — null when closed.
    const [designTarget, setDesignTarget] = React.useState(null);
    const [templateDocs, setTemplateDocs] = React.useState({});
    const [templatesBusy, setTemplatesBusy] = React.useState(false);
    const [courseToPreview, setCourseToPreview] = React.useState(null);
    // The course whose post-approval changes are being reviewed.
    const [courseToReview, setCourseToReview] = React.useState(null);
    // What the approval dialog will approve: languages, and either every
    // sub-course ('*') or the ones ticked.
    const [approveLangs, setApproveLangs] = React.useState([...CERT_LANGUAGES]);
    const [approveAllSubs, setApproveAllSubs] = React.useState(true);
    const [approveSubs, setApproveSubs] = React.useState([]);
    // The course's sub-courses with their participant counts, read when the dialog opens.
    const [approveSubList, setApproveSubList] = React.useState([]);
    const [approveParticipants, setApproveParticipants] = React.useState(null);

    const openApprove = (c) => {
        setCourseToApprove(c);
        // Start from what is NOT approved yet, so "Approve" adds the missing part.
        const missing = CERT_LANGUAGES.filter(l => !c.isCertificateApproved || !(c.certificateApprovalScopes?.[ALL_SUB_COURSES] || (c.certificateApprovalScopes ? [] : CERT_LANGUAGES)).includes(l));
        setApproveLangs(missing.length ? missing : [...CERT_LANGUAGES]);
        setApproveAllSubs(true);
        setApproveSubs([]);
        setApproveSubList([]);
        setApproveParticipants(null);
    };

    React.useEffect(() => {
        if (!courseToApprove?.id) return;
        let alive = true;
        (async () => {
            try {
                const parts = (await listAllParticipantsForCourse(courseToApprove.id, { source: navigator.onLine ? 'default' : 'cache' })) || [];
                const live = parts.filter(p => !p.isDeleted);
                const counts = new Map();
                live.forEach(p => {
                    const sub = (certificateSubCourseOf(courseToApprove, p) || NO_SUB_COURSE).trim();
                    counts.set(sub, (counts.get(sub) || 0) + 1);
                });
                if (alive) {
                    setApproveParticipants(live);
                    setApproveSubList([...counts.entries()].map(([name, count]) => ({ name, count }))
                        .sort((a, b) => a.name.localeCompare(b.name)));
                }
            } catch (err) {
                console.warn('[Certificate] Could not list the sub-courses for approval.', err);
                if (alive) setApproveParticipants([]);
            }
        })();
        return () => { alive = false; };
    }, [courseToApprove?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const reloadTemplates = React.useCallback(async () => {
        try {
            const snap = await getDocs(collection(db, CERT_TEMPLATES_COLLECTION));
            const map = {};
            snap.forEach(d => { map[d.id] = d.data(); });
            setTemplateDocs(map);
            invalidateCertificateTemplateCache();
        } catch (err) {
            console.warn('[Certificate] Could not load templates.', err);
        }
    }, []);

    React.useEffect(() => { reloadTemplates(); }, [reloadTemplates]);

    // The course as it will actually print: templates layered under its own changes.
    const effective = React.useCallback((c) => layerCourseWithTemplates(c, templateDocs), [templateDocs]);

    const openCourseDesigner = (c) => setDesignTarget({ scope: { kind: 'course' }, course: c, initialConfig: null });
    const openTemplateDesigner = (scope) => {
        const id = scope.kind === 'general'
            ? GENERAL_TEMPLATE_ID
            : scope.kind === 'subCourse'
                ? subCourseTemplateId(scope.courseType, scope.subCourse)
                : courseTypeTemplateId(scope.courseType);
        setDesignTarget({
            scope,
            course: buildTemplateSampleCourse(
                (scope.kind === 'courseType' || scope.kind === 'subCourse') ? scope.courseType : null,
                allCourses,
                scope.kind === 'subCourse' ? scope.subCourse : null
            ),
            initialConfig: templateDocs[id]?.config || {}
        });
    };

    const clearTemplate = async (id, label) => {
        if (!await confirmDialog(t('certificates.approvals.confirm_delete_template', 'Delete {{label}}? Courses that rely on it go back to the next layer down.', { label }))) return;
        setTemplatesBusy(true);
        try {
            await deleteDoc(doc(db, CERT_TEMPLATES_COLLECTION, id));
            await reloadTemplates();
            setToast({ show: true, message: t('certificates.approvals.template_cleared', 'Template cleared.'), type: 'info' });
        } catch (err) {
            setToast({ show: true, message: t('certificates.approvals.clear_failed', 'Could not clear the template: {{error}}', { error: err.message }), type: 'error' });
        } finally { setTemplatesBusy(false); }
    };

    const [filterState, setFilterState] = React.useState('All');
    const [filterLocality, setFilterLocality] = React.useState('All');
    const [filterCourseType, setFilterCourseType] = React.useState('All');
    const [filterStatus, setFilterStatus] = React.useState('All');

    const isFederalProgramManager = !!canApproveCertificates;

    const states = React.useMemo(() => ['All', ...new Set(allCourses.map(c => c.state).filter(Boolean))].sort(), [allCourses]);
    const localities = React.useMemo(() => {
        const locs = new Set();
        allCourses.forEach(c => {
            if (filterState === 'All' || c.state === filterState) if (c.locality) locs.add(c.locality);
        });
        return ['All', ...Array.from(locs).sort()];
    }, [allCourses, filterState]);
    const courseTypes = React.useMemo(() => ['All', ...new Set(allCourses.map(c => c.course_type).filter(Boolean))].sort(), [allCourses]);
    // Every type that has courses or already has a template.
    const templateCourseTypes = React.useMemo(() => {
        const set = new Set(allCourses.map(c => c.course_type).filter(Boolean));
        Object.values(templateDocs).forEach(t => { if (t?.scope === 'courseType' && t.courseType) set.add(t.courseType); });
        return [...set].sort();
    }, [allCourses, templateDocs]);

    const courses = React.useMemo(() => {
        let filtered = allCourses.map(c => ({
            ...c,
            ...(localCourseUpdates[c.id] || {})
        }));

        if (filterState !== 'All') filtered = filtered.filter(c => c.state === filterState);
        if (filterLocality !== 'All') filtered = filtered.filter(c => c.locality === filterLocality);
        if (!courseType && filterCourseType !== 'All') filtered = filtered.filter(c => c.course_type === filterCourseType);
        if (filterStatus !== 'All') {
            const isApproved = filterStatus === 'Approved';
            filtered = filtered.filter(c => !!c.isCertificateApproved === isApproved);
        }
        return filtered.sort((a, b) => new Date(b.start_date || 0) - new Date(a.start_date || 0));
    }, [allCourses, localCourseUpdates, filterState, filterLocality, filterCourseType, filterStatus, courseType]);

    // Everything the approval dialog shows, resolved through the same rules as the certificate.
    const approvalPreview = React.useMemo(() => {
        if (!courseToApprove) return null;
        return resolveCertificateSignatories(effective(courseToApprove), managerName);
    }, [courseToApprove, managerName, effective]);

    const loadData = async () => {
        setLoadingApprovals(true);
        try {
            await fetchCourses(true);
            const coords = await listFederalCoordinators({ source: 'cache' });
            const manager = coords.find(c => c.role === 'مدير البرنامج' || c.role === 'Federal Program Manager');
            if (manager) setManagerName(manager.name);
        } catch (err) {
            setToast({ show: true, message: t('certificates.approvals.load_error', 'Error loading approval data'), type: 'error' });
        } finally {
            setLoadingApprovals(false);
        }
    };

    React.useEffect(() => { loadData(); }, []);

    const executeApprove = async () => {
        if (!courseToApprove || !isFederalProgramManager) return;
        const subsToApprove = approveAllSubs ? [ALL_SUB_COURSES] : approveSubs;
        if (!approveLangs.length || !subsToApprove.length) {
            setToast({ show: true, type: 'error', message: t('certificates.approvals.pick_scope', 'Choose at least one language and one sub-course to approve.') });
            return;
        }
        setIsProcessing(true);
        try {
            const certificateApprovalScopes = mergeCertificateApprovalScopes(courseToApprove, subsToApprove, approveLangs);
            const sig = resolveCertificateSignatories(effective(courseToApprove), managerName);

            // Persist the names that will actually be printed, so approval records
            // and generated certificates never disagree.
            const approvedManager = courseToApprove.approvedByManagerName || courseToApprove.program_manager || sig.managerEn || managerName || '';
            const approvedDirector = certificateDirectorName(courseToApprove) || sig.directorEn || '';

            const approvalPayload = {
                isCertificateApproved: true,
                certificateApprovalScopes,
                approvedByManagerName: approvedManager,
                approvedDirectorName: approvedDirector,
                approvedDirectorId: courseToApprove.directorId || null,
                approvedThirdPartyName: sig.thirdPartyEnabled ? sig.thirdPartyEn : '',
                approvedThirdPartyRole: sig.thirdPartyEnabled ? sig.thirdPartyRoleEn : '',
                approvedThirdPartySignatureUrl: sig.thirdPartyEnabled ? sig.thirdPartySignatureUrl : '',
                approvedFourthPartyName: sig.fourthPartyEnabled ? sig.fourthPartyEn : '',
                approvedFourthPartyRole: sig.fourthPartyEnabled ? sig.fourthPartyRoleEn : '',
                approvedFourthPartySignatureUrl: sig.fourthPartyEnabled ? sig.fourthPartySignatureUrl : ''
            };

            setLocalCourseUpdates(prev => ({
                ...prev,
                [courseToApprove.id]: {
                    ...(prev[courseToApprove.id] || {}),
                    ...approvalPayload,
                    certificateApprovedAt: new Date()
                }
            }));

            const courseRef = doc(db, 'courses', courseToApprove.id);
            await updateDoc(courseRef, {
                ...approvalPayload,
                certificateApprovedAt: serverTimestamp(),
                lastUpdatedAt: serverTimestamp() // FORCE TIMESTAMP UPDATE
            });
            
            // Record what was approved, participant by participant. Until this
            // existed the course flag said "approved" and nothing said approved
            // as WHAT, so a name corrected afterwards printed under a signature
            // nobody had given for it.
            let signedCount = 0;
            try {
                const approvedCourse = { ...courseToApprove, ...approvalPayload };
                const parts = await listAllParticipantsForCourse(courseToApprove.id, { source: 'server' });
                // Only the sub-courses approved this time get a fresh record of
                // what was signed; the others are left as they were.
                const inScope = (parts || []).filter(p => approveAllSubs
                    || approveSubs.some(s => s.trim().toLowerCase() === (certificateSubCourseOf(approvedCourse, p) || NO_SUB_COURSE).trim().toLowerCase()));
                signedCount = await recordCertificateApprovals(approvedCourse, inScope, managerName);
            } catch (err) {
                // The course is approved either way — say plainly that the
                // per-participant record did not get written, because without
                // it a later alteration will go unnoticed.
                console.warn('[Certificate] Could not record what was approved.', err);
                setToast({
                    show: true,
                    type: 'info',
                    message: t('certificates.approvals.partial_approve', 'Approved, but the per-participant record failed to save. Approve again to enable change tracking.')
                });
                await fetchCourses(true);
                setCourseToApprove(null);
                return;
            }

            setToast({
                show: true,
                message: signedCount === 1
                    ? t('certificates.approvals.approved_one', 'Certificates approved for {{count}} participant.', { count: signedCount })
                    : t('certificates.approvals.approved_n', 'Certificates approved for {{count}} participants.', { count: signedCount }),
                type: 'success'
            });
            await fetchCourses(true); 
            setCourseToApprove(null);
        } catch (err) {
            setToast({ show: true, message: t('certificates.approvals.error', 'Error: {{error}}', { error: err.message }), type: 'error' });
        } finally { setIsProcessing(false); }
    };

    const handleUnapprove = async (course) => {
        if (!isFederalProgramManager) return;
        if (await confirmDialog(
            t('certificates.approvals.confirm_revoke', "Revoke approval for {{type}}?\n\nThis also ERASES every stored signature and stamp image for this course. They will have to be uploaded again before certificates can be re-approved.", { type: course.course_type })
        )) {
            setIsProcessing(true);
            try {
                const cleared = { isCertificateApproved: false };
                SIGNATURE_FIELDS.courseLevel.forEach(f => { cleared[f] = null; });

                setLocalCourseUpdates(prev => ({
                    ...prev,
                    [course.id]: { ...(prev[course.id] || {}), ...cleared }
                }));

                await unapproveCourseCertificates(course.id);

                // Forget what was signed too. A snapshot left behind would be
                // compared against the NEXT approval, so a name changed in
                // between would never show up as needing one.
                try {
                    await clearCertificateApprovals(course.id);
                } catch (err) {
                    console.warn('[Certificate] Could not clear the approval records.', err);
                }

                // "Destamped" has to mean the images are gone, not merely unused.
                // unapproveCourseCertificates only clears the manager signature, so
                // wipe the remaining signature/stamp fields — including the two held
                // inside customCertificate — in the same operation.
                const purge = { lastUpdatedAt: serverTimestamp() };
                SIGNATURE_FIELDS.courseLevel.forEach(f => { purge[f] = null; });
                SIGNATURE_FIELDS.customLevel.forEach(f => { purge[`customCertificate.${f}`] = deleteField(); });
                await updateDoc(doc(db, 'courses', course.id), purge);

                setToast({ show: true, message: t('certificates.approvals.revoked', 'Approval revoked and signatures erased.'), type: 'info' });
                await fetchCourses(true); 
            } catch (err) { setToast({ show: true, message: err.message, type: 'error' }); } 
            finally { setIsProcessing(false); }
        }
    };

    const triggerUpload = (course, assetType) => {
        setUploadContext({ course, assetType });
        if (fileInputRef.current) fileInputRef.current.click();
    };

    // Delete a stored signature/stamp image. Clears the course-level field and,
    // for the third/fourth signatures, the mirrored customCertificate copy too —
    // leaving either one behind would keep the image printing.
    const removeAsset = async (course, assetType) => {
        const map = {
            managerSignature: { courseKey: 'approvedByManagerSignatureUrl' },
            directorSignature: { courseKey: 'approvedDirectorSignatureUrl' },
            stamp: { courseKey: 'approvedProgramStampUrl' },
            thirdSignature: { courseKey: 'approvedThirdPartySignatureUrl', customKey: 'thirdPartySignatureUrl' },
            fourthSignature: { courseKey: 'approvedFourthPartySignatureUrl', customKey: 'fourthPartySignatureUrl' }
        };
        const field = map[assetType];
        if (!field) return;
        if (!await confirmDialog(t('certificates.approvals.confirm_remove_image', 'Remove this stored image? It will have to be uploaded again.'))) return;

        setIsProcessing(true);
        try {
            const payload = { lastUpdatedAt: serverTimestamp(), [field.courseKey]: null };
            if (field.customKey) payload[`customCertificate.${field.customKey}`] = deleteField();
            await updateDoc(doc(db, 'courses', course.id), payload);
            setToast({ show: true, message: t('certificates.approvals.image_removed', 'Image removed.'), type: 'info' });
            await fetchCourses(true);
        } catch (err) {
            setToast({ show: true, message: err.message, type: 'error' });
        } finally { setIsProcessing(false); }
    };

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file || !uploadContext.course) return;
        const { course, assetType } = uploadContext;
        setIsProcessing(true);
        try {
            // Encoded in the browser — deliberately NOT uploaded to Storage.
            const url = await fileToSignatureDataUrl(file);
            
            const updatePayload = { lastUpdatedAt: serverTimestamp() }; 
            const sig = resolveCertificateSignatories(effective(course), managerName);
            
            if (assetType === 'managerSignature') { updatePayload.approvedByManagerSignatureUrl = url; updatePayload.approvedByManagerName = sig.managerEn || managerName; }
            else if (assetType === 'directorSignature') { updatePayload.approvedDirectorSignatureUrl = url; updatePayload.approvedDirectorName = sig.directorEn || certificateDirectorName(course); updatePayload.approvedDirectorId = course.directorId || null; }
            else if (assetType === 'stamp') { updatePayload.approvedProgramStampUrl = url; }
            else if (assetType === 'thirdSignature') {
                updatePayload.approvedThirdPartySignatureUrl = url;
                updatePayload['customCertificate.thirdPartySignatureUrl'] = url;
                if (sig.thirdPartyEn) updatePayload.approvedThirdPartyName = sig.thirdPartyEn;
                if (sig.thirdPartyRoleEn) updatePayload.approvedThirdPartyRole = sig.thirdPartyRoleEn;
            }
            else if (assetType === 'fourthSignature') {
                updatePayload.approvedFourthPartySignatureUrl = url;
                updatePayload['customCertificate.fourthPartySignatureUrl'] = url;
                if (sig.fourthPartyEn) updatePayload.approvedFourthPartyName = sig.fourthPartyEn;
                if (sig.fourthPartyRoleEn) updatePayload.approvedFourthPartyRole = sig.fourthPartyRoleEn;
            }
            
            // Would the course record still fit? Dotted keys replace a nested value.
            const projected = { ...course, customCertificate: { ...(course.customCertificate || {}) } };
            Object.entries(updatePayload).forEach(([k, v]) => {
                if (k.startsWith('customCertificate.')) projected.customCertificate[k.slice(18)] = v;
                else if (k !== 'lastUpdatedAt') projected[k] = v;
            });
            if (approxDocBytes(projected) > COURSE_DOC_SAFE_BYTES) {
                throw new Error(t('certificates.approvals.record_full', 'This course record has no room for another image. Remove an image you no longer need, or crop this one closer to the signature, then try again.'));
            }

            setLocalCourseUpdates(prev => ({
                ...prev,
                [course.id]: {
                    ...(prev[course.id] || {}),
                    ...updatePayload,
                    lastUpdatedAt: new Date() 
                }
            }));

            await updateDoc(doc(db, 'courses', course.id), updatePayload);
            setToast({ show: true, message: t('certificates.approvals.uploaded', 'Asset uploaded successfully!'), type: 'success' });
            
            await fetchCourses(true);
        } catch (err) { setToast({ show: true, message: t('certificates.approvals.upload_failed', 'Upload failed: {{error}}', { error: err.message }), type: 'error' }); } 
        finally { setIsProcessing(false); setUploadContext({ course: null, assetType: null }); fileInputRef.current.value = ""; }
    };

    // Everything each row needs, resolved once and shared by the table and the
    // cards below so the two layouts can never show different things.
    const rows = React.useMemo(() => courses.map(c => {
        const hasCustomTemplate = !!(c.customCertificate && Object.keys(c.customCertificate).length > 0);
        return {
            c,
            isApproved: c.isCertificateApproved === true,
            isFullyApproved: certificateFullyApproved(c),
            approvalSummary: describeApprovalScopes(c, t),
            canModify: c.isCertificateApproved === true
                && (!c.approvedByManagerName || c.approvedByManagerName === managerName || isFederalProgramManager),
            hasCustomTemplate,
            // Customised certificates are sealed by hand after printing, so a
            // digital stamp is both unnecessary and one more sensitive image
            // stored for no reason.
            isCustomized: hasCustomTemplate,
            // Resolved per row so the 3rd/4th signature uploads appear only on
            // the courses that actually print them.
            rowSig: resolveCertificateSignatories(effective(c), managerName),
            hasTypeTemplate: !!(c.course_type && templateDocs[courseTypeTemplateId(c.course_type)]),
            hasGeneralTemplate: !!templateDocs[GENERAL_TEMPLATE_ID],
        };
    }), [courses, managerName, isFederalProgramManager, effective, templateDocs, t]);

    const TemplateBadges = ({ row }) => (
        <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
            {row.hasCustomTemplate && <span className="text-[9px] font-bold uppercase tracking-wider text-sky-600">{t('certificates.approvals.badge_course', 'Course changes')}</span>}
            {row.hasTypeTemplate && <span className="text-[9px] font-bold uppercase tracking-wider text-violet-600">{t('certificates.approvals.badge_type', 'Type template')}</span>}
            {!row.hasTypeTemplate && row.hasGeneralTemplate && <span className="text-[9px] font-bold uppercase tracking-wider text-violet-500">{t('certificates.templates.general_template', 'General template')}</span>}
        </div>
    );

    // One course's actions, laid out either inline (the table) or as grid cells
    // that fill their width (the cards on a narrow screen).
    const RowActions = ({ row, block = false }) => {
        const { c, rowSig } = row;
        const btn = block
            ? 'w-full justify-center px-2 py-2 text-[11px] whitespace-nowrap flex items-center gap-1'
            : 'px-2 py-1 text-[10px] whitespace-nowrap flex items-center gap-1';
        const kill = block
            ? 'shrink-0 px-2 py-2 text-[11px] rounded border border-red-200 text-red-600 hover:bg-red-50'
            : 'px-1.5 py-1 text-[10px] rounded border border-red-200 text-red-600 hover:bg-red-50';
        // In the grid each cell is one action, so an upload and its remove
        // button have to travel together inside a single cell.
        const Pair = ({ children }) => (block ? <div className="flex gap-1">{children}</div> : <>{children}</>);

        const uploaded = (has) => (has ? 'bg-green-600 text-white hover:bg-green-700 border-transparent' : '');

        return (
            <>
                <Button onClick={() => openCourseDesigner(c)} disabled={isProcessing} variant="secondary" className={`${btn} border-gray-300`}>
                    <Settings size={12} /> {t('certificates.approvals.customize', 'Customize')}
                </Button>

                <Button onClick={() => setCourseToPreview(c)} disabled={isProcessing} variant="secondary" className={`${btn} border-gray-300`} title={t('certificates.approvals.see_real', 'See the real certificate')}>
                    <Eye size={12} /> {t('certificates.approvals.preview', 'Preview')}
                </Button>

                {!row.isFullyApproved && (
                    <Button onClick={() => openApprove(c)} disabled={!isFederalProgramManager || isProcessing} variant="success" className={`${btn} font-bold bg-green-600 text-white hover:bg-green-700 border-transparent`}>
                        {row.isApproved ? t('certificates.approvals.approve_more', 'Approve more') : t('certificates.approvals.approve', 'Approve')}
                    </Button>
                )}
                {row.isApproved && (
                    <Button onClick={() => handleUnapprove(c)} disabled={!isFederalProgramManager || !row.canModify || isProcessing} variant="danger" className={btn}>{t('certificates.approvals.revoke', 'Revoke')}</Button>
                )}

                {/* Only meaningful once something has been signed. */}
                {row.isApproved && (
                    <Button onClick={() => setCourseToReview(c)} disabled={isProcessing} variant="secondary" className={`${btn} border-amber-300 text-amber-800 hover:bg-amber-50`} title={t('certificates.approvals.altered_title', 'Participants altered since approval')}>
                        <RefreshCw size={12} /> {t('certificates.approvals.changes', 'Changes')}
                    </Button>
                )}

                <Pair>
                    <Button onClick={() => triggerUpload(c, 'managerSignature')} disabled={!isFederalProgramManager || isProcessing} variant={c.approvedByManagerSignatureUrl ? "success" : "secondary"} className={`${btn} ${uploaded(c.approvedByManagerSignatureUrl)} ${block ? 'flex-1' : ''}`}>
                        {c.approvedByManagerSignatureUrl ? <CheckCircle size={12} /> : <FileSignature size={12} />} {t('certificates.approvals.pm_signature', 'PM Signature')}
                    </Button>
                    {c.approvedByManagerSignatureUrl && (
                        <button type="button" title={t('certificates.approvals.remove_pm', 'Remove PM signature image')} onClick={() => removeAsset(c, 'managerSignature')} disabled={!isFederalProgramManager || isProcessing} className={kill}>&times;</button>
                    )}
                </Pair>

                <Pair>
                    <Button onClick={() => triggerUpload(c, 'directorSignature')} disabled={isProcessing} variant={certificateDirectorSignature(c) ? "success" : "secondary"} className={`${btn} ${uploaded(certificateDirectorSignature(c))} ${block ? 'flex-1' : ''}`}>
                        {certificateDirectorSignature(c) ? <CheckCircle size={12} /> : <FileSignature size={12} />} {t('certificates.approvals.dir_signature', 'Dir Signature')}
                    </Button>
                    {c.approvedDirectorSignatureUrl && (
                        <button type="button" title={t('certificates.approvals.remove_dir', 'Remove director signature image')} onClick={() => removeAsset(c, 'directorSignature')} disabled={isProcessing} className={kill}>&times;</button>
                    )}
                </Pair>

                {rowSig.thirdPartyEnabled && (
                    <Pair>
                        <Button onClick={() => triggerUpload(c, 'thirdSignature')} disabled={isProcessing} variant={rowSig.thirdPartySignatureUrl ? "success" : "secondary"} className={`${btn} ${uploaded(rowSig.thirdPartySignatureUrl)} ${block ? 'flex-1' : ''}`}>
                            {rowSig.thirdPartySignatureUrl ? <CheckCircle size={12} /> : <FileSignature size={12} />} {t('certificates.approvals.third_signature', '3rd Signature')}
                        </Button>
                        {rowSig.thirdPartySignatureUrl && (
                            <button type="button" title={t('certificates.approvals.remove_third', 'Remove third signature image')} onClick={() => removeAsset(c, 'thirdSignature')} disabled={isProcessing} className={kill}>&times;</button>
                        )}
                    </Pair>
                )}

                {rowSig.fourthPartyEnabled && (
                    <Pair>
                        <Button onClick={() => triggerUpload(c, 'fourthSignature')} disabled={isProcessing} variant={rowSig.fourthPartySignatureUrl ? "success" : "secondary"} className={`${btn} ${uploaded(rowSig.fourthPartySignatureUrl)} ${block ? 'flex-1' : ''}`}>
                            {rowSig.fourthPartySignatureUrl ? <CheckCircle size={12} /> : <FileSignature size={12} />} {t('certificates.approvals.fourth_signature', '4th Signature')}
                        </Button>
                        {rowSig.fourthPartySignatureUrl && (
                            <button type="button" title={t('certificates.approvals.remove_fourth', 'Remove fourth signature image')} onClick={() => removeAsset(c, 'fourthSignature')} disabled={isProcessing} className={kill}>&times;</button>
                        )}
                    </Pair>
                )}

                {(!row.isCustomized || c.approvedProgramStampUrl) && (
                    <Pair>
                        {!row.isCustomized && (
                            <Button onClick={() => triggerUpload(c, 'stamp')} disabled={!isFederalProgramManager || isProcessing} variant={c.approvedProgramStampUrl ? "success" : "secondary"} className={`${btn} ${uploaded(c.approvedProgramStampUrl)} ${block ? 'flex-1' : ''}`}>
                                {c.approvedProgramStampUrl ? <CheckCircle size={12} /> : <Stamp size={12} />} {t('certificates.approvals.stamp', 'Stamp')}
                            </Button>
                        )}
                        {c.approvedProgramStampUrl && (
                            <button type="button" title={t('certificates.approvals.remove_stamp', 'Remove stamp image')} onClick={() => removeAsset(c, 'stamp')} disabled={!isFederalProgramManager || isProcessing} className={kill}>&times;</button>
                        )}
                    </Pair>
                )}
            </>
        );
    };

    if (loadingApprovals && courses.length === 0) return <div className="flex justify-center p-8"><Spinner /></div>;

    return (
        <>
            <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/png, image/jpeg, image/webp" className="hidden" />

            {courseToPreview && (
                <CertificatePreviewModal
                    // A stored course: the pipeline re-reads it and applies the
                    // templates, exactly as a real download does.
                    course={courseToPreview}
                    federalProgramManagerName={managerName}
                    onClose={() => setCourseToPreview(null)}
                    note={courseToPreview.isCertificateApproved ? '' : t('certificates.approvals.not_approved_note', 'Not approved yet — participants cannot download this until it is approved.')}
                />
            )}

            {courseToReview && (
                <CertificateChangesModal
                    course={courseToReview}
                    managerName={managerName}
                    setToast={setToast}
                    onClose={() => setCourseToReview(null)}
                    onDone={() => fetchCourses(true)}
                />
            )}

            {designTarget && (
                <CertificateDesigner
                    course={designTarget.course}
                    scope={designTarget.scope}
                    initialConfig={designTarget.initialConfig}
                    federalProgramManagerName={managerName}
                    onBack={() => setDesignTarget(null)}
                    onSaveSuccess={() => {
                        setToast({ show: true, message: t('certificates.approvals.template_saved', 'Certificate template saved.'), type: 'success' });
                        reloadTemplates();
                        fetchCourses(true);
                    }}
                />
            )}


            <Modal isOpen={!!courseToApprove} onClose={() => setCourseToApprove(null)} title={t('certificates.approvals.confirm_title', 'Confirm Approval')}>
                <CardBody className="p-4 sm:p-6 space-y-4">
                    <p className="text-sm text-gray-600">{t('certificates.approvals.confirm_intro', 'These are the exact signatories that will be printed on every certificate for this course, in both languages.')}</p>

                    {/* What this approval covers: languages, then all or some sub-courses. */}
                    <div className="space-y-3 border border-green-200 bg-green-50/60 rounded-lg p-4">
                        {courseToApprove?.isCertificateApproved && (
                            <p className="text-xs font-semibold text-green-800">{describeApprovalScopes(courseToApprove, t)}</p>
                        )}
                        <div>
                            <div className="text-sm font-semibold text-gray-800 mb-1">{t('certificates.approvals.approve_languages', 'Approve in')}</div>
                            <div className="flex flex-wrap gap-2">
                                {CERT_LANGUAGES.map(l => {
                                    const on = approveLangs.includes(l);
                                    return (
                                        <button key={l} type="button" aria-pressed={on}
                                            onClick={() => setApproveLangs(prev => on ? prev.filter(x => x !== l) : CERT_LANGUAGES.filter(x => x === l || prev.includes(x)))}
                                            className={`px-3 py-1.5 rounded-full border text-sm font-semibold ${on ? 'bg-green-600 border-green-600 text-white' : 'bg-white border-gray-300 text-gray-700'}`}>
                                            {on ? '✓ ' : ''}{l === 'ar' ? t('certificates.approvals.lang_ar', 'Arabic') : t('certificates.approvals.lang_en', 'English')}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        {approveParticipants === null ? (
                            <div className="text-xs text-gray-500 flex items-center gap-2"><Spinner size="sm" /> {t('certificates.approvals.loading_subs', 'Checking the sub-courses…')}</div>
                        ) : approveSubList.length > 1 ? (
                            <div>
                                <div className="text-sm font-semibold text-gray-800 mb-1">{t('certificates.approvals.approve_subs', 'Sub-courses')}</div>
                                <label className="flex items-center gap-2 text-sm py-1">
                                    <input type="radio" checked={approveAllSubs} onChange={() => setApproveAllSubs(true)} />
                                    {t('certificates.approvals.all_subs_option', 'All sub-courses')}
                                </label>
                                <label className="flex items-center gap-2 text-sm py-1">
                                    <input type="radio" checked={!approveAllSubs} onChange={() => setApproveAllSubs(false)} />
                                    {t('certificates.approvals.some_subs_option', 'Only the sub-courses I tick')}
                                </label>
                                {!approveAllSubs && (
                                    <div className="ms-6 mt-1 space-y-1">
                                        {approveSubList.map(({ name, count }) => {
                                            const done = approveLangs.length > 0 && approveLangs.every(l => certificateApprovedFor(courseToApprove, name, l));
                                            const already = certificateApprovedLanguages(courseToApprove, name);
                                            return (
                                                <label key={name || '(none)'} className="flex items-center gap-2 text-sm">
                                                    <input type="checkbox" checked={approveSubs.includes(name)}
                                                        onChange={e => setApproveSubs(prev => e.target.checked ? [...prev, name] : prev.filter(x => x !== name))} />
                                                    <span>{name || t('certificates.approvals.no_sub', 'no sub-course')}</span>
                                                    <span className="text-xs text-gray-500">({count})</span>
                                                    {already.length > 0 && (
                                                        <span className={`text-[10px] font-bold uppercase ${done ? 'text-green-700' : 'text-sky-700'}`}>
                                                            {t('certificates.approvals.already_in', 'already: {{langs}}', { langs: already.map(l => l.toUpperCase()).join(' + ') })}
                                                        </span>
                                                    )}
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ) : null}
                    </div>

                    <div className="space-y-3 bg-gray-50 border rounded-lg p-4">
                        <ApprovalSignatoryRow
                            position={t('certificates.designer.course_director', 'Course Director')}
                            roleEn={approvalPreview?.directorRoleEn}
                            roleAr={approvalPreview?.directorRoleAr}
                            nameEn={approvalPreview?.directorDisplayEn}
                            nameAr={approvalPreview?.directorDisplayAr}
                            isCustom={approvalPreview?.overrides.directorEn || approvalPreview?.overrides.directorAr || approvalPreview?.overrides.directorRoleEn || approvalPreview?.overrides.directorRoleAr}
                            isHidden={approvalPreview?.hideDirector}
                        />
                        <ApprovalSignatoryRow
                            position={t('certificates.approvals.national_pm', 'National Program Manager')}
                            roleEn={approvalPreview?.managerRoleEn}
                            roleAr={approvalPreview?.managerRoleAr}
                            nameEn={approvalPreview?.managerDisplayEn}
                            nameAr={approvalPreview?.managerDisplayAr}
                            isCustom={approvalPreview?.overrides.managerEn || approvalPreview?.overrides.managerAr || approvalPreview?.overrides.managerRoleEn || approvalPreview?.overrides.managerRoleAr}
                            isHidden={approvalPreview?.hideManager}
                        />
                        {approvalPreview?.thirdPartyEnabled && (
                            <ApprovalSignatoryRow
                                position={t('certificates.approvals.third_signature_pos', 'Third Signature')}
                                roleEn={approvalPreview?.thirdPartyRoleEn}
                                roleAr={approvalPreview?.thirdPartyRoleAr}
                                nameEn={approvalPreview?.thirdPartyEn}
                                nameAr={approvalPreview?.thirdPartyAr}
                                isCustom
                            />
                        )}
                        {approvalPreview?.fourthPartyEnabled && (
                            <ApprovalSignatoryRow
                                position={t('certificates.approvals.fourth_signature_pos', 'Fourth Signature')}
                                roleEn={approvalPreview?.fourthPartyRoleEn}
                                roleAr={approvalPreview?.fourthPartyRoleAr}
                                nameEn={approvalPreview?.fourthPartyEn}
                                nameAr={approvalPreview?.fourthPartyAr}
                                isCustom
                            />
                        )}
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className={`px-2 py-1 rounded font-semibold ${certificateDirectorSignature(courseToApprove) ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                            {certificateDirectorSignature(courseToApprove) ? t('certificates.approvals.dir_uploaded', 'Director signature uploaded') : t('certificates.approvals.no_dir', 'No director signature')}
                        </span>
                        <span className={`px-2 py-1 rounded font-semibold ${courseToApprove?.approvedByManagerSignatureUrl ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                            {courseToApprove?.approvedByManagerSignatureUrl ? t('certificates.approvals.mgr_uploaded', 'Manager signature uploaded') : t('certificates.approvals.no_mgr', 'No manager signature')}
                        </span>
                        {approvalPreview?.fourthPartyEnabled && (
                            <span className={`px-2 py-1 rounded font-semibold ${approvalPreview?.fourthPartySignatureUrl ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                                {approvalPreview?.fourthPartySignatureUrl ? t('certificates.approvals.fourth_uploaded', 'Fourth signature uploaded') : t('certificates.approvals.no_fourth', 'No fourth signature image')}
                            </span>
                        )}

                        {approvalPreview?.thirdPartyEnabled && (
                            <span className={`px-2 py-1 rounded font-semibold ${approvalPreview?.thirdPartySignatureUrl ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                                {approvalPreview?.thirdPartySignatureUrl ? t('certificates.approvals.third_uploaded', 'Third signature uploaded') : t('certificates.approvals.no_third', 'No third signature image')}
                            </span>
                        )}
                        <span className={`px-2 py-1 rounded font-semibold ${courseToApprove?.approvedProgramStampUrl ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                            {courseToApprove?.approvedProgramStampUrl ? t('certificates.approvals.stamp_uploaded', 'Stamp uploaded') : t('certificates.approvals.no_stamp', 'No stamp')}
                        </span>
                    </div>

                    <button
                        type="button"
                        onClick={() => { openCourseDesigner(courseToApprove); setCourseToApprove(null); }}
                        className="text-sm text-sky-700 font-semibold hover:underline flex items-center gap-1"
                    >
                        <Settings size={14} /> {t('certificates.approvals.edit_names_first', 'Edit these names first')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setCourseToPreview(courseToApprove)}
                        className="text-sm text-sky-700 font-semibold hover:underline flex items-center gap-1"
                    >
                        <Eye size={14} /> {t('certificates.approvals.preview_before', 'Preview the certificate before approving')}
                    </button>
                </CardBody>
                <CardFooter className="flex flex-col sm:flex-row sm:justify-end gap-2">
                    <Button variant="secondary" onClick={() => setCourseToApprove(null)} disabled={isProcessing} className="w-full sm:w-auto justify-center">{t('certificates.common.cancel', 'Cancel')}</Button>
                    <Button variant="success" onClick={executeApprove} disabled={isProcessing || !approveLangs.length || (!approveAllSubs && !approveSubs.length)} className="w-full sm:w-auto justify-center">
                        {isProcessing ? <Spinner size="sm" /> : t('certificates.approvals.confirm_approve', 'Confirm & Approve')}
                    </Button>
                </CardFooter>
            </Modal>

            <Card>
                {/* The tab bar already names this page, so no big title here. */}
                {!singleCourseMode && (
                    <CertificateTemplatesPanel
                        templateDocs={templateDocs}
                        courseTypes={templateCourseTypes}
                        activeType={courseType}
                        canEdit={isFederalProgramManager}
                        busy={templatesBusy || isProcessing}
                        onEdit={openTemplateDesigner}
                        onClear={clearTemplate}
                        allCourses={allCourses}
                    />
                )}

                {!singleCourseMode && (
                    <FilterPanel
                        className="mb-4"
                        activeCount={[filterState, filterLocality, courseType ? 'All' : filterCourseType, filterStatus].filter(v => v !== 'All').length}
                    >
                        <div className={`grid grid-cols-2 gap-3 ${courseType ? 'md:grid-cols-3' : 'md:grid-cols-4'}`}>
                            <FormGroup label={t('certificates.approvals.state', 'State')}>
                                <Select value={filterState} onChange={e => { setFilterState(e.target.value); setFilterLocality('All'); }}>
                                    {states.map(s => <option key={s} value={s}>{s === 'All' ? t('certificates.approvals.all', 'All') : s}</option>)}
                                </Select>
                            </FormGroup>
                            <FormGroup label={t('certificates.approvals.locality', 'Locality')}>
                                <Select value={filterLocality} onChange={e => setFilterLocality(e.target.value)} disabled={localities.length <= 1}>
                                    {localities.map(l => <option key={l} value={l}>{l === 'All' ? t('certificates.approvals.all', 'All') : l}</option>)}
                                </Select>
                            </FormGroup>
                            {!courseType && (
                                <FormGroup label={t('certificates.approvals.course_type', 'Course Type')}>
                                    <Select value={filterCourseType} onChange={e => setFilterCourseType(e.target.value)}>
                                        {courseTypes.map(c => <option key={c} value={c}>{c === 'All' ? t('certificates.approvals.all', 'All') : c}</option>)}
                                    </Select>
                                </FormGroup>
                            )}
                            <FormGroup label={t('certificates.approvals.status', 'Status')}>
                                <Select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
                                    <option value="All">{t('certificates.approvals.all', 'All')}</option>
                                    <option value="Approved">{t('certificates.approvals.approved', 'Approved')}</option>
                                    <option value="Pending">{t('certificates.approvals.pending', 'Pending')}</option>
                                </Select>
                            </FormGroup>
                        </div>
                    </FilterPanel>
                )}

                {/* One line per course: place, date and status. Tapping a line
                    opens its actions underneath, like the main courses list. */}
                {rows.length > 0 && (
                    <div className="flex flex-col gap-2">
                        {rows.map(r => {
                            const open = openId === r.c.id;
                            const place = [r.c.state, r.c.locality].filter(Boolean).join(' - ');
                            const start = r.c.start_date ? new Date(r.c.start_date) : null;
                            const dateText = start && !Number.isNaN(start.getTime())
                                ? start.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
                                : (r.c.start_date || '');
                            return (
                                <div key={r.c.id} className={`rounded-xl border bg-white shadow-sm overflow-hidden ${open ? 'border-sky-300 ring-2 ring-sky-50' : 'border-slate-200'}`}>
                                    <button
                                        type="button"
                                        onClick={() => setOpenId(open ? null : r.c.id)}
                                        aria-expanded={open}
                                        className="w-full flex items-center gap-2 p-3.5 text-start hover:bg-slate-50 active:bg-slate-100"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-base font-bold text-slate-900" title={place}>
                                                {!courseType && <span className="text-sky-700">{r.c.course_type} · </span>}
                                                {place || '—'}
                                            </div>
                                            <div className="mt-1 flex items-center gap-3 text-sm text-slate-500 whitespace-nowrap overflow-hidden">
                                                {dateText && <span className="shrink-0">📅 {dateText}</span>}
                                                {r.c.participants_count > 0 && <span className="shrink-0">👥 {r.c.participants_count}</span>}
                                            </div>
                                        </div>
                                        <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${r.isFullyApproved ? 'bg-green-100 text-green-800' : r.isApproved ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>
                                            {r.isFullyApproved ? t('certificates.approvals.approved', 'Approved') : r.isApproved ? t('certificates.approvals.partly_approved', 'Partly approved') : t('certificates.approvals.pending', 'Pending')}
                                        </span>
                                        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                                    </button>
                                    {open && (
                                        <div className="border-t border-slate-100 bg-slate-50/60 p-3">
                                            <div className="text-xs text-slate-600 break-words">{place}</div>
                                            {r.isApproved && r.approvalSummary && (
                                                <div className="mt-1 text-xs font-semibold text-green-800">{r.approvalSummary}</div>
                                            )}
                                            <TemplateBadges row={r} />
                                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 mt-2">
                                                <RowActions row={r} block />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                {rows.length === 0 && (
                    <div className="p-6 text-center text-sm text-gray-500">{t('certificates.approvals.no_courses', 'No courses match the current filters.')}</div>
                )}
            </Card>
        </>
    );
};

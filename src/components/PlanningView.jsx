// src/components/PlanningView.jsx
import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from "jspdf";
import autoTable from 'jspdf-autotable';
import { amiriFontBase64 } from './AmiriFont.js'; 
import { Card, CardBody, Button, Input, FormGroup, Select, PageHeader, Table, EmptyState, Spinner, Modal, PageTabs, PageSkeleton } from './CommonComponents';
import { useTranslation } from 'react-i18next';
import { upsertMasterPlan, deleteMasterPlan, upsertOperationalPlan, deleteOperationalPlan } from '../data';
import { useDataCache } from '../DataContext';
import { 
    Plus, Edit, Trash2, TrendingUp, Target, ChevronDown, 
    ChevronUp, Calendar, Activity, FileSpreadsheet, CheckCircle2, 
    AlertTriangle, Briefcase, Save, X, BarChart2, PieChart, Layers, ListFilter, FileText, Download, Upload, Users, Share2
} from 'lucide-react';
import { notify, confirmDialog } from './dialogs';
import { publicBaseUrl } from '../utils/publicLink';
import { useRememberedState } from '../utils/rememberedState';
import { useLeaveGuard, leaveForm } from '../utils/leaveGuard';

// Population targets are the denominators the plans are measured against, so
// they are maintained here rather than in a screen of their own. Lazy because
// the import path pulls in the spreadsheet parser.
const PopulationManagementView = lazy(() => import('./PopulationView'));
const DeletedItemsPanel = lazy(() => import('./DeletedItemsPanel.jsx'));

// --- الثوابت الأساسية والقوائم ---
const AXIS_OPTIONS = ['الحاكمية', 'بناء القدرات', 'تقديم الخدمات', 'نظام المعلومات', 'الإمداد', 'التمويل'];

const OUTCOME_OPTIONS = [
    'ذيادة التغطية بخدمات العلاج المتكامل',
    'ذيادة التغطية بخدمات الرعاية الضرورية للاطفال',
    'ذيادة التغطية بخدمات الرعاية الخاصة للاطفال',
    'ذيادة التغطية بخدمات الفرز والتقييم والمعالجة',
    'ذيادة التغطية بخدمات المراهقين',
    'ذيادة التغطية بخدمات حماية الاطفال',
    'ذيادة التغطية بخدمات تطور الاطفال',
    'تقوية الحاكمية والتنسيق'
];

const INDICATOR_OPTIONS = ['عدد الكوادر التي تم تدريبها', 'عدد الورش', 'عدد المؤسسات التي تم توفير حوجتها', 'وجود دليل مجاز'];
const GOV_PROJECT_OPTIONS = ['خفض وفيات الامهات والاطفال', 'حفض وفيات الاطفال', 'العلاج المجاني'];
const PARTNER_SUPPORT_OPTIONS = ['الصحة العالمية', 'اليونسيف', 'الامم المتحدة للسكان', 'حماية الطفولة', 'سابا'];

const QUARTERS_MAP = {
    'الربع الاول': ['يناير', 'فبراير', 'مارس'],
    'الربع الثاني': ['أبريل', 'مايو', 'يونيو'],
    'الربع الثالث': ['يوليو', 'أغسطس', 'سبتمبر'],
    'الربع الرابع': ['أكتوبر', 'نوفمبر', 'ديسمبر']
};

const QUARTERS_LIST = Object.keys(QUARTERS_MAP);
const MONTHS_LIST = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const WEEKS_LIST = ['الأسبوع الأول', 'الأسبوع الثاني', 'الأسبوع الثالث', 'الأسبوع الرابع', 'الأسبوع الخامس'];

const PLAN_TYPES = {
    QUARTERLY: 'Quarterly',
    MONTHLY: 'Monthly',
    WEEKLY: 'Weekly'
};

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 10 }, (_, i) => CURRENT_YEAR - 2 + i);

// نموذج التدخل الافتراضي للخطط التشغيلية 
const DEFAULT_OP_ACTIVITY = () => ({
    id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    isUnplanned: false,
    masterPlanId: '',
    interventionId: '',
    name: '', axis: AXIS_OPTIONS[0], indicator: '', 
    target: 0, isOutsideMonthly: false,
    totalCost: 0,
    govSource: '', govValue: 0,
    extSource1: '', extValue1: 0,
    extSource2: '', extValue2: 0,
    extSource3: '', extValue3: 0,
    targetFacilities: [],
    notes: '' 
});

// نموذج التدخل الافتراضي (Matrix Row)
const DEFAULT_INTERVENTION = () => ({
    id: `inv_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    axis: AXIS_OPTIONS[0],
    name: '', indicator: '', baseline: 0, target: 0,
    q1: false, q2: false, q3: false, q4: false,
    totalCost: 0,
    govSource: '', govValue: 0,
    extSource1: '', extValue1: 0,
    extSource2: '', extValue2: 0,
    extSource3: '', extValue3: 0,
    notes: '' 
});

// =============================================================================
// Bulk upload
//
// The previous importer read the workbook by exact Arabic header string:
// row['المحور'], row['الأساس'], and so on. A file from a state office whose
// heading said "محور التدخل" rather than "المحور" matched nothing, and because
// every field fell back — `|| AXIS_OPTIONS[0]`, `Number(...) || 0` — it
// imported a page of zeros and said it had succeeded.
//
// So the columns are mapped, shown, and previewed before anything is written.
// =============================================================================

// Every field a row can carry, with the headings seen in the wild. Matching is
// on letters only, so spacing and punctuation in a heading do not matter.
export const PLAN_IMPORT_FIELDS = [
    { key: 'axis', label: 'المحور', aliases: ['المحور', 'محور التدخل', 'axis', 'pillar'] },
    { key: 'name', label: 'النشاط', required: true, aliases: ['النشاط', 'اسم النشاط', 'التدخل', 'activity', 'intervention'] },
    { key: 'indicator', label: 'المؤشر', aliases: ['المؤشر', 'مؤشر الاداء', 'indicator'] },
    { key: 'baseline', label: 'الأساس', numeric: true, aliases: ['الأساس', 'الاساس', 'خط الاساس', 'baseline'] },
    { key: 'target', label: 'الهدف', numeric: true, aliases: ['الهدف', 'المستهدف', 'target'] },
    { key: 'totalCost', label: 'التكلفة الإجمالية', numeric: true, aliases: ['التكلفة الإجمالية', 'التكلفة', 'الميزانية', 'cost', 'budget'] },
    { key: 'q1', label: 'الربع الاول', boolean: true, aliases: ['الربع الاول', 'الربع الأول', 'ر1', 'q1'] },
    { key: 'q2', label: 'الربع الثاني', boolean: true, aliases: ['الربع الثاني', 'ر2', 'q2'] },
    { key: 'q3', label: 'الربع الثالث', boolean: true, aliases: ['الربع الثالث', 'ر3', 'q3'] },
    { key: 'q4', label: 'الربع الرابع', boolean: true, aliases: ['الربع الرابع', 'ر4', 'q4'] },
    // Funding was missing from the old template entirely, so a plan that went
    // out to Excel and came back lost every source and figure on its new rows.
    { key: 'govSource', label: 'مصدر التمويل الحكومي', aliases: ['مصدر التمويل الحكومي', 'المشروع الحكومي', 'gov source'] },
    { key: 'govValue', label: 'قيمة التمويل الحكومي', numeric: true, aliases: ['قيمة التمويل الحكومي', 'الدعم الحكومي', 'gov value'] },
    { key: 'extSource1', label: 'الشريك الأول', aliases: ['الشريك الأول', 'الشريك 1', 'partner 1'] },
    { key: 'extValue1', label: 'دعم الشريك الأول', numeric: true, aliases: ['دعم الشريك الأول', 'قيمة الشريك 1', 'partner 1 value'] },
    { key: 'extSource2', label: 'الشريك الثاني', aliases: ['الشريك الثاني', 'الشريك 2', 'partner 2'] },
    { key: 'extValue2', label: 'دعم الشريك الثاني', numeric: true, aliases: ['دعم الشريك الثاني', 'قيمة الشريك 2', 'partner 2 value'] },
    { key: 'extSource3', label: 'الشريك الثالث', aliases: ['الشريك الثالث', 'الشريك 3', 'partner 3'] },
    { key: 'extValue3', label: 'دعم الشريك الثالث', numeric: true, aliases: ['دعم الشريك الثالث', 'قيمة الشريك 3', 'partner 3 value'] },
    { key: 'notes', label: 'ملاحظات', aliases: ['ملاحظات', 'ملحوظات', 'notes', 'comment'] },
    { key: 'id', label: 'المعرف (للتحديث)', aliases: ['ID (لا تقم بتعديله)', 'المعرف', 'id'] },
];

// Letters and digits only. Headings arrive with stray spaces, colons, line
// breaks and Arabic diacritics, and none of that changes which column it is.
const headerKey = (s) => String(s ?? '')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();

/**
 * Matches the workbook's headings to the fields, so the operator starts from a
 * filled-in mapping rather than an empty one.
 * @returns {Object<string,number>} field key -> column index
 */
export function guessPlanMapping(headers) {
    const out = {};
    const used = new Set();
    PLAN_IMPORT_FIELDS.forEach((field) => {
        const wanted = [field.label, ...(field.aliases || [])].map(headerKey);
        const at = headers.findIndex((h, i) => !used.has(i) && wanted.includes(headerKey(h)));
        if (at >= 0) { out[field.key] = at; used.add(at); }
    });
    return out;
}

const YES = ['نعم', 'yes', 'true', '1', 'y', 'x', '✓'];

/** A number from a cell that may carry thousands separators or Arabic digits. */
export function planNumber(raw) {
    if (raw === null || raw === undefined || raw === '') return 0;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
    const western = String(raw)
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
        .replace(/[,\s٬]/g, '');
    const n = parseFloat(western);
    return Number.isFinite(n) ? n : 0;
}

/**
 * One spreadsheet row as an intervention, plus anything wrong with it.
 *
 * Problems are reported rather than silently defaulted: a row whose target did
 * not parse used to import as a target of zero, which reads on screen exactly
 * like a target that really is zero.
 */
export function rowToIntervention(row, mapping, makeId) {
    const problems = [];
    const at = (key) => (mapping[key] === undefined || mapping[key] === null ? undefined : row[mapping[key]]);

    const out = { id: at('id') ? String(at('id')).trim() : makeId() };

    PLAN_IMPORT_FIELDS.forEach((field) => {
        if (field.key === 'id') return;
        const raw = at(field.key);
        if (raw === undefined) { return; }

        if (field.boolean) {
            out[field.key] = YES.includes(String(raw).trim().toLowerCase());
            return;
        }
        if (field.numeric) {
            const text = String(raw ?? '').trim();
            const value = planNumber(raw);
            if (text && value === 0 && !/^[0٠]+([.,][0٠]+)?$/.test(text)) {
                problems.push(`${field.label}: "${text}" ليس رقماً`);
            }
            out[field.key] = value;
            return;
        }
        out[field.key] = String(raw ?? '').trim();
    });

    PLAN_IMPORT_FIELDS.filter((f) => f.required).forEach((f) => {
        if (!String(out[f.key] || '').trim()) problems.push(`${f.label} مطلوب`);
    });

    return { intervention: out, problems };
}

function PlanImportModal({ isOpen, onClose, onImport, existing = [] }) {
    const [page, setPage] = useState(0);
    const [book, setBook] = useState(null);
    const [sheetName, setSheetName] = useState('');
    const [rows, setRows] = useState([]);
    const [headers, setHeaders] = useState([]);
    const [mapping, setMapping] = useState({});
    const [error, setError] = useState('');
    const [replace, setReplace] = useState(false);
    const fileRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            setPage(0); setBook(null); setSheetName(''); setRows([]);
            setHeaders([]); setMapping({}); setError(''); setReplace(false);
        }
    }, [isOpen]);

    const loadSheet = (wb, name) => {
        const sheet = wb.Sheets[name];
        const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: '' });
        if (grid.length < 2) {
            setError('الورقة لا تحتوي على صف عناوين وصف بيانات على الأقل.');
            return;
        }
        // The heading row is the first one with at least two filled cells. A
        // workbook that opens with a merged title above the table is normal.
        const headerAt = grid.findIndex((r) => r.filter((c) => String(c).trim()).length >= 2);
        const head = grid[headerAt] || [];
        setHeaders(head);
        setRows(grid.slice(headerAt + 1).filter((r) => r.some((c) => String(c).trim())));
        setMapping(guessPlanMapping(head));
        setSheetName(name);
        setError('');
        setPage(1);
    };

    const handleFile = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const wb = XLSX.read(new Uint8Array(evt.target.result), { type: 'array' });
                setBook(wb);
                loadSheet(wb, wb.SheetNames[0]);
            } catch (err) {
                console.error('Could not read the workbook:', err);
                setError(`تعذر قراءة الملف. ${err?.message || ''}`.trim());
            }
        };
        reader.readAsArrayBuffer(file);
        e.target.value = '';
    };

    const parsed = useMemo(() => {
        if (!rows.length) return [];
        let n = 0;
        return rows.map((r) => {
            n += 1;
            const { intervention, problems } = rowToIntervention(
                r, mapping, () => `inv_${Date.now()}_${n}_${Math.floor(Math.random() * 1000)}`);
            return { intervention, problems, rowNumber: n };
        });
    }, [rows, mapping]);

    const badRows = parsed.filter((p) => p.problems.length);
    const unmappedRequired = PLAN_IMPORT_FIELDS.filter(
        (f) => f.required && (mapping[f.key] === undefined || mapping[f.key] === null));

    const commit = () => {
        if (unmappedRequired.length) return;
        onImport(parsed.filter((p) => !p.problems.length).map((p) => p.intervention), replace);
        onClose();
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="رفع الأنشطة من ملف Excel">
            <div className="space-y-4" dir="rtl">
                {error && (
                    <div className="flex gap-2 bg-red-50 border border-red-300 text-red-800 px-3 py-2 rounded text-sm">
                        <AlertTriangle size={18} className="shrink-0 mt-0.5" /><div>{error}</div>
                    </div>
                )}

                {page === 0 && (
                    <>
                        <p className="text-sm text-gray-600">
                            اختر ملف Excel يحتوي على الأنشطة. ستتمكن في الخطوة التالية من مطابقة
                            أعمدة الملف مع حقول الخطة ومراجعة النتيجة قبل الحفظ.
                        </p>
                        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFile}
                            className="block w-full text-sm text-gray-600 file:ms-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-bold file:bg-sky-50 file:text-sky-700 hover:file:bg-sky-100" />
                    </>
                )}

                {page === 1 && (
                    <>
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="text-gray-500">الورقة:</span>
                            <select value={sheetName} onChange={(e) => loadSheet(book, e.target.value)}
                                className="border rounded px-2 py-1 text-sm font-bold">
                                {(book?.SheetNames || []).map((n) => <option key={n} value={n}>{n}</option>)}
                            </select>
                            <span className="text-gray-500">— {rows.length} صف</span>
                        </div>

                        <div className="border rounded max-h-64 overflow-y-auto divide-y">
                            {PLAN_IMPORT_FIELDS.map((f) => {
                                const missing = f.required && (mapping[f.key] === undefined || mapping[f.key] === null);
                                return (
                                    <div key={f.key} className={`flex items-center gap-2 px-3 py-2 text-sm ${missing ? 'bg-red-50' : ''}`}>
                                        <span className="w-40 shrink-0 font-bold text-gray-700">
                                            {f.label}{f.required && <span className="text-red-600"> *</span>}
                                        </span>
                                        <select
                                            value={mapping[f.key] ?? ''}
                                            onChange={(e) => setMapping((p) => ({
                                                ...p, [f.key]: e.target.value === '' ? undefined : Number(e.target.value),
                                            }))}
                                            className="flex-1 border rounded px-2 py-1 text-sm">
                                            <option value="">— لا يوجد —</option>
                                            {headers.map((h, i) => (
                                                <option key={i} value={i}>{String(h) || `عمود ${i + 1}`}</option>
                                            ))}
                                        </select>
                                    </div>
                                );
                            })}
                        </div>

                        {unmappedRequired.length > 0 && (
                            <div className="px-3 py-2 bg-red-50 border border-red-300 rounded text-sm text-red-800">
                                يجب مطابقة: {unmappedRequired.map((f) => f.label).join('، ')}
                            </div>
                        )}

                        {badRows.length > 0 && (
                            <div className="px-3 py-2 bg-amber-50 border border-amber-300 rounded text-sm text-amber-900">
                                <div className="font-bold mb-1">
                                    {badRows.length} صف به مشكلة ولن يتم استيراده
                                </div>
                                <ul className="list-disc me-5 space-y-0.5 max-h-28 overflow-y-auto">
                                    {badRows.slice(0, 20).map((b) => (
                                        <li key={b.rowNumber}>صف {b.rowNumber}: {b.problems.join('، ')}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="border rounded overflow-x-auto max-h-56">
                            <table className="w-full text-xs text-right">
                                <thead className="bg-slate-100 sticky top-0">
                                    <tr>
                                        <th className="p-2">#</th>
                                        <th className="p-2">النشاط</th>
                                        <th className="p-2">المحور</th>
                                        <th className="p-2">الأساس</th>
                                        <th className="p-2">الهدف</th>
                                        <th className="p-2">التكلفة</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {parsed.slice(0, 40).map((p) => (
                                        <tr key={p.rowNumber} className={p.problems.length ? 'bg-red-50/60' : ''}>
                                            <td className="p-2 text-gray-400">{p.rowNumber}</td>
                                            <td className="p-2">{p.intervention.name || '—'}</td>
                                            <td className="p-2">{p.intervention.axis || '—'}</td>
                                            <td className="p-2">{(p.intervention.baseline ?? 0).toLocaleString('en-US')}</td>
                                            <td className="p-2">{(p.intervention.target ?? 0).toLocaleString('en-US')}</td>
                                            <td className="p-2">{(p.intervention.totalCost ?? 0).toLocaleString('en-US')}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <label className="flex items-start gap-2 text-sm">
                            <input type="checkbox" className="mt-1" checked={replace}
                                onChange={(e) => setReplace(e.target.checked)} />
                            <span>
                                استبدال كل الأنشطة الحالية
                                <span className="block text-xs text-gray-500">
                                    بدون التحديد، تُضاف الصفوف الجديدة وتُحدَّث الصفوف التي تحمل نفس المعرف
                                    {existing.length ? ` (${existing.length} نشاط حالياً)` : ''}.
                                </span>
                            </span>
                        </label>
                    </>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t">
                    <Button variant="secondary" onClick={onClose}>إلغاء</Button>
                    {page === 1 && (
                        <Button onClick={commit} disabled={!!unmappedRequired.length}>
                            استيراد {parsed.length - badRows.length} نشاط
                        </Button>
                    )}
                </div>
            </div>
        </Modal>
    );
}

// مكون مساعد للقوائم المنسدلة
const SelectWithOther = ({ options, value, onChange, placeholder, otherLabel = 'اخرى', invalidMode = false }) => {
    const isOther = value !== '' && !options.includes(value);
    const [showInput, setShowInput] = useState(isOther || value === otherLabel);

    useEffect(() => {
        setShowInput(value !== '' && !options.includes(value));
    }, [value, options]);

    const handleSelectChange = (e) => {
        const val = e.target.value;
        if (val === otherLabel) {
            setShowInput(true);
            onChange(''); 
        } else {
            setShowInput(false);
            onChange(val);
        }
    };

    const baseClass = "w-full h-full min-h-[32px] px-1 py-1 outline-none text-right text-xs cursor-pointer rounded border border-gray-300 focus:border-sky-500 focus:ring-1 focus:ring-sky-500";
    const selectClass = invalidMode ? `${baseClass} bg-red-50 border-red-400 text-red-800` : `${baseClass} bg-white`;

    return (
        <div className="w-full flex flex-col justify-center relative">
            {!showInput ? (
                <select className={selectClass} value={value} onChange={handleSelectChange}>
                    <option value="">{placeholder}</option>
                    {options.map(o => <option key={o} value={o}>{o}</option>)}
                    <option value={otherLabel} className="font-bold text-sky-600">{otherLabel}</option>
                </select>
            ) : (
                <div className="flex items-center w-full bg-white ring-1 ring-sky-500 z-10 relative rounded">
                    <input 
                        type="text" 
                        className="w-full min-h-[32px] px-2 py-1 bg-transparent border-0 outline-none text-right text-xs" 
                        value={value} 
                        onChange={(e) => onChange(e.target.value)} 
                        placeholder="حدد..." 
                        autoFocus
                    />
                    <button type="button" className="text-red-500 px-2 font-bold hover:bg-red-50 h-full rounded-l" onClick={() => { setShowInput(false); onChange(''); }}>×</button>
                </div>
            )}
        </div>
    );
};

export default function PlanningView({ permissions = {} }) {
    const { t } = useTranslation();
    // Edit switch for this module (Admin > permissions > Modules). Without it the
    // plans are read-only: no create, edit, tracking entry, share-to-fill or delete.
    const canEdit = permissions?.modulesEdit?.planning ?? true;
    const { 
        masterPlans: rawPlans, fetchMasterPlans, 
        operationalPlans: rawOpPlans, fetchOperationalPlans, 
        healthFacilities, fetchHealthFacilities,
        isLoading 
    } = useDataCache();
    
    const [activeTab, setActiveTab] = useState('master'); 
    const [expandedPlanId, setExpandedPlanId] = useState(null);
    const [isEditingMatrix, setIsEditingMatrix] = useState(false); 
    const [importOpen, setImportOpen] = useState(false);
    // A plan id in the address opens that plan for editing, once. Kept in a ref
    // so that closing the editor does not immediately reopen it.
    const openedFromLink = useRef(false);
    const [isEditingOpPlan, setIsEditingOpPlan] = useState(false); 
    const [isEditingTracking, setIsEditingTracking] = useState(false);
    const [isDashboardCollapsed, setIsDashboardCollapsed] = useState(false);
    
    // State for Collapsible Evaluation Groups
    const [collapsedGroups, setCollapsedGroups] = useState({});

    // Pop-up states for Matrix and Operational Plan enhancement
    const [scheduleModalIdx, setScheduleModalIdx] = useState(null);
    const [supportModalIdx, setSupportModalIdx] = useState(null);
    const [opSupportModalIdx, setOpSupportModalIdx] = useState(null);

    // ==========================================
    // 1. GLOBAL CONTEXT STATE (Simplified to Year Only)
    // ==========================================
    const [globalFilter, setGlobalFilter] = useRememberedState('planning.filters', { year: CURRENT_YEAR });

    // Evaluation Granular Filters
    const [evalFilters, setEvalFilters] = useRememberedState('planning.evalFilters', { outcome: '', axis: '' });

    const [currentPlan, setCurrentPlan] = useState(null);
    const [currentOpPlan, setCurrentOpPlan] = useState(null);
    useLeaveGuard(Boolean((isEditingMatrix && currentPlan) || ((isEditingOpPlan || isEditingTracking) && currentOpPlan)));

    useEffect(() => {
        fetchMasterPlans();
        fetchOperationalPlans();
        if (fetchHealthFacilities) fetchHealthFacilities(); 
    }, [fetchMasterPlans, fetchOperationalPlans, fetchHealthFacilities]);

    const toggleEvaluationGroup = (index) => {
        setCollapsedGroups(prev => ({
            ...prev,
            [index]: !prev[index]
        }));
    };

    // ==========================================
    // 2. FILTERED DATA MEMOS (Strictly Federal)
    // ==========================================
    const filteredPlans = useMemo(() => {
        return (rawPlans || [])
            .filter(p => !p.isDeleted)
            .filter(p => (p.year || CURRENT_YEAR) === globalFilter.year)
            .filter(p => (p.level || 'federal') === 'federal') // Strict Federal filter
            .filter(p => !p.isLocalityBasePlan && p.expectedOutcome !== 'خطة قاعدية (ربعية)' && p.expectedOutcome !== 'قالب خطة إتحادية')
            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    }, [rawPlans, globalFilter]);

    const filteredOpPlans = useMemo(() => {
        return (rawOpPlans || [])
            .filter(p => !p.isDeleted)
            .filter(p => (p.year || CURRENT_YEAR) === globalFilter.year)
            .filter(p => (p.level || 'federal') === 'federal') // Strict Federal filter
            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    }, [rawOpPlans, globalFilter]);

    // قائمة المؤسسات الديناميكية
    const dynamicFacilityOptions = useMemo(() => {
        if (!healthFacilities) return [];
        let validFacilities = healthFacilities.filter(f => f.isDeleted !== true && f.isDeleted !== "true" && f['اسم_المؤسسة']);
        const names = [...new Set(validFacilities.map(f => f['اسم_المؤسسة']))];
        return names.sort();
    }, [healthFacilities]);

    const calculateGap = (inv) => {
        const total = Number(inv.totalCost) || 0;
        const funded = (Number(inv.govValue) || 0) + (Number(inv.extValue1) || 0) + (Number(inv.extValue2) || 0) + (Number(inv.extValue3) || 0);
        return total - funded;
    };

    const getAvailableInterventions = (actRow) => {
        if (!currentOpPlan || !actRow.masterPlanId) return [];
        const mp = filteredPlans.find(p => p.id === actRow.masterPlanId);
        if (!mp) return [];
        return mp.interventions;
    };

    const getAvailableMasterPlans = () => {
        return filteredPlans;
    };

    // --- AGGREGATION LOGIC FOR QUARTERLY PLANS: Strict Replacement (Federal Only) ---
    const mergeAggregatedQuarterlyActivities = (quarter, year, allOpPlans) => {
        if (!quarter) return []; 
        const months = QUARTERS_MAP[quarter] || [];
        
        // Find all relevant monthly plans
        const monthlyPlans = allOpPlans.filter(p =>
            p.planType === PLAN_TYPES.MONTHLY &&
            months.includes(p.periodMonth) &&
            p.year === year
        );

        const aggregatedMap = {};

        // Calculate aggregated sums from Monthly Plans
        monthlyPlans.forEach(mp => {
            mp.activities?.forEach(act => {
                const key = act.isUnplanned ? `unplanned_${act.name}` : `planned_${act.masterPlanId}_${act.interventionId}`;
                
                if (!aggregatedMap[key]) {
                    aggregatedMap[key] = {
                        target: 0, totalCost: 0, govValue: 0, extValue1: 0, extValue2: 0, extValue3: 0,
                        targetFacilities: new Set(),
                        sourceAct: act 
                    };
                }
                aggregatedMap[key].target += Number(act.target || 0);
                aggregatedMap[key].totalCost += Number(act.totalCost || 0);
                aggregatedMap[key].govValue += Number(act.govValue || 0);
                aggregatedMap[key].extValue1 += Number(act.extValue1 || 0);
                aggregatedMap[key].extValue2 += Number(act.extValue2 || 0);
                aggregatedMap[key].extValue3 += Number(act.extValue3 || 0);
                
                if (act.targetFacilities) {
                    act.targetFacilities.forEach(f => aggregatedMap[key].targetFacilities.add(f));
                }
            });
        });

        // Strict Replacement mapped final activities
        const finalActivities = Object.keys(aggregatedMap).map(key => {
            const item = aggregatedMap[key];
            const source = item.sourceAct;
            return {
                ...source,
                id: `act_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
                target: item.target,
                totalCost: item.totalCost,
                govValue: item.govValue,
                extValue1: item.extValue1,
                extValue2: item.extValue2,
                extValue3: item.extValue3,
                targetFacilities: Array.from(item.targetFacilities)
            };
        });

        return finalActivities;
    };

    const handleOpPlanFieldChange = (field, value) => {
        if (!currentOpPlan) return;
        
        let updatedOpPlan = { ...currentOpPlan, [field]: value };

        // Auto-aggregate monthly plans into quarter plan on context change (Strict Replace)
        if (updatedOpPlan.planType === PLAN_TYPES.QUARTERLY && ['year', 'periodQuarter'].includes(field)) {
             updatedOpPlan.activities = mergeAggregatedQuarterlyActivities(
                 updatedOpPlan.periodQuarter, 
                 updatedOpPlan.year, 
                 filteredOpPlans
             );
        }
        
        setCurrentOpPlan(updatedOpPlan);
    };

    const getAggregatedData = (targetPlan) => {
        if (targetPlan.planType === PLAN_TYPES.WEEKLY || targetPlan.planType === PLAN_TYPES.MONTHLY) {
            return targetPlan.activities || [];
        }
        
        const aggregatedActivities = JSON.parse(JSON.stringify(targetPlan.activities || []));

        return aggregatedActivities.map(act => {
            let relatedWeeks = [];
            if (targetPlan.planType === PLAN_TYPES.QUARTERLY) { 
                const monthsInQ = QUARTERS_MAP[targetPlan.periodQuarter] || [];
                relatedWeeks = filteredOpPlans.filter(op => op.planType === PLAN_TYPES.WEEKLY && monthsInQ.includes(op.periodMonth));
            }
            
            let totalAchieved = 0; 
            let totalActualCost = 0;
            
            relatedWeeks.forEach(week => {
                const sameAct = week.activities?.find(a => a.interventionId === act.interventionId);
                if (sameAct) { 
                    totalAchieved += parseFloat(sameAct.achieved || 0); 
                    totalActualCost += parseFloat(sameAct.actualCost || 0); 
                }
            });
            return { ...act, achieved: totalAchieved, actualCost: totalActualCost, isAggregated: true };
        });
    };

    const getDynamicBaseline = (masterPlanId, interventionId, currentOpId) => {
        let base = 0;
        if (masterPlanId) {
            const masterPlan = filteredPlans.find(p => p.id === masterPlanId);
            const intervention = masterPlan?.interventions?.find(i => i.id === interventionId);
            base = parseFloat(intervention?.baseline) || 0;
        }

        filteredOpPlans.forEach(op => {
            if ((op.planType === PLAN_TYPES.WEEKLY || op.planType === PLAN_TYPES.MONTHLY) && op.id !== currentOpId) {
                const act = op.activities?.find(a => a.interventionId === interventionId);
                base += parseFloat(act?.achieved || 0);
            }
        });
        return base;
    };

    const handleUpdateWeeklyTracking = (activityId, field, value) => {
        if (!currentOpPlan) return;
        const newActs = [...(currentOpPlan.activities || [])];
        const actIndex = newActs.findIndex(a => a.id === activityId);
        if (actIndex > -1) {
            newActs[actIndex][field] = value;
            setCurrentOpPlan({ ...currentOpPlan, activities: newActs });
        }
    };

    // ==========================================
    // EXCEL IMPORT & EXPORT (TEMPLATES & ALL PLANS)
    // ==========================================

    const exportAllMasterPlansExcel = () => {
        if (!filteredPlans || filteredPlans.length === 0) {
            notify("لا توجد خطط سنوية لتصديرها");
            return;
        }

        const rows = [];
        filteredPlans.forEach(plan => {
            (plan.interventions || []).forEach(inv => {
                const totalExt = (Number(inv.extValue1)||0) + (Number(inv.extValue2)||0) + (Number(inv.extValue3)||0);
                const gap = calculateGap(inv);
                
                rows.push({
                    'السنة': plan.year,
                    'المستوى': plan.level === 'federal' ? 'اتحادي' : 'ولائي/قاعدي',
                    'النتيجة المتوقعة': plan.expectedOutcome,
                    'المحور': inv.axis || '',
                    'النشاط': inv.name || '',
                    'المؤشر': inv.indicator || '',
                    'الأساس': inv.baseline || 0,
                    'الهدف': inv.target || 0,
                    'الربع الاول': inv.q1 ? 'نعم' : 'لا',
                    'الربع الثاني': inv.q2 ? 'نعم' : 'لا',
                    'الربع الثالث': inv.q3 ? 'نعم' : 'لا',
                    'الربع الرابع': inv.q4 ? 'نعم' : 'لا',
                    'التكلفة الإجمالية': inv.totalCost || 0,
                    'الدعم الحكومي': inv.govValue || 0,
                    'دعم الشركاء': totalExt,
                    'العجز (Gap)': gap,
                    'ملاحظات': inv.notes || ''
                });
            });
        });

        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!views'] = [{ rightToLeft: true }];
        ws['!cols'] = [ {wch:10}, {wch:10}, {wch:35}, {wch:15}, {wch:40}, {wch:20}, {wch:10}, {wch:10}, {wch:10}, {wch:10}, {wch:10}, {wch:10}, {wch:15}, {wch:15}, {wch:15}, {wch:15}, {wch:30} ];
        
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "الخطط السنوية (القومية)");
        XLSX.writeFile(wb, `All_Master_Plans_${globalFilter.year}.xlsx`);
    };

    const exportAllOpPlansExcel = () => {
        const activePlans = filteredOpPlans.filter(op => op.planType === PLAN_TYPES[activeTab.toUpperCase()]);
        
        if (!activePlans || activePlans.length === 0) {
            notify("لا توجد خطط تشغيلية لتصديرها");
            return;
        }

        const rows = [];
        activePlans.forEach(op => {
            (op.activities || []).forEach(act => {
                const totalExt = (Number(act.extValue1)||0) + (Number(act.extValue2)||0) + (Number(act.extValue3)||0);
                const gap = calculateGap(act);
                
                let outcomeName = 'مستحدث / غير مخطط';
                if (!act.isUnplanned && act.masterPlanId) {
                    const mp = filteredPlans.find(p => p.id === act.masterPlanId);
                    if (mp) outcomeName = mp.expectedOutcome;
                }

                rows.push({
                    'السنة': op.year,
                    'الفترة': op.periodName,
                    'نوع الخطة': op.planType,
                    'النتيجة المتوقعة': outcomeName,
                    'النوع': act.isUnplanned ? 'غير مخطط' : 'مخطط',
                    'المحور': act.axis || '',
                    'النشاط': act.name || '',
                    'المؤسسات المستهدفة': (act.targetFacilities || []).join('، '),
                    'المؤشر': act.indicator || '',
                    'الهدف': act.target || 0,
                    'التكلفة الإجمالية': act.totalCost || 0,
                    'الدعم الحكومي': act.govValue || 0,
                    'دعم الشركاء': totalExt,
                    'العجز (Gap)': gap,
                    'المنفذ الفعلي': act.achieved || 0,
                    'التكلفة الفعلية': act.actualCost || 0,
                    'ملاحظات': act.notes || ''
                });
            });
        });

        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!views'] = [{ rightToLeft: true }];
        ws['!cols'] = [ {wch:10}, {wch:20}, {wch:15}, {wch:35}, {wch:12}, {wch:15}, {wch:40}, {wch:30}, {wch:20}, {wch:10}, {wch:15}, {wch:15}, {wch:15}, {wch:15}, {wch:15}, {wch:15}, {wch:30} ];
        
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, `الخطط_${activeTab}_${globalFilter.year}`);
        XLSX.writeFile(wb, `All_${activeTab}_Plans_${globalFilter.year}.xlsx`);
    };

    const downloadMasterPlanTemplate = () => {
        const rows = (currentPlan.interventions || []).map(inv => ({
            'ID (لا تقم بتعديله)': inv.id,
            'المحور': inv.axis || '',
            'النشاط': inv.name || '',
            'المؤشر': inv.indicator || '',
            'الأساس': inv.baseline || 0,
            'الهدف': inv.target || 0,
            'التكلفة الإجمالية': inv.totalCost || 0,
            'الربع الاول': inv.q1 ? 'نعم' : 'لا',
            'الربع الثاني': inv.q2 ? 'نعم' : 'لا',
            'الربع الثالث': inv.q3 ? 'نعم' : 'لا',
            'الربع الرابع': inv.q4 ? 'نعم' : 'لا',
            // Funding was missing from this template, so a plan that went out
            // to Excel and came back lost every source and figure on the rows
            // that were added while it was out there.
            'مصدر التمويل الحكومي': inv.govSource || '',
            'قيمة التمويل الحكومي': inv.govValue || 0,
            'الشريك الأول': inv.extSource1 || '',
            'دعم الشريك الأول': inv.extValue1 || 0,
            'الشريك الثاني': inv.extSource2 || '',
            'دعم الشريك الثاني': inv.extValue2 || 0,
            'الشريك الثالث': inv.extSource3 || '',
            'دعم الشريك الثالث': inv.extValue3 || 0,
            'ملاحظات': inv.notes || ''
        }));
        
        if (rows.length === 0) {
            rows.push({
                'ID (لا تقم بتعديله)': '',
                'المحور': AXIS_OPTIONS[0],
                'النشاط': 'أدخل النشاط هنا',
                'المؤشر': INDICATOR_OPTIONS[0],
                'الأساس': 0,
                'الهدف': 0,
                'التكلفة الإجمالية': 0,
                'الربع الاول': 'نعم',
                'الربع الثاني': 'لا',
                'الربع الثالث': 'لا',
                'الربع الرابع': 'لا',
                'مصدر التمويل الحكومي': '',
                'قيمة التمويل الحكومي': 0,
                'الشريك الأول': '',
                'دعم الشريك الأول': 0,
                'الشريك الثاني': '',
                'دعم الشريك الثاني': 0,
                'الشريك الثالث': '',
                'دعم الشريك الثالث': 0,
                'ملاحظات': ''
            });
        }
        
        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!views'] = [{ rightToLeft: true }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "الخطة السنوية");
        XLSX.writeFile(wb, `Template_MasterPlan_${currentPlan.year}.xlsx`);
    };

    // Rows that arrived from the importer, already mapped and checked. An
    // existing row is recognised by its id and updated in place, so a plan can
    // go out to the states, come back filled in, and merge rather than double.
    const applyImportedInterventions = (incoming, replaceAll) => {
        setCurrentPlan((plan) => {
            const current = replaceAll ? [] : [...(plan.interventions || [])];
            incoming.forEach((row) => {
                const at = current.findIndex((i) => i.id === row.id);
                if (at >= 0) current[at] = { ...current[at], ...row };
                else current.push({ ...DEFAULT_INTERVENTION(), ...row });
            });
            return { ...plan, interventions: current };
        });
        notify(`تم استيراد ${incoming.length} نشاط.`, 'success');
    };

    const downloadOpPlanTemplate = () => {
        const rows = (currentOpPlan.activities || []).map(act => ({
            'ID (لا تقم بتعديله)': act.id,
            'Master ID (لا تقم بتعديله)': act.masterPlanId || '',
            'Intervention ID (لا تقم بتعديله)': act.interventionId || '',
            'النوع': act.isUnplanned ? 'غير مخطط' : 'مخطط',
            'المحور': act.axis || '',
            'النشاط': act.name || '',
            'المؤشر': act.indicator || '',
            'الهدف': act.target || 0,
            'التكلفة الإجمالية': act.totalCost || 0,
            'ملاحظات': act.notes || ''
        }));
        
        if (rows.length === 0) {
            rows.push({
                'ID (لا تقم بتعديله)': '',
                'Master ID (لا تقم بتعديله)': '',
                'Intervention ID (لا تقم بتعديله)': '',
                'النوع': 'غير مخطط',
                'المحور': AXIS_OPTIONS[0],
                'النشاط': 'نشاط جديد مستحدث',
                'المؤشر': INDICATOR_OPTIONS[0],
                'الهدف': 0,
                'التكلفة الإجمالية': 0,
                'ملاحظات': ''
            });
        }

        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!views'] = [{ rightToLeft: true }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "الخطة التشغيلية");
        XLSX.writeFile(wb, `Template_OpPlan_${currentOpPlan.periodName || 'New'}.xlsx`);
    };

    const handleOpPlanUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            const bstr = evt.target.result;
            const wb = XLSX.read(bstr, { type: 'binary' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const data = XLSX.utils.sheet_to_json(ws);

            const updatedActs = [...(currentOpPlan.activities || [])];
            
            data.forEach(row => {
                const rowId = row['ID (لا تقم بتعديله)'];
                const masterId = row['Master ID (لا تقم بتعديله)'];
                const existingIdx = updatedActs.findIndex(a => a.id === rowId);
                
                const newAct = {
                    id: rowId || `act_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
                    isUnplanned: !masterId, 
                    masterPlanId: masterId || '',
                    interventionId: row['Intervention ID (لا تقم بتعديله)'] || '',
                    name: row['النشاط'] || '',
                    axis: row['المحور'] || AXIS_OPTIONS[0],
                    indicator: row['المؤشر'] || '',
                    target: Number(row['الهدف']) || 0,
                    totalCost: Number(row['التكلفة الإجمالية']) || 0,
                    notes: row['ملاحظات'] || ''
                };

                if (existingIdx >= 0) {
                    updatedActs[existingIdx] = { ...updatedActs[existingIdx], ...newAct };
                } else {
                    updatedActs.push({ ...DEFAULT_OP_ACTIVITY(), ...newAct });
                }
            });
            setCurrentOpPlan({ ...currentOpPlan, activities: updatedActs });
        };
        reader.readAsBinaryString(file);
        e.target.value = null; // Reset input
    };

    // Updating Handlers for Modals
    const updateMasterPlanIntervention = (idx, field, val) => {
        const newInvs = [...currentPlan.interventions];
        newInvs[idx][field] = val;
        setCurrentPlan({...currentPlan, interventions: newInvs});
    };

    const updateOpPlanActivity = (idx, field, val) => {
        const newActs = [...currentOpPlan.activities];
        newActs[idx][field] = val;
        setCurrentOpPlan({...currentOpPlan, activities: newActs});
    };

    const handleSaveMasterPlan = async (e) => {
        if (e) e.preventDefault();
        if (!canEdit) return;
        await upsertMasterPlan(currentPlan);
        fetchMasterPlans(true);
        setIsEditingMatrix(false);
        setScheduleModalIdx(null);
        setSupportModalIdx(null);
    };

    const handleSaveOpPlan = async (e) => {
        if (e) e.preventDefault();
        if (!canEdit) return;
        let name = currentOpPlan.planType === PLAN_TYPES.QUARTERLY ? currentOpPlan.periodQuarter : 
                   currentOpPlan.planType === PLAN_TYPES.MONTHLY ? currentOpPlan.periodMonth : 
                   `${currentOpPlan.periodWeek} - ${currentOpPlan.periodMonth}`;
        
        await upsertOperationalPlan({ ...currentOpPlan, periodName: name });
        fetchOperationalPlans(true);
        setIsEditingOpPlan(false);
        setOpSupportModalIdx(null);
    };

    const handleSaveTracking = async (e) => {
        if (e) e.preventDefault();
        if (!canEdit) return;
        await upsertOperationalPlan(currentOpPlan);
        fetchOperationalPlans(true);
        setIsEditingTracking(false);
    };

    // Absolute, because it is going into WhatsApp.
    const planShareLink = (planId) => {
        const base = `${publicBaseUrl()}${window.location.pathname}`;
        return `${base}?view=planning&plan=${encodeURIComponent(planId)}`;
    };

    const sharePlan = async (plan) => {
        const link = planShareLink(plan.id);
        const title = `خطة ${plan.year} — ${plan.expectedOutcome || ''}`.trim();
        try {
            // The phone's own share sheet where there is one, so the link goes
            // straight into WhatsApp rather than through a clipboard the
            // operator then has to paste somewhere.
            if (navigator.share) {
                await navigator.share({ title, text: title, url: link });
                return;
            }
            await navigator.clipboard.writeText(link);
            notify('تم نسخ رابط الخطة. أرسله لأعضاء الفريق لتعبئتها.', 'success');
        } catch (e) {
            if (e?.name === 'AbortError') return;   // the operator closed the sheet
            console.error('Could not share the plan:', e);
            notify(`الرابط: ${link}`, 'info');
        }
    };

    // A plan opened from a shared link.
    //
    // Runs once the plans are in hand, and only once: without the ref, closing
    // the editor would drop straight back into it, because the id is still in
    // the address bar. The id is then cleared from the address so a refresh
    // does not reopen it either.
    useEffect(() => {
        if (openedFromLink.current || !rawPlans?.length) return;
        const wanted = new URLSearchParams(window.location.search).get('plan');
        if (!wanted) return;

        openedFromLink.current = true;
        const plan = rawPlans.find((x) => x.id === wanted && !x.isDeleted);
        if (plan) {
            setCurrentPlan(plan);
            setIsEditingMatrix(true);
        } else {
            notify('الخطة المطلوبة غير موجودة أو تم حذفها.', 'error');
        }

        const url = new URL(window.location.href);
        url.searchParams.delete('plan');
        // Keeps the history entry's page record so back still works.
        window.history.replaceState(window.history.state, '', url.toString());
    }, [rawPlans]);

    const openCreateMasterPlan = () => {
        setCurrentPlan({ 
            year: globalFilter.year, 
            expectedOutcome: OUTCOME_OPTIONS[0], 
            level: 'federal',
            interventions: [DEFAULT_INTERVENTION()] 
        }); 
        setIsEditingMatrix(true);
    };

    const openCreateOpPlan = (type) => {
        let base = { 
            planType: type, 
            year: globalFilter.year, 
            level: 'federal',
            activities: [] 
        };
        if (type === PLAN_TYPES.QUARTERLY) {
            base.periodQuarter = QUARTERS_LIST[0];
            // Strictly aggregate immediately on creation
            base.activities = mergeAggregatedQuarterlyActivities(base.periodQuarter, base.year, filteredOpPlans);
        }
        if (type === PLAN_TYPES.MONTHLY) base.periodMonth = MONTHS_LIST[0];
        if (type === PLAN_TYPES.WEEKLY) {
            base.periodMonth = MONTHS_LIST[0];
            base.periodWeek = WEEKS_LIST[0];
        }
        setCurrentOpPlan(base);
        setIsEditingOpPlan(true);
    };

    const handleEditOpPlan = (op) => {
        const enrichedOp = { ...op };

        if (op.planType === PLAN_TYPES.QUARTERLY) {
            // Strictly update amounts and list by enforcing what is retrieved from the monthly plans
            enrichedOp.activities = mergeAggregatedQuarterlyActivities(op.periodQuarter, op.year, filteredOpPlans);
        } else if (op.planType === PLAN_TYPES.MONTHLY) {
            const existingInvIds = new Set(enrichedOp.activities?.map(a => a.interventionId) || []);
            const newActivities = [];
            const childPlans = filteredOpPlans.filter(p => 
                p.planType === PLAN_TYPES.WEEKLY && 
                p.periodMonth === op.periodMonth && 
                p.year === op.year
            );
            
            childPlans.forEach(cp => {
                cp.activities?.forEach(act => {
                    if (!existingInvIds.has(act.interventionId)) {
                        newActivities.push({ ...act, id: `act_${Date.now()}_${Math.floor(Math.random() * 10000)}` });
                        existingInvIds.add(act.interventionId);
                    }
                });
            });
            enrichedOp.activities = [...(enrichedOp.activities || []), ...newActivities];
        }

        setCurrentOpPlan(enrichedOp);
        setIsEditingOpPlan(true);
    };

    const getFullPlanEvaluation = () => {
        let totalBudget = 0;
        let totalGap = 0;
        let totalActualCost = 0;

        const { outcome, axis } = evalFilters;

        const groupedData = [];

        filteredPlans.forEach(p => {
            if (outcome && p.expectedOutcome !== outcome) return;

            const outcomeGroup = {
                outcomeName: p.expectedOutcome || 'نتيجة غير محددة',
                rows: []
            };

            p.interventions?.forEach(inv => {
                if (axis && inv.axis !== axis) return;
                
                totalBudget += Number(inv.totalCost || 0);
                totalGap += calculateGap(inv);
                
                let targetAnnual = Number(inv.target || 0);

                let achievedQ1 = 0, achievedQ2 = 0, achievedQ3 = 0, achievedQ4 = 0;
                let actualCost = 0;

                filteredOpPlans.filter(op => op.planType === PLAN_TYPES.WEEKLY || op.planType === PLAN_TYPES.MONTHLY).forEach(opExec => {
                    let execQuarter = Object.keys(QUARTERS_MAP).find(q => QUARTERS_MAP[q].includes(opExec.periodMonth));

                    opExec.activities?.filter(a => a.interventionId === inv.id).forEach(a => {
                        const val = Number(a.achieved || 0);
                        if (execQuarter === 'الربع الاول') achievedQ1 += val;
                        if (execQuarter === 'الربع الثاني') achievedQ2 += val;
                        if (execQuarter === 'الربع الثالث') achievedQ3 += val;
                        if (execQuarter === 'الربع الرابع') achievedQ4 += val;
                        actualCost += Number(a.actualCost || 0);
                    });
                });
                
                totalActualCost += actualCost;

                outcomeGroup.rows.push({
                    id: inv.id,
                    type: 'مخطط',
                    axis: inv.axis,
                    name: inv.name,
                    indicator: inv.indicator,
                    target: inv.target,
                    targetAnnual,
                    achievedQ1, achievedQ2, achievedQ3, achievedQ4,
                    achievedH1: achievedQ1 + achievedQ2,
                    achievedAnnual: achievedQ1 + achievedQ2 + achievedQ3 + achievedQ4,
                    budget: inv.totalCost,
                    actualCost
                });
            });

            if (outcomeGroup.rows.length > 0) {
                groupedData.push(outcomeGroup);
            }
        });

        const unplannedMap = {};
        filteredOpPlans.forEach(op => {
            op.activities?.filter(a => a.isUnplanned).forEach(a => {
                if (axis && a.axis !== axis) return; 
                
                let execQuarter = Object.keys(QUARTERS_MAP).find(q => QUARTERS_MAP[q].includes(op.periodMonth));
                if (op.planType === PLAN_TYPES.QUARTERLY) execQuarter = op.periodQuarter;

                if (!unplannedMap[a.interventionId]) {
                    unplannedMap[a.interventionId] = {
                        id: a.interventionId,
                        type: 'غير مخطط',
                        axis: a.axis || 'غير محدد',
                        name: a.name || 'نشاط غير مخطط',
                        indicator: a.indicator || '-',
                        target: 0,
                        targetAnnual: 0,
                        achievedQ1: 0, achievedQ2: 0, achievedQ3: 0, achievedQ4: 0,
                        achievedH1: 0, achievedAnnual: 0,
                        budget: 0, actualCost: 0
                    };
                }
                
                const r = unplannedMap[a.interventionId];
                const targetVal = Number(a.target || 0);
                const budgetVal = Number(a.totalCost || 0);

                if (op.planType === PLAN_TYPES.MONTHLY || op.planType === PLAN_TYPES.QUARTERLY || (op.planType === PLAN_TYPES.WEEKLY && r.target === 0)) {
                     r.target += targetVal;
                     r.targetAnnual += targetVal;
                     r.budget += budgetVal;
                     totalBudget += budgetVal;
                     totalGap += calculateGap(a);
                }
                
                if (op.planType === PLAN_TYPES.WEEKLY || op.planType === PLAN_TYPES.MONTHLY) {
                    const val = Number(a.achieved || 0);
                    if (execQuarter === 'الربع الاول') r.achievedQ1 += val;
                    if (execQuarter === 'الربع الثاني') r.achievedQ2 += val;
                    if (execQuarter === 'الربع الثالث') r.achievedQ3 += val;
                    if (execQuarter === 'الربع الرابع') r.achievedQ4 += val;

                    r.achievedAnnual += val;
                    r.actualCost += Number(a.actualCost || 0);
                    totalActualCost += Number(a.actualCost || 0);
                }
            });
        });

        // Compute H1 for unplanned
        Object.values(unplannedMap).forEach(r => {
            r.achievedH1 = r.achievedQ1 + r.achievedQ2;
        });

        const unplannedRows = Object.values(unplannedMap);

        if (unplannedRows.length > 0) {
            groupedData.push({
                outcomeName: 'أنشطة مستحدثة (خارج النتيجة / غير مخططة)',
                rows: unplannedRows
            });
        }

        // Sort achievement higher to lower
        groupedData.forEach(group => {
            group.rows.sort((a, b) => {
                const percA = a.targetAnnual > 0 ? (a.achievedAnnual / a.targetAnnual) : 0;
                const percB = b.targetAnnual > 0 ? (b.achievedAnnual / b.targetAnnual) : 0;
                return percB - percA; 
            });
        });

        let totalActivities = 0;
        let fullyCompleted = 0;
        let partiallyCompleted = 0;
        let notImplemented = 0;

        groupedData.forEach(group => {
            group.rows.forEach(row => {
                totalActivities++;
                const p = row.targetAnnual > 0 ? (row.achievedAnnual / row.targetAnnual) * 100 : 0;
                if (p >= 100) fullyCompleted++;
                else if (p > 0) partiallyCompleted++;
                else notImplemented++;
            });
        });

        const meanPerMonth = totalActivities > 0 ? (totalActivities / 12).toFixed(1) : 0;

        return { 
            groupedData, totalBudget, totalGap, totalActualCost, 
            totalActivities, meanPerMonth, fullyCompleted, partiallyCompleted, notImplemented 
        };
    };

    const FormattedAchieved = ({ achieved, target }) => {
        const p = target > 0 ? Math.round((achieved / target) * 100) : 0;
        return (
            <div className="flex flex-col items-center justify-center gap-1.5">
                <div className="flex items-center gap-1">
                    <span className="font-bold text-gray-800 text-sm">{achieved}</span>
                    <span className={`text-xs font-bold px-1 rounded-sm ${p >= 100 ? 'bg-green-100 text-green-700' : p > 0 ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-500'}`}>
                        {p}%
                    </span>
                </div>
                <div className="w-12 bg-gray-200 rounded-full h-1 mt-0.5 opacity-60">
                    <div className={`h-1 rounded-full ${p >= 100 ? 'bg-green-500' : 'bg-orange-500'}`} style={{ width: `${Math.min(p, 100)}%` }}></div>
                </div>
            </div>
        );
    };

    const exportEvaluationPDF = (evalData) => {
        const doc = new jsPDF('landscape', 'mm', 'a4');
        doc.addFileToVFS('Amiri-Regular.ttf', amiriFontBase64);
        doc.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
        doc.setFont('Amiri');

        const pageWidth = doc.internal.pageSize.getWidth();
        
        doc.setFontSize(18);
        doc.text(`تقرير التقييم: ${globalFilter.year} - خطة قومية`, pageWidth - 14, 15, { align: 'right' });
        
        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text(`إجمالي الأنشطة المشمولة: ${evalData.totalActivities}`, pageWidth - 14, 25, { align: 'right' });
        doc.text(`إجمالي الميزانية: ${evalData.totalBudget.toLocaleString()}`, pageWidth - 70, 25, { align: 'right' });
        doc.text(`المنصرف الفعلي: ${evalData.totalActualCost.toLocaleString()}`, pageWidth - 130, 25, { align: 'right' });
        
        const head = [['المنصرف الفعلي', 'الميزانية السنوية', 'سنوي', 'نصف سنوي', 'الربع الرابع', 'الربع الثالث', 'الربع الثاني', 'الربع الاول', 'المستهدف السنوي', 'النوع', 'المحور', 'النشاط']];
        
        const body = [];
        evalData.groupedData.forEach(group => {
            body.push([{ content: `النتيجة المتوقعة: ${group.outcomeName}`, colSpan: 12, styles: { halign: 'right', fillColor: [224, 242, 254], textColor: [12, 74, 110], fontStyle: 'bold' } }]);
            
            group.rows.forEach(row => {
                let typeText = row.type === 'غير مخطط' ? 'غير مخطط' : 'مخطط';
                
                body.push([
                    row.actualCost.toLocaleString(),
                    row.budget.toLocaleString(),
                    row.achievedAnnual.toString(),
                    row.achievedH1.toString(),
                    row.achievedQ4.toString(),
                    row.achievedQ3.toString(),
                    row.achievedQ2.toString(),
                    row.achievedQ1.toString(),
                    row.targetAnnual.toString(),
                    typeText,
                    row.axis,
                    row.name
                ]);
            });
        });

        autoTable(doc, {
            head: head,
            body: body,
            startY: 32,
            theme: 'grid',
            styles: { font: 'Amiri', fontStyle: 'normal', halign: 'right', fontSize: 8, cellPadding: 2, textColor: [30, 41, 59] },
            headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], halign: 'center', fontStyle: 'bold' },
            columnStyles: {
                11: { halign: 'right', cellWidth: 50 }, 
                10: { halign: 'center', cellWidth: 15 },  
                9: { halign: 'center' }, 
                8: { halign: 'center', textColor: [67, 56, 202] }, 
                7: { halign: 'center' }, 
                6: { halign: 'center' }, 
                5: { halign: 'center' }, 
                4: { halign: 'center' }, 
                3: { halign: 'center' }, 
                2: { halign: 'center', textColor: [21, 128, 61] }, 
                1: { halign: 'center' }, 
                0: { halign: 'center', textColor: [185, 28, 28] } 
            },
            didParseCell: (data) => {
                data.cell.styles.font = 'Amiri';
            }
        });

        doc.save(`Evaluation_Report_${globalFilter.year}.pdf`);
    };

    const exportEvaluationExcel = (evalData) => {
        const rows = [];
        
        rows.push({
            'النتيجة المتوقعة': `تقرير تقييم الخطة الشامل (${globalFilter.year})`,
            'النشاط': '', 'المحور': '', 'النوع': '', 'المستهدف السنوي': '', 'الربع الاول': '', 'الربع الثاني': '', 'الربع الثالث': '', 'الربع الرابع': '', 'إنجاز نصف سنوي': '', 'إنجاز سنوي': '', 'الميزانية السنوية': '', 'المنصرف الفعلي': ''
        });
        rows.push({});

        evalData.groupedData.forEach(group => {
            rows.push({
                'النتيجة المتوقعة': `النتيجة: ${group.outcomeName}`,
                'النشاط': '', 'المحور': '', 'النوع': '', 'المستهدف السنوي': '', 'الربع الاول': '', 'الربع الثاني': '', 'الربع الثالث': '', 'الربع الرابع': '', 'إنجاز نصف سنوي': '', 'إنجاز سنوي': '', 'الميزانية السنوية': '', 'المنصرف الفعلي': ''
            });

            group.rows.forEach(row => {
                rows.push({
                    'النتيجة المتوقعة': '', 
                    'النشاط': row.name,
                    'المحور': row.axis,
                    'النوع': row.type,
                    'المستهدف السنوي': row.targetAnnual,
                    'الربع الاول': row.achievedQ1,
                    'الربع الثاني': row.achievedQ2,
                    'الربع الثالث': row.achievedQ3,
                    'الربع الرابع': row.achievedQ4,
                    'إنجاز نصف سنوي': row.achievedH1,
                    'إنجاز سنوي': row.achievedAnnual,
                    'الميزانية السنوية': row.budget,
                    'المنصرف الفعلي': row.actualCost
                });
            });
        });

        if (rows.length === 0) {
            notify("لا توجد بيانات لتصديرها");
            return;
        }

        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!views'] = [{ rightToLeft: true }];
        ws['!cols'] = [ { wch: 40 }, { wch: 50 }, { wch: 15 }, { wch: 10 }, { wch: 15 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 15 }, { wch: 15 }, { wch: 20 }, { wch: 20 } ];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "تقرير التقييم الشامل");
        XLSX.writeFile(wb, `Evaluation_Report_${globalFilter.year}.xlsx`);
    };

    // ==========================================
    // EDIT MODALS (MATRIX, OP PLAN, TRACKING)
    // ==========================================
    if (isEditingMatrix && currentPlan) {
        return (
            <div className="fixed inset-0 z-40 bg-gray-100 flex flex-col" dir="rtl">
                <div className="bg-white shadow px-4 sm:px-6 py-3 flex flex-col sm:flex-row justify-between items-start sm:items-center shrink-0 border-b gap-3">
                    <div>
                        <h2 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2"><Briefcase className="text-sky-600"/> إدخال مصفوفة الخطة السنوية الاستراتيجية</h2>
                        <p className="text-xs sm:text-sm text-gray-500 mt-1">يتم إدخال الجدولة وتفاصيل الدعم بالضغط على الخلايا المخصصة لفتح نوافذ الإدخال.</p>
                    </div>
                    <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                        <Button type="button" variant="secondary" onClick={downloadMasterPlanTemplate} className="flex-1 sm:flex-none">
                            <Download size={14} className="ms-1" /> تنزيل القالب
                        </Button>
                        <Button type="button" variant="secondary" onClick={() => setImportOpen(true)} className="flex-1 sm:flex-none">
                            <Upload size={14} className="ms-1" /> رفع Excel
                        </Button>
                        {currentPlan.id && (
                            <Button type="button" variant="secondary" className="flex-1 sm:flex-none" onClick={() => sharePlan(currentPlan)}>
                                <Share2 size={14} className="ms-1" /> مشاركة
                            </Button>
                        )}
                        <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => leaveForm(() => setIsEditingMatrix(false))}><X size={16} className="ms-1"/> إغلاق</Button>
                        <Button className="flex-1 sm:flex-none" onClick={handleSaveMasterPlan}><Save size={16} className="ms-1"/> حفظ المصفوفة</Button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 sm:p-4 relative">
                    <div className="bg-white rounded-lg shadow-sm border mb-4 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                        <FormGroup label="السنة">
                            <Select value={currentPlan.year} onChange={(e) => setCurrentPlan({...currentPlan, year: Number(e.target.value)})} className="font-bold border-sky-300 w-full">
                                {YEAR_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                            </Select>
                        </FormGroup>
                        <FormGroup label="النتيجة المتوقعة (الأساس)">
                            <Select value={currentPlan.expectedOutcome} onChange={(e) => setCurrentPlan({...currentPlan, expectedOutcome: e.target.value})} className="font-bold border-sky-300 w-full">
                                {OUTCOME_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                            </Select>
                        </FormGroup>
                    </div>

                    <div className="hidden lg:block bg-white border shadow-sm w-full relative overflow-x-auto rounded-t-lg">
                        <table className="w-full table-fixed border-collapse text-xs text-right whitespace-normal min-w-[900px]">
                            <thead className="bg-slate-800 text-white font-bold">
                                <tr>
                                    <th className="w-[8%] p-1.5 border border-slate-600">المحور</th>
                                    <th className="w-[15%] p-1.5 border border-slate-600">النشاط</th>
                                    <th className="w-[12%] p-1.5 border border-slate-600">المؤشر</th>
                                    <th className="w-[5%] p-1.5 border border-slate-600 text-center">الأساس</th>
                                    <th className="w-[5%] p-1.5 border border-slate-600 text-center">الهدف</th>
                                    <th className="w-[8%] p-1.5 border border-slate-600 text-center bg-green-900">الجدولة</th>
                                    <th className="w-[8%] p-1.5 border border-slate-600 text-center">التكلفة الإجمالية</th>
                                    <th className="w-[10%] p-1.5 border border-slate-600 text-center bg-indigo-900">مصادر التمويل</th>
                                    <th className="w-[8%] p-1.5 border border-slate-600 text-center bg-red-900">العجز (Gap)</th>
                                    <th className="w-[16%] p-1.5 border border-slate-600 text-center">ملاحظات</th>
                                    <th className="w-[5%] p-1.5 border border-slate-600 text-center">حذف</th>
                                </tr>
                            </thead>
                            <tbody>
                                {currentPlan.interventions?.map((inv, idx) => {
                                    const gap = calculateGap(inv);
                                    const totalSupport = (Number(inv.govValue)||0) + (Number(inv.extValue1)||0) + (Number(inv.extValue2)||0) + (Number(inv.extValue3)||0);
                                    const update = (field, val) => updateMasterPlanIntervention(idx, field, val);
                                    
                                    const cellClass = "p-0 border border-slate-300 relative focus-within:ring-1 focus-within:ring-sky-500 focus-within:z-10 align-top";
                                    const inputClass = "w-full h-full min-h-[32px] px-1 py-1 bg-transparent border-0 outline-none text-right whitespace-normal break-words resize-none overflow-hidden";
                                    
                                    return (
                                    <tr key={inv.id} className="hover:bg-sky-50 transition-colors bg-white">
                                        <td className={cellClass}><select className={`${inputClass} text-xs`} value={inv.axis} onChange={(e) => update('axis', e.target.value)}>{AXIS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}</select></td>
                                        <td className={cellClass}><textarea className={`${inputClass} font-bold h-full`} rows={2} value={inv.name} onChange={(e) => update('name', e.target.value)} placeholder="نشاط..." required /></td>
                                        <td className={cellClass}><SelectWithOther options={INDICATOR_OPTIONS} value={inv.indicator} onChange={(val) => update('indicator', val)} placeholder="- اختر مؤشر -" otherLabel="اخرى حدد" /></td>
                                        <td className={cellClass}><input type="number" inputMode="decimal" className={`${inputClass} text-center`} value={inv.baseline} onChange={(e) => update('baseline', e.target.value)} /></td>
                                        <td className={cellClass}><input type="number" inputMode="decimal" className={`${inputClass} text-center font-bold`} value={inv.target} onChange={(e) => update('target', e.target.value)} /></td>
                                        
                                        <td className={`${cellClass} text-center align-middle bg-green-50/50 p-1`}>
                                            <button type="button" onClick={() => setScheduleModalIdx(idx)} className="w-full min-h-[30px] rounded text-xs font-bold text-green-700 bg-white border border-green-300 hover:bg-green-100 transition-colors shadow-sm cursor-pointer">
                                                {inv.q1 || inv.q2 || inv.q3 || inv.q4 ? 
                                                    [inv.q1&&'ر1', inv.q2&&'ر2', inv.q3&&'ر3', inv.q4&&'ر4'].filter(Boolean).join('، ') 
                                                    : '+ الجدولة'}
                                            </button>
                                        </td>
                                        
                                        <td className={cellClass}><input type="number" inputMode="decimal" className={`${inputClass} text-center font-bold bg-gray-50`} value={inv.totalCost} onChange={(e) => update('totalCost', e.target.value)} /></td>
                                        
                                        <td className={`${cellClass} text-center align-middle bg-indigo-50/30 p-1`}>
                                            <button type="button" onClick={() => setSupportModalIdx(idx)} className="w-full min-h-[30px] rounded text-xs font-bold text-indigo-700 bg-white border border-indigo-300 hover:bg-indigo-100 transition-colors shadow-sm cursor-pointer">
                                                {totalSupport > 0 ? `دعم (${totalSupport.toLocaleString()})` : '+ إضافة تمويل'}
                                            </button>
                                        </td>

                                        <td className={`p-1 border border-slate-300 text-center font-bold align-middle ${gap > 0 ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'}`}>
                                            {gap.toLocaleString()}
                                        </td>

                                        <td className={cellClass}>
                                            <textarea className={`${inputClass} text-xs h-full`} rows={2} value={inv.notes || ''} onChange={(e) => update('notes', e.target.value)} placeholder="ملاحظات..." />
                                        </td>

                                        <td className="p-1 border border-slate-300 text-center align-middle">
                                            <button type="button" onClick={() => setCurrentPlan({...currentPlan, interventions: currentPlan.interventions.filter(i => i.id !== inv.id)})} className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 rounded transition shadow-sm border border-transparent hover:border-red-200">
                                                <Trash2 size={16}/>
                                            </button>
                                        </td>
                                    </tr>
                                )})}
                            </tbody>
                        </table>
                    </div>
                    <div className="hidden lg:flex p-2 border border-t-0 border-slate-300 bg-slate-50 justify-center rounded-b-lg">
                        <Button type="button" size="sm" variant="secondary" onClick={() => setCurrentPlan({...currentPlan, interventions: [...(currentPlan.interventions||[]), DEFAULT_INTERVENTION()]})}><Plus size={16} className="ms-1"/> إضافة نشاط جديد</Button>
                    </div>

                    {/* The same plan, as cards, for a phone.
                        The matrix is eleven columns and 900px wide at its
                        narrowest, which on a phone is a horizontal scroll
                        through a wall of inputs. A shared plan is meant to be
                        filled in by team members wherever they are, so below
                        the laptop width every activity becomes a card with its
                        fields stacked and labelled. Both read and write the
                        same state — this is a layout, not a second editor. */}
                    <div className="lg:hidden space-y-3">
                        {currentPlan.interventions?.map((inv, idx) => {
                            const gap = calculateGap(inv);
                            const totalSupport = (Number(inv.govValue) || 0) + (Number(inv.extValue1) || 0)
                                + (Number(inv.extValue2) || 0) + (Number(inv.extValue3) || 0);
                            const update = (field, val) => updateMasterPlanIntervention(idx, field, val);
                            const quarters = [inv.q1 && 'ر1', inv.q2 && 'ر2', inv.q3 && 'ر3', inv.q4 && 'ر4']
                                .filter(Boolean).join('، ');
                            const field = "w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500";

                            return (
                                <div key={inv.id} className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                                    <div className="flex items-center gap-2 px-3 py-2 bg-slate-800 text-white">
                                        <span className="w-6 h-6 rounded-full bg-white/15 grid place-items-center text-xs font-bold shrink-0">
                                            {idx + 1}
                                        </span>
                                        <span className="flex-1 text-xs font-bold truncate">
                                            {inv.name || 'نشاط جديد'}
                                        </span>
                                        <button type="button" onClick={() => setCurrentPlan({ ...currentPlan, interventions: currentPlan.interventions.filter((x) => x.id !== inv.id) })}
                                            className="p-1.5 rounded hover:bg-white/15 text-red-300" title="حذف النشاط">
                                            <Trash2 size={16} />
                                        </button>
                                    </div>

                                    <div className="p-3 space-y-3">
                                        <label className="block">
                                            <span className="block text-xs font-bold text-gray-600 mb-1">النشاط</span>
                                            <textarea className={field} rows={2} value={inv.name}
                                                onChange={(e) => update('name', e.target.value)} placeholder="نشاط..." />
                                        </label>

                                        <div className="grid grid-cols-2 gap-3">
                                            <label className="block">
                                                <span className="block text-xs font-bold text-gray-600 mb-1">المحور</span>
                                                <select className={field} value={inv.axis} onChange={(e) => update('axis', e.target.value)}>
                                                    {AXIS_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                                                </select>
                                            </label>
                                            <label className="block">
                                                <span className="block text-xs font-bold text-gray-600 mb-1">المؤشر</span>
                                                <SelectWithOther options={INDICATOR_OPTIONS} value={inv.indicator}
                                                    onChange={(val) => update('indicator', val)}
                                                    placeholder="- اختر مؤشر -" otherLabel="اخرى حدد" />
                                            </label>
                                        </div>

                                        <div className="grid grid-cols-3 gap-3">
                                            <label className="block">
                                                <span className="block text-xs font-bold text-gray-600 mb-1">الأساس</span>
                                                <input type="number" inputMode="numeric" className={`${field} text-center`}
                                                    value={inv.baseline} onChange={(e) => update('baseline', e.target.value)} />
                                            </label>
                                            <label className="block">
                                                <span className="block text-xs font-bold text-gray-600 mb-1">الهدف</span>
                                                <input type="number" inputMode="numeric" className={`${field} text-center font-bold`}
                                                    value={inv.target} onChange={(e) => update('target', e.target.value)} />
                                            </label>
                                            <label className="block">
                                                <span className="block text-xs font-bold text-gray-600 mb-1">التكلفة</span>
                                                <input type="number" inputMode="numeric" className={`${field} text-center font-bold bg-gray-50`}
                                                    value={inv.totalCost} onChange={(e) => update('totalCost', e.target.value)} />
                                            </label>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3">
                                            <button type="button" onClick={() => setScheduleModalIdx(idx)}
                                                className="rounded-lg border border-green-300 bg-green-50 px-3 py-2.5 text-xs font-bold text-green-800 text-right">
                                                <span className="block text-xs text-green-600 font-normal">الجدولة</span>
                                                {quarters || '+ اختر الأرباع'}
                                            </button>
                                            <button type="button" onClick={() => setSupportModalIdx(idx)}
                                                className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2.5 text-xs font-bold text-indigo-800 text-right">
                                                <span className="block text-xs text-indigo-600 font-normal">مصادر التمويل</span>
                                                {totalSupport > 0 ? totalSupport.toLocaleString('en-US') : '+ إضافة تمويل'}
                                            </button>
                                        </div>

                                        <div className={`rounded-lg px-3 py-2 text-sm font-bold flex justify-between ${gap > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
                                            <span className="font-normal text-xs self-center">العجز (Gap)</span>
                                            <span>{gap.toLocaleString('en-US')}</span>
                                        </div>

                                        <label className="block">
                                            <span className="block text-xs font-bold text-gray-600 mb-1">ملاحظات</span>
                                            <textarea className={field} rows={2} value={inv.notes || ''}
                                                onChange={(e) => update('notes', e.target.value)} placeholder="ملاحظات..." />
                                        </label>
                                    </div>
                                </div>
                            );
                        })}

                        <Button type="button" variant="secondary" className="w-full justify-center border-dashed border-2 border-sky-300 text-sky-700"
                            onClick={() => setCurrentPlan({ ...currentPlan, interventions: [...(currentPlan.interventions || []), DEFAULT_INTERVENTION()] })}>
                            <Plus size={16} className="ms-1" /> إضافة نشاط جديد
                        </Button>
                    </div>


                    <PlanImportModal
                        isOpen={importOpen}
                        onClose={() => setImportOpen(false)}
                        onImport={applyImportedInterventions}
                        existing={currentPlan.interventions || []}
                    />

                    {/* Matrix Pop-ups */}
                    {scheduleModalIdx !== null && (
                        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in zoom-in-95">
                            <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col border border-slate-200">
                                <div className="bg-slate-800 p-3.5 flex justify-between items-center text-white border-b border-slate-700">
                                    <h3 className="font-bold flex items-center gap-2"><Calendar size={18} className="text-green-400"/> جدولة النشاط (الأرباع)</h3>
                                    <button type="button" onClick={() => setScheduleModalIdx(null)} className="text-slate-300 hover:text-white bg-slate-700/50 hover:bg-slate-700 p-1 rounded-full transition-colors"><X size={18}/></button>
                                </div>
                                <div className="p-6">
                                    <div className="grid grid-cols-2 gap-4">
                                        {['q1', 'q2', 'q3', 'q4'].map((q, i) => (
                                            <label key={q} className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all ${currentPlan.interventions[scheduleModalIdx][q] ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:border-green-300'}`}>
                                                <input type="checkbox" className="w-5 h-5 accent-green-600 rounded" 
                                                    checked={currentPlan.interventions[scheduleModalIdx][q]}
                                                    onChange={(e) => updateMasterPlanIntervention(scheduleModalIdx, q, e.target.checked)}
                                                />
                                                <span className={`font-bold ${currentPlan.interventions[scheduleModalIdx][q] ? 'text-green-800' : 'text-gray-700'}`}>الربع {i+1}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                                <div className="bg-slate-50 p-3 border-t border-slate-200 flex justify-end">
                                    <Button type="button" onClick={() => setScheduleModalIdx(null)} className="px-6">تأكيد الجدولة</Button>
                                </div>
                            </div>
                        </div>
                    )}

                    {supportModalIdx !== null && (
                        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in zoom-in-95">
                            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col border border-slate-200">
                                <div className="bg-indigo-900 p-3.5 flex justify-between items-center text-white border-b border-indigo-800">
                                    <h3 className="font-bold flex items-center gap-2"><Briefcase size={18} className="text-indigo-300"/> مصادر الدعم والتمويل</h3>
                                    <button type="button" onClick={() => setSupportModalIdx(null)} className="text-indigo-200 hover:text-white bg-indigo-800/50 hover:bg-indigo-800 p-1 rounded-full transition-colors"><X size={18}/></button>
                                </div>
                                <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto bg-slate-50/50">
                                    <div className="bg-blue-50/50 p-4 rounded-lg border border-blue-200 shadow-sm">
                                        <h4 className="font-bold text-blue-800 mb-3 text-sm flex items-center gap-2">الدعم الحكومي (مشاريع الدولة)</h4>
                                        <div className="grid grid-cols-5 gap-3">
                                            <div className="col-span-3">
                                                <label className="text-xs text-gray-500 font-bold mb-1 block">اسم المشروع</label>
                                                <SelectWithOther options={GOV_PROJECT_OPTIONS} value={currentPlan.interventions[supportModalIdx].govSource} onChange={(val) => updateMasterPlanIntervention(supportModalIdx, 'govSource', val)} placeholder="- اختر أو اكتب -" />
                                            </div>
                                            <div className="col-span-2">
                                                <label className="text-xs text-gray-500 font-bold mb-1 block">القيمة (المبلغ)</label>
                                                <input type="number" inputMode="decimal" className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm font-bold text-blue-700 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none text-start" dir="ltr" value={currentPlan.interventions[supportModalIdx].govValue} onChange={(e) => updateMasterPlanIntervention(supportModalIdx, 'govValue', e.target.value)} placeholder="0" />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="space-y-3">
                                        <h4 className="font-bold text-orange-800 text-sm mb-1 px-1">دعم الشركاء والمنظمات</h4>
                                        {[1, 2, 3].map(num => (
                                            <div key={num} className="bg-orange-50/50 p-3.5 rounded-lg border border-orange-200 shadow-sm flex flex-col sm:flex-row gap-3 items-end">
                                                <div className="flex-1 w-full">
                                                    <label className="text-xs text-gray-500 font-bold mb-1 block">الشريك {num}</label>
                                                    <SelectWithOther options={PARTNER_SUPPORT_OPTIONS} value={currentPlan.interventions[supportModalIdx][`extSource${num}`]} onChange={(val) => updateMasterPlanIntervention(supportModalIdx, `extSource${num}`, val)} placeholder="- اختر الشريك -" />
                                                </div>
                                                <div className="w-full sm:w-1/3">
                                                    <label className="text-xs text-gray-500 font-bold mb-1 block">قيمة الدعم</label>
                                                    <input type="number" inputMode="decimal" className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm font-bold text-orange-700 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none text-start" dir="ltr" value={currentPlan.interventions[supportModalIdx][`extValue${num}`]} onChange={(e) => updateMasterPlanIntervention(supportModalIdx, `extValue${num}`, e.target.value)} placeholder="0" />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="bg-white p-4 border-t border-slate-200 flex justify-between items-center shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-10 relative">
                                     <div className="flex flex-col">
                                        <span className="text-xs text-gray-500 font-bold">العجز المتبقي (Gap)</span>
                                        <span className={`font-bold text-lg ${calculateGap(currentPlan.interventions[supportModalIdx]) > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                            {calculateGap(currentPlan.interventions[supportModalIdx]).toLocaleString()}
                                        </span>
                                     </div>
                                    <Button type="button" onClick={() => setSupportModalIdx(null)} className="px-6">حفظ ومتابعة</Button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (isEditingOpPlan && currentOpPlan) {
        return (
            <div className="fixed inset-0 z-40 bg-gray-100 flex flex-col" dir="rtl">
                <div className="bg-white shadow px-4 sm:px-6 py-3 flex flex-col sm:flex-row justify-between items-start sm:items-center shrink-0 border-b gap-3">
                    <div>
                        <h2 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2"><Calendar className="text-sky-600"/> إعداد خطة العمل التشغيلية - {currentOpPlan.planType}</h2>
                        <p className="text-xs sm:text-sm text-gray-500 mt-1">يتم إدخال مصادر التمويل والدعم لكل نشاط عبر النوافذ المنبثقة.</p>
                    </div>
                    <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                        <Button type="button" variant="secondary" onClick={downloadOpPlanTemplate} className="flex-1 sm:flex-none">
                            <Download size={14} className="ms-1" /> تنزيل القالب
                        </Button>
                        <label className="cursor-pointer inline-flex items-center justify-center rounded-md text-sm font-bold transition-colors bg-white text-gray-700 hover:bg-gray-50 border border-gray-300 h-9 px-3 flex-1 sm:flex-none">
                            <Upload size={14} className="ms-1" /> رفع Excel
                            <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleOpPlanUpload} />
                        </label>
                        <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => leaveForm(() => setIsEditingOpPlan(false))}><X size={16} className="ms-1"/> إغلاق</Button>
                        <Button className="flex-1 sm:flex-none" onClick={handleSaveOpPlan}><Save size={16} className="ms-1"/> حفظ الخطة</Button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 sm:p-4 space-y-4 sm:space-y-6 relative">
                    
                    {/* TOP SECTION: YEAR & PERIOD BEFORE START OF FORM */}
                    <div className="bg-white p-4 rounded-lg border border-sky-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                        <FormGroup label="نوع الخطة">
                            <div className="font-bold text-indigo-800 p-2 bg-indigo-50 rounded text-center border border-indigo-200">{currentOpPlan.planType}</div>
                        </FormGroup>
                        <FormGroup label="السنة">
                            <Select value={currentOpPlan.year} onChange={(e) => handleOpPlanFieldChange('year', Number(e.target.value))} className="font-bold border-sky-300">
                                {YEAR_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                            </Select>
                        </FormGroup>

                        {currentOpPlan.planType === PLAN_TYPES.QUARTERLY && (
                            <FormGroup label="الربع">
                                <Select value={currentOpPlan.periodQuarter} onChange={(e) => handleOpPlanFieldChange('periodQuarter', e.target.value)} className="font-bold border-sky-300">
                                    <option value="">-- اختر --</option>
                                    {QUARTERS_LIST.map(o => <option key={o} value={o}>{o}</option>)}
                                </Select>
                            </FormGroup>
                        )}
                        {(currentOpPlan.planType === PLAN_TYPES.MONTHLY || currentOpPlan.planType === PLAN_TYPES.WEEKLY) && (
                            <FormGroup label="الشهر">
                                <Select value={currentOpPlan.periodMonth} onChange={(e) => handleOpPlanFieldChange('periodMonth', e.target.value)} className="font-bold border-sky-300">
                                    <option value="">-- اختر --</option>
                                    {MONTHS_LIST.map(o => <option key={o} value={o}>{o}</option>)}
                                </Select>
                            </FormGroup>
                        )}
                        {currentOpPlan.planType === PLAN_TYPES.WEEKLY && (
                            <FormGroup label="الأسبوع">
                                <Select value={currentOpPlan.periodWeek} onChange={(e) => handleOpPlanFieldChange('periodWeek', e.target.value)} className="font-bold border-sky-300">
                                    <option value="">-- اختر --</option>
                                    {WEEKS_LIST.map(o => <option key={o} value={o}>{o}</option>)}
                                </Select>
                            </FormGroup>
                        )}
                    </div>

                    <div className="bg-white rounded-lg border shadow-sm w-full relative">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-3 border-b bg-gray-50 gap-2">
                            <h4 className="font-bold text-gray-700 text-sm sm:text-base">تحديد الأنشطة والميزانية للفترة المحددة</h4>
                            <Button type="button" size="sm" className="w-full sm:w-auto" onClick={() => setCurrentOpPlan({...currentOpPlan, activities: [...(currentOpPlan.activities||[]), DEFAULT_OP_ACTIVITY()]})}>
                                <Plus size={16} className="ms-1"/> إضافة نشاط
                            </Button>
                        </div>
                        
                        <div className="overflow-x-auto w-full pb-16">
                            <table className="w-full table-fixed border-collapse text-xs text-right whitespace-normal min-w-[1000px]">
                                <thead className="bg-slate-800 text-white font-bold">
                                    <tr>
                                        <th className="w-[6%] p-1.5 border border-slate-600 text-center">النوع</th>
                                        <th className="w-[14%] p-1.5 border border-slate-600 text-center">الخطة / المحور</th>
                                        <th className="w-[18%] p-1.5 border border-slate-600 text-center">النشاط</th>
                                        <th className="w-[12%] p-1.5 border border-slate-600 text-center text-xs">المؤسسات المستهدفة</th>
                                        <th className="w-[10%] p-1.5 border border-slate-600 text-center">المؤشر</th>
                                        <th className="w-[6%] p-1.5 border border-slate-600 text-center">الهدف</th>
                                        <th className="w-[8%] p-1.5 border border-slate-600 text-center">التكلفة الإجمالية</th>
                                        <th className="w-[8%] p-1.5 border border-slate-600 text-center bg-indigo-900">مصادر التمويل</th>
                                        <th className="w-[6%] p-1.5 border border-slate-600 text-center bg-red-900">العجز</th>
                                        <th className="w-[12%] p-1.5 border border-slate-600 text-center">ملاحظات</th>
                                        <th className="w-[5%] p-1.5 border border-slate-600 text-center">حذف</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {currentOpPlan.activities?.map((act, idx) => {
                                        const gap = calculateGap(act);
                                        const totalSupport = (Number(act.govValue)||0) + (Number(act.extValue1)||0) + (Number(act.extValue2)||0) + (Number(act.extValue3)||0);
                                        const update = (field, val) => updateOpPlanActivity(idx, field, val);
                                        
                                        const cellClass = "p-0 border border-slate-300 relative focus-within:ring-1 focus-within:ring-sky-500 focus-within:z-10 align-top";
                                        const inputClass = "w-full h-full min-h-[32px] px-1 py-1 bg-transparent border-0 outline-none text-right whitespace-normal break-words resize-none overflow-hidden";
                                        
                                        const availableMasterPlans = getAvailableMasterPlans();
                                        const availableInvs = getAvailableInterventions(act);

                                        return (
                                            <tr key={act.id} className={`hover:bg-slate-50 transition-colors ${act.isUnplanned ? 'bg-amber-50/30' : 'bg-white'}`}>
                                                <td className={`${cellClass} text-center align-middle p-1`}>
                                                    <label className="flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer text-amber-700">
                                                        <input type="checkbox" className="w-4 h-4 cursor-pointer rounded" checked={act.isUnplanned} onChange={(e) => {
                                                            const newActs = [...currentOpPlan.activities];
                                                            newActs[idx].isUnplanned = e.target.checked;
                                                            if(e.target.checked) {
                                                                newActs[idx].masterPlanId = '';
                                                                newActs[idx].interventionId = `unp_${Date.now()}_${idx}`;
                                                            } else {
                                                                newActs[idx].interventionId = '';
                                                            }
                                                            setCurrentOpPlan({...currentOpPlan, activities: newActs});
                                                        }} />
                                                        غير مخطط
                                                    </label>
                                                </td>

                                                <td className={cellClass}>
                                                    {act.isUnplanned ? (
                                                        <select className={`${inputClass} text-xs`} value={act.axis} onChange={(e) => update('axis', e.target.value)}>
                                                            <option value="">- المحور -</option>
                                                            {AXIS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                                                        </select>
                                                    ) : (
                                                        <select className={`${inputClass} text-xs`} value={act.masterPlanId} onChange={(e) => {
                                                            const newActs = [...currentOpPlan.activities];
                                                            newActs[idx].masterPlanId = e.target.value;
                                                            newActs[idx].interventionId = '';
                                                            setCurrentOpPlan({...currentOpPlan, activities: newActs});
                                                        }}>
                                                            <option value="">- اختر النتيجة -</option>
                                                            {availableMasterPlans.map(p => <option key={p.id} value={p.id}>{p.expectedOutcome}</option>)}
                                                        </select>
                                                    )}
                                                </td>

                                                <td className={cellClass}>
                                                    {act.isUnplanned ? (
                                                        <textarea className={`${inputClass} font-bold h-full bg-white`} rows={2} value={act.name} onChange={(e) => update('name', e.target.value)} placeholder="اسم النشاط..." />
                                                    ) : (
                                                        <select className={`${inputClass} font-bold text-xs`} value={act.interventionId} onChange={(e) => {
                                                            const newActs = [...currentOpPlan.activities];
                                                            newActs[idx].interventionId = e.target.value;
                                                            const selInv = availableInvs.find(i => i.id === e.target.value);
                                                            if (selInv) {
                                                                newActs[idx].indicator = selInv.indicator;
                                                            }
                                                            setCurrentOpPlan({...currentOpPlan, activities: newActs});
                                                        }} disabled={!act.masterPlanId}>
                                                            <option value="">- اختر النشاط المتاح -</option>
                                                            {availableInvs.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                                                        </select>
                                                    )}
                                                </td>
                                                
                                                <td className={cellClass}>
                                                    <div className="flex flex-col h-full bg-gray-50 overflow-y-auto max-h-[50px] p-1 gap-1 min-h-[40px]">
                                                        <div className="flex flex-wrap gap-1">
                                                            {(act.targetFacilities || []).map(facility => (
                                                                <span key={facility} className="text-xs bg-indigo-100 text-indigo-800 px-1 py-0.5 rounded flex items-center gap-1 border border-indigo-200 shadow-sm">
                                                                    {facility}
                                                                    <button 
                                                                        type="button" 
                                                                        onClick={() => update('targetFacilities', act.targetFacilities.filter(f => f !== facility))} 
                                                                        className="text-red-500 font-bold hover:text-red-700 hover:bg-red-50 px-0.5 rounded"
                                                                    >
                                                                        ×
                                                                    </button>
                                                                </span>
                                                            ))}
                                                        </div>
                                                        <select 
                                                            className="w-full text-xs bg-white border border-gray-300 mt-auto outline-none cursor-pointer rounded p-0.5" 
                                                            value=""
                                                            onChange={(e) => {
                                                                const val = e.target.value;
                                                                if (val && !(act.targetFacilities || []).includes(val)) {
                                                                    update('targetFacilities', [...(act.targetFacilities || []), val]);
                                                                }
                                                            }}
                                                        >
                                                            <option value="">+ اختيار مؤسسة</option>
                                                            {dynamicFacilityOptions.filter(f => !(act.targetFacilities || []).includes(f)).map(f => (
                                                                <option key={f} value={f}>{f}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                </td>

                                                <td className={cellClass}>
                                                    {act.isUnplanned ? (
                                                        <SelectWithOther options={INDICATOR_OPTIONS} value={act.indicator} onChange={(val) => update('indicator', val)} placeholder="- مؤشر -" />
                                                    ) : (
                                                        <div className="w-full h-full min-h-[32px] px-1 py-1 text-gray-600 bg-gray-50 flex items-center text-xs">
                                                            {act.indicator || '-'}
                                                        </div>
                                                    )}
                                                </td>

                                                <td className={cellClass}><input type="number" inputMode="decimal" className={`${inputClass} text-center font-bold`} value={act.target} onChange={(e) => update('target', e.target.value)} placeholder="0" /></td>
                                                <td className={cellClass}><input type="number" inputMode="decimal" className={`${inputClass} text-center font-bold bg-gray-50`} value={act.totalCost} onChange={(e) => update('totalCost', e.target.value)} placeholder="0" /></td>
                                                
                                                <td className={`${cellClass} text-center align-middle bg-indigo-50/30 p-1`}>
                                                    <button type="button" onClick={() => setOpSupportModalIdx(idx)} className="w-full min-h-[30px] rounded text-xs font-bold text-indigo-700 bg-white border border-indigo-300 hover:bg-indigo-100 transition-colors shadow-sm cursor-pointer">
                                                        {totalSupport > 0 ? `دعم (${totalSupport.toLocaleString()})` : '+ إضافة تمويل'}
                                                    </button>
                                                </td>

                                                <td className={`p-1 border border-slate-300 text-center font-bold align-middle ${gap > 0 ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'}`}>
                                                    {gap.toLocaleString()}
                                                </td>

                                                <td className={cellClass}>
                                                    <textarea className={`${inputClass} text-xs h-full`} rows={2} value={act.notes || ''} onChange={(e) => update('notes', e.target.value)} placeholder="ملاحظات..." />
                                                </td>

                                                <td className="p-1 border border-slate-300 text-center align-middle">
                                                    <button type="button" onClick={() => setCurrentOpPlan({...currentOpPlan, activities: currentOpPlan.activities.filter(item => item.id !== act.id)})} className="text-red-500 hover:bg-red-100 p-1.5 rounded transition-colors border border-transparent hover:border-red-200 shadow-sm" title="حذف النشاط">
                                                        <Trash2 size={16}/>
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            {currentOpPlan.activities?.length === 0 && (
                                <div className="text-center text-sm text-gray-500 p-8 border border-t-0 border-slate-300 bg-white">
                                    لم يتم إضافة أي أنشطة لهذه الخطة بعد.
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Operational Plan Funding Pop-up */}
                    {opSupportModalIdx !== null && (
                        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in zoom-in-95">
                            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col border border-slate-200">
                                <div className="bg-indigo-900 p-3.5 flex justify-between items-center text-white border-b border-indigo-800">
                                    <h3 className="font-bold flex items-center gap-2"><Briefcase size={18} className="text-indigo-300"/> مصادر الدعم (للنشاط التشغيلي)</h3>
                                    <button type="button" onClick={() => setOpSupportModalIdx(null)} className="text-indigo-200 hover:text-white bg-indigo-800/50 hover:bg-indigo-800 p-1 rounded-full transition-colors"><X size={18}/></button>
                                </div>
                                <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto bg-slate-50/50">
                                    <div className="bg-blue-50/50 p-4 rounded-lg border border-blue-200 shadow-sm">
                                        <h4 className="font-bold text-blue-800 mb-3 text-sm flex items-center gap-2">الدعم الحكومي</h4>
                                        <div className="grid grid-cols-5 gap-3">
                                            <div className="col-span-3">
                                                <label className="text-xs text-gray-500 font-bold mb-1 block">المشروع</label>
                                                <SelectWithOther options={GOV_PROJECT_OPTIONS} value={currentOpPlan.activities[opSupportModalIdx].govSource} onChange={(val) => updateOpPlanActivity(opSupportModalIdx, 'govSource', val)} placeholder="- اختر -" />
                                            </div>
                                            <div className="col-span-2">
                                                <label className="text-xs text-gray-500 font-bold mb-1 block">القيمة</label>
                                                <input type="number" inputMode="decimal" className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm font-bold text-blue-700 focus:border-sky-500 outline-none text-start" dir="ltr" value={currentOpPlan.activities[opSupportModalIdx].govValue} onChange={(e) => updateOpPlanActivity(opSupportModalIdx, 'govValue', e.target.value)} placeholder="0" />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="space-y-3">
                                        <h4 className="font-bold text-orange-800 text-sm mb-1 px-1">دعم الشركاء</h4>
                                        {[1, 2, 3].map(num => (
                                            <div key={num} className="bg-orange-50/50 p-3.5 rounded-lg border border-orange-200 shadow-sm flex flex-col sm:flex-row gap-3 items-end">
                                                <div className="flex-1 w-full">
                                                    <label className="text-xs text-gray-500 font-bold mb-1 block">الشريك {num}</label>
                                                    <SelectWithOther options={PARTNER_SUPPORT_OPTIONS} value={currentOpPlan.activities[opSupportModalIdx][`extSource${num}`]} onChange={(val) => updateOpPlanActivity(opSupportModalIdx, `extSource${num}`, val)} placeholder="- اختر -" />
                                                </div>
                                                <div className="w-full sm:w-1/3">
                                                    <label className="text-xs text-gray-500 font-bold mb-1 block">القيمة</label>
                                                    <input type="number" inputMode="decimal" className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm font-bold text-orange-700 focus:border-sky-500 outline-none text-start" dir="ltr" value={currentOpPlan.activities[opSupportModalIdx][`extValue${num}`]} onChange={(e) => updateOpPlanActivity(opSupportModalIdx, `extValue${num}`, e.target.value)} placeholder="0" />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="bg-white p-4 border-t border-slate-200 flex justify-between items-center shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-10 relative">
                                     <div className="flex flex-col">
                                        <span className="text-xs text-gray-500 font-bold">العجز المتبقي (Gap)</span>
                                        <span className={`font-bold text-lg ${calculateGap(currentOpPlan.activities[opSupportModalIdx]) > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                            {calculateGap(currentOpPlan.activities[opSupportModalIdx]).toLocaleString()}
                                        </span>
                                     </div>
                                    <Button type="button" onClick={() => setOpSupportModalIdx(null)} className="px-6">تأكيد</Button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (isEditingTracking && currentOpPlan) {
        return (
            <div className="fixed inset-0 z-50 bg-gray-100 flex flex-col" dir="rtl">
                <div className="bg-white shadow px-4 sm:px-6 py-3 flex flex-col sm:flex-row justify-between items-start sm:items-center shrink-0 border-b border-green-200 gap-3">
                    <div>
                        <h2 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2"><CheckCircle2 className="text-green-600"/> تحديث إنجاز الخطة ({currentOpPlan.planType === PLAN_TYPES.MONTHLY ? 'الشهرية' : 'الأسبوعية'})</h2>
                        <p className="text-xs sm:text-sm text-gray-500 mt-1">{currentOpPlan.periodName} - عام {currentOpPlan.year} (خطة قومية)</p>
                    </div>
                    <div className="flex gap-2 w-full sm:w-auto">
                        <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => leaveForm(() => setIsEditingTracking(false))}><X size={16} className="ms-1"/> إغلاق</Button>
                        <Button variant="success" className="flex-1 sm:flex-none" onClick={handleSaveTracking}><Save size={16} className="ms-1"/> حفظ الإنجازات</Button>
                    </div>
                </div>
                
                <div className="flex-1 overflow-y-auto p-2 sm:p-4">
                    <div className="bg-white border rounded-lg shadow-sm overflow-x-auto">
                        <Table headers={["النشاط", "النوع", "المستهدف", "الأساس المحدث", "المنفذ الفعلي", "التكلفة الفعلية", "نسبة الإنجاز"]}>
                            {getAggregatedData(currentOpPlan).map(a => {
                                const base = getDynamicBaseline(a.masterPlanId, a.interventionId, currentOpPlan.id);
                                const perc = a.target > 0 ? Math.round((a.achieved / a.target) * 100) : 0;
                                
                                let interventionName = 'نشاط غير معروف';
                                if (a.isUnplanned) {
                                    interventionName = a.name;
                                } else {
                                    const masterPlan = filteredPlans.find(p => p.id === a.masterPlanId);
                                    interventionName = masterPlan?.interventions?.find(i => i.id === a.interventionId)?.name || 'نشاط غير معروف';
                                }

                                return (
                                    <tr key={a.id} className={a.isUnplanned ? 'bg-amber-50/20' : ''}>
                                        <td className="p-3 text-sm font-bold w-1/4 break-words whitespace-normal min-w-[200px]">{interventionName}</td>
                                        <td className="p-3 text-center text-xs min-w-[80px]">
                                            {a.isUnplanned ? <span className="bg-amber-100 text-amber-800 px-2 py-1 rounded font-bold">غير مخطط</span> : <span className="text-gray-500">مخطط</span>}
                                        </td>
                                        <td className="p-3 text-center font-bold text-indigo-600 min-w-[120px]">{a.target}</td>
                                        <td className="p-3 text-center bg-gray-100/50 text-xs font-medium min-w-[120px]">{base}</td>
                                        <td className="p-3 w-32 min-w-[120px]">
                                            <Input type="number" inputMode="decimal" value={a.achieved || 0} onChange={(e) => handleUpdateWeeklyTracking(a.id, 'achieved', e.target.value)} className="text-center font-bold text-green-700 border-green-200 w-full" />
                                        </td>
                                        <td className="p-3 w-32 min-w-[120px]">
                                            <Input type="number" inputMode="decimal" value={a.actualCost || 0} onChange={(e) => handleUpdateWeeklyTracking(a.id, 'actualCost', e.target.value)} className="text-center w-full" />
                                        </td>
                                        <td className="p-3 min-w-[120px]">
                                            <div className="flex items-center gap-2">
                                                <div className="w-full bg-gray-200 rounded-full h-2">
                                                    <div className={`h-2 rounded-full ${perc >= 100 ? 'bg-green-500' : 'bg-orange-500'}`} style={{ width: `${Math.min(perc, 100)}%` }}></div>
                                                </div>
                                                <span className="text-xs font-bold w-10">{perc}%</span>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </Table>
                    </div>
                </div>
            </div>
        );
    }

    if (isLoading.masterPlans || isLoading.operationalPlans || isLoading.healthFacilities) return <PageSkeleton />;

    const evalData = getFullPlanEvaluation();

    return (
        <div className="space-y-6" dir="rtl">
            <PageHeader 
                title="منظومة التخطيط والمتابعة" 
                subtitle="الخطة الاستراتيجية، الخطط التشغيلية، وتقارير التقييم الشاملة" 
            />

            <PageTabs
                active={activeTab}
                onChange={setActiveTab}
                tabs={[
                    { id: 'master', label: 'الخطة السنوية', short: t('ui.short.annual', 'Annual'), icon: TrendingUp },
                    { id: 'quarterly', label: 'الخطط الربعية', short: t('ui.short.quarterly', 'Quarterly'), icon: Calendar },
                    { id: 'monthly', label: 'الخطط الشهرية', short: t('ui.short.monthly', 'Monthly'), icon: Calendar },
                    { id: 'weekly', label: 'التشغيلية الأسبوعية', short: t('ui.short.weekly', 'Weekly'), icon: FileSpreadsheet },
                    { id: 'evaluation', label: 'التقييم', short: t('ui.short.evaluation', 'Evaluation'), icon: Activity },
                    { id: 'population', label: 'السكان المستهدفون', short: t('ui.dash_tabs.population', 'Population'), icon: Users },
                    { id: 'deleted', label: 'المحذوفات (Deleted Items)', short: t('ui.short.deleted', 'Deleted'), icon: Trash2 }
                ]}
            />

            {/* ==========================================
                GLOBAL FILTER BAR (YEAR ONLY)
            ========================================== */}
            <div className="bg-slate-800 p-4 rounded-lg shadow-md mb-6 flex flex-col md:flex-row flex-wrap gap-4 items-start md:items-end text-white">
                <div className="w-full md:w-1/3">
                    <label className="block text-xs font-bold text-slate-300 mb-1">سنة الخطة (Year)</label>
                    <select className="w-full bg-slate-700 border-slate-600 font-bold text-white rounded p-2 focus:ring-sky-500 outline-none"
                        value={globalFilter.year}
                        onChange={e => setGlobalFilter({...globalFilter, year: Number(e.target.value)})}
                    >
                        {YEAR_OPTIONS.map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                </div>
            </div>

            {/* --- Master Plan Tab --- */}
            {activeTab === 'master' && (
                <div className="space-y-4 animate-in fade-in pt-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 rounded-lg border shadow-sm gap-4">
                        <h3 className="text-lg font-bold flex items-center gap-2">
                            <Target className="text-sky-600"/> 
                            الخطة السنوية (القومية) لعام {globalFilter.year}
                        </h3>
                        
                        <div className="flex gap-2 w-full sm:w-auto">
                            <Button onClick={exportAllMasterPlansExcel} variant="secondary" className="w-full sm:w-auto justify-center">
                                <Download size={18} className="ms-2"/> تصدير كل الخطط (Excel)
                            </Button>
                            {canEdit && <Button onClick={openCreateMasterPlan} className="w-full sm:w-auto justify-center">
                                <Plus size={18} className="ms-2"/> إضافة خطة نتيجة
                            </Button>}
                        </div>
                    </div>

                    {filteredPlans.length === 0 ? (
                        <EmptyState filtered message="لا توجد خطط سنوية استراتيجية مسجلة مطابقة للبحث." />
                    ) : (
                        <div className="space-y-4">
                            {filteredPlans.map(plan => (
                                <div key={plan.id} className="border border-gray-200 rounded-lg overflow-hidden bg-white shadow-sm">
                                    <div 
                                        className="p-4 bg-sky-50 flex flex-col sm:flex-row justify-between items-start sm:items-center cursor-pointer hover:bg-sky-100 border-b gap-3"
                                        onClick={() => setExpandedPlanId(expandedPlanId === plan.id ? null : plan.id)}
                                    >
                                        <div className="flex items-center gap-3">
                                            <span className="px-2 py-1 rounded text-xs font-bold bg-purple-100 text-purple-800">
                                                اتحادي
                                            </span>
                                            <span className="font-bold text-base sm:text-lg text-gray-800">{plan.expectedOutcome}</span>
                                        </div>
                                        <div className="flex items-center gap-2 sm:gap-3 shrink-0 self-end sm:self-auto w-full sm:w-auto justify-end">
                                            {canEdit && <Button size="sm" variant="secondary" title="مشاركة رابط الخطة للتعبئة" onClick={(e) => { e.stopPropagation(); sharePlan(plan); }}><Share2 size={14}/></Button>}
                                            {canEdit && <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setCurrentPlan(plan); setIsEditingMatrix(true); }}><Edit size={14}/></Button>}
                                            {canEdit && <Button size="sm" variant="danger" onClick={async (e) => { e.stopPropagation(); if(await confirmDialog("حذف؟")) deleteMasterPlan(plan.id).then(()=>fetchMasterPlans(true)); }}><Trash2 size={14}/></Button>}
                                            {expandedPlanId === plan.id ? <ChevronUp size={20} className="text-gray-500"/> : <ChevronDown size={20} className="text-gray-500"/>}
                                        </div>
                                    </div>
                                    
                                    {expandedPlanId === plan.id && (
                                        <div className="md:hidden p-2 space-y-2 text-start">
                                            {plan.interventions?.map(inv => {
                                                const gap = calculateGap(inv);
                                                const quarters = ['q1', 'q2', 'q3', 'q4'].map((q, i) => inv[q] ? `ر${i + 1}` : null).filter(Boolean).join('، ');
                                                return (
                                                    <div key={inv.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                                                        <div className="font-bold text-sm text-gray-800 break-words">{inv.name}</div>
                                                        {inv.axis && <div className="text-xs text-gray-500 mb-2">{inv.axis}</div>}
                                                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                                                            <div className="col-span-2"><span className="text-gray-500">المؤشر: </span><span className="text-gray-700">{inv.indicator || '-'}</span></div>
                                                            <div><span className="text-gray-500">الهدف: </span><span className="font-bold">{inv.target}</span></div>
                                                            <div><span className="text-gray-500">الجداول: </span><span className="font-bold text-green-700">{quarters || '-'}</span></div>
                                                            <div><span className="text-gray-500">التكلفة: </span><span className="font-bold">{Number(inv.totalCost).toLocaleString()}</span></div>
                                                            <div><span className="text-gray-500">العجز / Gap: </span><span className={`font-bold ${gap > 0 ? 'text-red-600' : 'text-gray-500'}`}>{gap > 0 ? gap.toLocaleString() : '-'}</span></div>
                                                            {inv.notes && <div className="col-span-2 text-xs text-gray-500"><span>ملاحظات: </span>{inv.notes}</div>}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {expandedPlanId === plan.id && (
                                        <div className="hidden md:block overflow-x-auto p-2 sm:p-4">
                                            <table className="w-full text-xs text-right table-fixed border-collapse min-w-[1000px]">
                                                <thead className="bg-slate-100 text-slate-700 font-bold border-b">
                                                    <tr>
                                                        <th className="w-[10%] p-2 border-l border-slate-200">المحور</th>
                                                        <th className="w-[15%] p-2 border-l border-slate-200">النشاط</th>
                                                        <th className="w-[10%] p-2 border-l border-slate-200">المؤشر</th>
                                                        <th className="w-[5%] p-2 border-l border-slate-200 text-center">الهدف</th>
                                                        <th className="w-[8%] p-2 border-l border-slate-200 text-center bg-green-50">الجداول</th>
                                                        <th className="w-[8%] p-2 border-l border-slate-200 text-center">التكلفة</th>
                                                        <th className="w-[8%] p-2 border-l border-slate-200 text-center">حكومي</th>
                                                        <th className="w-[7%] p-2 border-l border-slate-200 text-center">شريك 1</th>
                                                        <th className="w-[7%] p-2 border-l border-slate-200 text-center">شريك 2</th>
                                                        <th className="w-[7%] p-2 border-l border-slate-200 text-center">شريك 3</th>
                                                        <th className="w-[7%] p-2 border-l border-slate-200 text-center">العجز / Gap</th>
                                                        <th className="w-[8%] p-2 text-center">ملاحظات</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100">
                                                    {plan.interventions?.map(inv => {
                                                        const gap = calculateGap(inv);
                                                        return (
                                                            <tr key={inv.id} className="hover:bg-gray-50">
                                                                <td className="p-2 border-l border-slate-200 text-gray-600 whitespace-normal">{inv.axis}</td>
                                                                <td className="p-2 border-l border-slate-200 font-bold text-gray-800 whitespace-normal">{inv.name}</td>
                                                                <td className="p-2 border-l border-slate-200 text-gray-600 whitespace-normal">{inv.indicator}</td>
                                                                <td className="p-2 border-l border-slate-200 text-center font-bold">{inv.target}</td>
                                                                <td className="p-2 border-l border-slate-200 text-center">
                                                                    <div className="flex justify-center gap-1">
                                                                        <div className={`w-3 h-3 rounded-sm ${inv.q1 ? 'bg-green-500' : 'bg-gray-200'}`} title="ر1"></div>
                                                                        <div className={`w-3 h-3 rounded-sm ${inv.q2 ? 'bg-green-500' : 'bg-gray-200'}`} title="ر2"></div>
                                                                        <div className={`w-3 h-3 rounded-sm ${inv.q3 ? 'bg-green-500' : 'bg-gray-200'}`} title="ر3"></div>
                                                                        <div className={`w-3 h-3 rounded-sm ${inv.q4 ? 'bg-green-500' : 'bg-gray-200'}`} title="ر4"></div>
                                                                    </div>
                                                                </td>
                                                                <td className="p-2 border-l border-slate-200 text-center font-bold">{Number(inv.totalCost).toLocaleString()}</td>
                                                                <td className="p-2 border-l border-slate-200 text-center text-blue-700"><div className="text-xs">{inv.govSource}</div><div className="font-bold">{Number(inv.govValue).toLocaleString()}</div></td>
                                                                <td className="p-2 border-l border-slate-200 text-center text-orange-600"><div className="text-xs">{inv.extSource1}</div><div className="font-bold">{Number(inv.extValue1).toLocaleString()}</div></td>
                                                                <td className="p-2 border-l border-slate-200 text-center text-orange-600"><div className="text-xs">{inv.extSource2}</div><div className="font-bold">{Number(inv.extValue2).toLocaleString()}</div></td>
                                                                <td className="p-2 border-l border-slate-200 text-center text-orange-600"><div className="text-xs">{inv.extSource3}</div><div className="font-bold">{Number(inv.extValue3).toLocaleString()}</div></td>
                                                                <td className={`p-2 border-l border-slate-200 text-center font-bold ${gap > 0 ? 'text-red-600 bg-red-50' : 'text-gray-500'}`}>{gap > 0 ? gap.toLocaleString() : '-'}</td>
                                                                <td className="p-2 text-gray-500 text-xs whitespace-normal">{inv.notes}</td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* --- Operational Plans Tabs --- */}
            {['quarterly', 'monthly', 'weekly'].includes(activeTab) && (
                <div className="space-y-4 animate-in fade-in pt-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 rounded-lg border shadow-sm gap-4">
                        <h3 className="text-lg font-bold flex items-center gap-2">
                            <Calendar className="text-indigo-600"/> 
                            {activeTab === 'quarterly' ? 'الخطط الربعية' : activeTab === 'monthly' ? 'الخطط الشهرية' : 'الخطط الأسبوعية التشغيلية'}
                            {` (${globalFilter.year})`}
                        </h3>
                        <div className="flex gap-2 w-full sm:w-auto">
                            <Button onClick={exportAllOpPlansExcel} variant="secondary" className="w-full sm:w-auto justify-center">
                                <Download size={18} className="ms-2"/> تصدير كل الخطط (Excel)
                            </Button>
                            {canEdit && <Button onClick={() => openCreateOpPlan(PLAN_TYPES[activeTab.toUpperCase()])} className="w-full sm:w-auto justify-center">
                                <Plus size={18} className="ms-2"/> {`إنشاء خطة ${activeTab === 'quarterly' ? 'ربعية' : activeTab === 'monthly' ? 'شهرية' : 'أسبوعية'}`}
                            </Button>}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {filteredOpPlans.filter(op => op.planType === PLAN_TYPES[activeTab.toUpperCase()]).map(op => (
                            <Card key={op.id} className={`border-r-4 ${activeTab === 'quarterly' ? 'border-r-indigo-500' : activeTab === 'monthly' ? 'border-r-blue-500' : 'border-r-green-500'}`}>
                                <CardBody className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                    <div>
                                        <div className="flex gap-2 mb-1">
                                            <span className="text-xs font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                                                اتحادي
                                            </span>
                                        </div>
                                        <h4 className="text-base sm:text-lg font-bold text-gray-800">{op.periodName}</h4>
                                        <p className="text-xs text-gray-500 mt-1">الأنشطة المجدولة: {op.activities?.length || 0}</p>
                                    </div>
                                    <div className="flex gap-2 shrink-0 self-end sm:self-auto w-full sm:w-auto justify-end">
                                        {/* INTEGRATED TRACKING BUTTON FOR MONTHLY/WEEKLY PLANS */}
                                        {canEdit && (op.planType === PLAN_TYPES.MONTHLY || op.planType === PLAN_TYPES.WEEKLY) && (
                                            <Button variant="success" size="sm" onClick={() => { setCurrentOpPlan(op); setIsEditingTracking(true); }}>
                                                <CheckCircle2 size={16} className="ms-1"/> إدخال التنفيذ
                                            </Button>
                                        )}
                                        {canEdit && <Button variant="secondary" size="sm" onClick={() => handleEditOpPlan(op)}><Edit size={16}/></Button>}
                                        {canEdit && <Button variant="danger" size="sm" onClick={async () => { if(await confirmDialog("حذف؟")) deleteOperationalPlan(op.id).then(()=>fetchOperationalPlans(true)); }}><Trash2 size={16}/></Button>}
                                    </div>
                                </CardBody>
                            </Card>
                        ))}
                    </div>
                    {filteredOpPlans.filter(op => op.planType === PLAN_TYPES[activeTab.toUpperCase()]).length === 0 && (
                        <EmptyState message="لا توجد خطط مسجلة للعام المحدد." />
                    )}
                </div>
            )}

            {/* --- Evaluation Dashboard --- */}
            {activeTab === 'deleted' && (
                <div className="pt-4">
                    <Suspense fallback={<Spinner />}>
                        <DeletedItemsPanel types={['masterPlans', 'operationalPlans', 'populationTargets']} />
                    </Suspense>
                </div>
            )}

            {activeTab === 'population' && (
                <Suspense fallback={<div className="p-8 flex justify-center"><Spinner /></div>}>
                    <PopulationManagementView permissions={permissions} />
                </Suspense>
            )}

            {activeTab === 'evaluation' && (
                <div className="space-y-6 animate-in fade-in pt-4">
                    
                    {/* Collapsible Header Toggle */}
                    <div 
                        className="bg-white p-4 rounded-lg border shadow-sm flex justify-between items-center cursor-pointer hover:bg-gray-50 transition-colors"
                        onClick={() => setIsDashboardCollapsed(!isDashboardCollapsed)}
                    >
                        <div className="flex items-center gap-2 text-indigo-800 font-bold text-sm sm:text-base">
                            <ListFilter size={18}/> {isDashboardCollapsed ? 'إظهار لوحة المؤشرات والفلاتر' : 'إخفاء لوحة المؤشرات والفلاتر'}
                        </div>
                        {isDashboardCollapsed ? <ChevronDown size={20} className="text-gray-500"/> : <ChevronUp size={20} className="text-gray-500"/>}
                    </div>

                    {/* Collapsible Section */}
                    {!isDashboardCollapsed && (
                        <div className="animate-in slide-in-from-top-2">
                            <div className="bg-white p-4 rounded-lg border shadow-sm mb-6 mt-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                                    <FormGroup label="النتيجة المتوقعة">
                                        <Select value={evalFilters.outcome} onChange={(e) => setEvalFilters({...evalFilters, outcome: e.target.value})}>
                                            <option value="">-- الكل --</option>
                                            {OUTCOME_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                                        </Select>
                                    </FormGroup>
                                    <FormGroup label="المحور">
                                        <Select value={evalFilters.axis} onChange={(e) => setEvalFilters({...evalFilters, axis: e.target.value})}>
                                            <option value="">-- الكل --</option>
                                            {AXIS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                                        </Select>
                                    </FormGroup>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                                <Card className="bg-white border-t-4 border-t-sky-500">
                                    <CardBody className="text-center p-4">
                                        <BarChart2 className="w-6 h-6 text-sky-500 mx-auto mb-2" />
                                        <div className="text-xs text-gray-500 font-bold mb-1">إجمالي الميزانية المرصودة</div>
                                        <div className="text-xl sm:text-2xl font-bold text-gray-800">{evalData.totalBudget.toLocaleString()}</div>
                                    </CardBody>
                                </Card>
                                <Card className="bg-white border-t-4 border-t-green-500">
                                    <CardBody className="text-center p-4">
                                        <PieChart className="w-6 h-6 text-green-500 mx-auto mb-2" />
                                        <div className="text-xs text-gray-500 font-bold mb-1">المنصرف الفعلي (تراكمي)</div>
                                        <div className="text-xl sm:text-2xl font-bold text-gray-800">{evalData.totalActualCost.toLocaleString()}</div>
                                    </CardBody>
                                </Card>
                                <Card className="bg-white border-t-4 border-t-red-500">
                                    <CardBody className="text-center p-4">
                                        <AlertTriangle className="w-6 h-6 text-red-500 mx-auto mb-2" />
                                        <div className="text-xs text-gray-500 font-bold mb-1">الفجوة التمويلية (العجز)</div>
                                        <div className="text-xl sm:text-2xl font-bold text-gray-800">{evalData.totalGap.toLocaleString()}</div>
                                    </CardBody>
                                </Card>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-6">
                                <Card className="bg-indigo-50 border border-indigo-100 col-span-2 sm:col-span-1">
                                    <CardBody className="text-center p-3">
                                        <div className="text-xs text-indigo-600 font-bold mb-1">إجمالي الأنشطة المشمولة</div>
                                        <div className="text-lg sm:text-xl font-bold text-indigo-900">{evalData.totalActivities}</div>
                                    </CardBody>
                                </Card>
                                <Card className="bg-sky-50 border border-sky-100">
                                    <CardBody className="text-center p-3">
                                        <div className="text-xs text-sky-600 font-bold mb-1">متوسط الأنشطة / شهر</div>
                                        <div className="text-lg sm:text-xl font-bold text-sky-900">{evalData.meanPerMonth}</div>
                                    </CardBody>
                                </Card>
                                <Card className="bg-green-50 border border-green-100">
                                    <CardBody className="text-center p-3">
                                        <div className="text-xs text-green-600 font-bold mb-1">مكتملة كلياً</div>
                                        <div className="text-lg sm:text-xl font-bold text-green-700">{evalData.fullyCompleted}</div>
                                    </CardBody>
                                </Card>
                                <Card className="bg-orange-50 border border-orange-100">
                                    <CardBody className="text-center p-3">
                                        <div className="text-xs text-orange-600 font-bold mb-1">مكتملة جزئياً</div>
                                        <div className="text-lg sm:text-xl font-bold text-orange-700">{evalData.partiallyCompleted}</div>
                                    </CardBody>
                                </Card>
                                <Card className="bg-red-50 border border-red-100">
                                    <CardBody className="text-center p-3">
                                        <div className="text-xs text-red-600 font-bold mb-1">لم تنفذ</div>
                                        <div className="text-lg sm:text-xl font-bold text-red-700">{evalData.notImplemented}</div>
                                    </CardBody>
                                </Card>
                            </div>
                        </div>
                    )}

                    <div className="bg-white border rounded-lg shadow-sm overflow-hidden">
                        <div className="p-4 border-b bg-gray-50 flex flex-col sm:flex-row justify-between items-start sm:items-center flex-wrap gap-4">
                            <div className="flex items-center gap-2">
                                <Layers className="text-indigo-600"/> 
                                <h4 className="font-bold text-gray-800 text-sm sm:text-base">جدول تقييم الخطة الشامل</h4>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                                <Button size="sm" variant="secondary" onClick={() => exportEvaluationExcel(evalData)} className="w-full sm:w-auto justify-center">
                                    <Download size={14} className="ms-1" /> تصدير Excel
                                </Button>
                                <Button size="sm" variant="secondary" onClick={() => exportEvaluationPDF(evalData)} className="w-full sm:w-auto justify-center">
                                    <FileText size={14} className="ms-1" /> تصدير PDF
                                </Button>
                            </div>
                        </div>

                        {/* Phone view: one card per evaluated activity */}
                        <div className="md:hidden p-2 space-y-2 text-start">
                            {evalData.groupedData.map((group, gIdx) => (
                                <div key={gIdx} className="space-y-2">
                                    <button
                                        type="button"
                                        onClick={() => toggleEvaluationGroup(gIdx)}
                                        className="w-full flex justify-between items-center gap-2 px-2 py-1.5 rounded bg-sky-50 border border-sky-100 text-xs font-bold text-sky-900 text-start"
                                    >
                                        <span>النتيجة المتوقعة: {group.outcomeName}</span>
                                        {collapsedGroups[gIdx] ? <ChevronDown size={14} className="text-sky-700 shrink-0" /> : <ChevronUp size={14} className="text-sky-700 shrink-0" />}
                                    </button>
                                    {!collapsedGroups[gIdx] && group.rows.map((row, idx) => {
                                        const target = Number(row.targetAnnual) || 0;
                                        const pct = target > 0 ? Math.round(((Number(row.achievedAnnual) || 0) / target) * 100) : 0;
                                        return (
                                            <div key={`${row.id}_${idx}`} className={`rounded-lg border p-3 shadow-sm ${row.type === 'غير مخطط' ? 'bg-amber-50/40 border-amber-200' : 'bg-white border-slate-200'}`}>
                                                <div className="flex items-start justify-between gap-2 mb-2">
                                                    <div className="font-bold text-sm text-gray-800 break-words">{row.name}</div>
                                                    {row.type === 'غير مخطط'
                                                        ? <span className="shrink-0 bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-xs font-bold whitespace-nowrap">غير مخطط</span>
                                                        : <span className="shrink-0 bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-xs font-bold whitespace-nowrap">مخطط</span>}
                                                </div>
                                                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                                                    <div><span className="text-gray-500">المحور: </span><span className="text-gray-700">{row.axis || '-'}</span></div>
                                                    <div><span className="text-gray-500">المستهدف السنوي: </span><span className="font-bold text-indigo-600">{row.targetAnnual}</span></div>
                                                    <div className="col-span-2">
                                                        <div className="flex justify-between"><span className="text-gray-500">سنوي: </span><span className="font-bold">{row.achievedAnnual} ({pct}%)</span></div>
                                                        <div className="w-full bg-gray-200 rounded-full h-1 mt-1">
                                                            <div className={`h-1 rounded-full ${pct >= 100 ? 'bg-green-500' : 'bg-orange-500'}`} style={{ width: `${Math.min(pct, 100)}%` }}></div>
                                                        </div>
                                                    </div>
                                                    <div className="col-span-2 text-xs text-gray-600">
                                                        ر1: <b>{row.achievedQ1}</b> · ر2: <b>{row.achievedQ2}</b> · ر3: <b>{row.achievedQ3}</b> · ر4: <b>{row.achievedQ4}</b> · نصف سنوي: <b>{row.achievedH1}</b>
                                                    </div>
                                                    <div><span className="text-gray-500">الميزانية السنوية: </span><span className="font-medium">{row.budget.toLocaleString()}</span></div>
                                                    <div><span className="text-gray-500">المنصرف الفعلي: </span><span className="font-bold text-red-600">{row.actualCost.toLocaleString()}</span></div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ))}
                            {evalData.groupedData.length === 0 && (
                                <div className="text-center p-6 text-xs text-gray-500">لا توجد بيانات متاحة لعرض التقييم بناءً على الفلاتر المحددة.</div>
                            )}
                        </div>

                        <div className="hidden md:block overflow-x-auto w-full pb-4">
                            <table className="w-full text-xs sm:text-sm text-right border-collapse min-w-[1300px]">
                                <thead className="bg-slate-800 text-white">
                                    <tr>
                                        <th className="p-3 border-l border-slate-700 w-[20%]">النشاط</th>
                                        <th className="p-3 border-l border-slate-700 text-center w-[8%]">المحور</th>
                                        <th className="p-3 border-l border-slate-700 text-center w-[6%]">النوع</th>
                                        <th className="p-3 border-l border-slate-700 text-center">المستهدف السنوي</th>
                                        <th className="p-3 border-l border-slate-700 text-center bg-sky-900">الربع الاول</th>
                                        <th className="p-3 border-l border-slate-700 text-center bg-sky-900">الربع الثاني</th>
                                        <th className="p-3 border-l border-slate-700 text-center bg-sky-900">الربع الثالث</th>
                                        <th className="p-3 border-l border-slate-700 text-center bg-sky-900">الربع الرابع</th>
                                        <th className="p-3 border-l border-slate-700 text-center bg-teal-900">نصف سنوي</th>
                                        <th className="p-3 border-l border-slate-700 text-center bg-green-900">سنوي</th>
                                        <th className="p-3 border-l border-slate-700 text-center">الميزانية السنوية</th>
                                        <th className="p-3 text-center">المنصرف الفعلي</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {evalData.groupedData.map((group, gIdx) => (
                                        <React.Fragment key={gIdx}>
                                            <tr 
                                                className="bg-sky-50 border-b-2 border-sky-100 cursor-pointer hover:bg-sky-100 transition-colors"
                                                onClick={() => toggleEvaluationGroup(gIdx)}
                                            >
                                                <td colSpan="12" className="p-3 font-bold text-sky-900">
                                                    <div className="flex justify-between items-center w-full">
                                                        <div>
                                                            النتيجة المتوقعة: {group.outcomeName}
                                                        </div>
                                                        {collapsedGroups[gIdx] ? <ChevronDown size={16} className="text-sky-700" /> : <ChevronUp size={16} className="text-sky-700" />}
                                                    </div>
                                                </td>
                                            </tr>
                                            {!collapsedGroups[gIdx] && group.rows.map((row, idx) => {
                                                return (
                                                    <tr key={`${row.id}_${idx}`} className={`hover:bg-slate-50 transition-colors ${row.type === 'غير مخطط' ? 'bg-amber-50/20' : 'bg-white'}`}>
                                                        <td className="p-3 border-l border-slate-200 font-bold text-gray-800 break-words whitespace-normal">{row.name}</td>
                                                        <td className="p-3 border-l border-slate-200 text-gray-600 text-xs text-center">{row.axis}</td>
                                                        <td className="p-3 border-l border-slate-200 text-center">
                                                            {row.type === 'غير مخطط' 
                                                                ? <span className="bg-amber-100 text-amber-800 px-2 py-1 rounded text-xs font-bold whitespace-nowrap">غير مخطط</span>
                                                                : <span className="bg-blue-50 text-blue-700 px-2 py-1 rounded text-xs font-bold whitespace-nowrap">مخطط</span>
                                                            }
                                                        </td>
                                                        <td className="p-3 border-l border-slate-200 text-center font-bold text-indigo-600 text-base sm:text-lg">{row.targetAnnual}</td>
                                                        
                                                        <td className="p-2 border-l border-slate-200 bg-sky-50/30">
                                                            <FormattedAchieved achieved={row.achievedQ1} target={row.targetAnnual} />
                                                        </td>
                                                        <td className="p-2 border-l border-slate-200 bg-sky-50/30">
                                                            <FormattedAchieved achieved={row.achievedQ2} target={row.targetAnnual} />
                                                        </td>
                                                        <td className="p-2 border-l border-slate-200 bg-sky-50/30">
                                                            <FormattedAchieved achieved={row.achievedQ3} target={row.targetAnnual} />
                                                        </td>
                                                        <td className="p-2 border-l border-slate-200 bg-sky-50/30">
                                                            <FormattedAchieved achieved={row.achievedQ4} target={row.targetAnnual} />
                                                        </td>

                                                        <td className="p-2 border-l border-slate-200 bg-teal-50/70">
                                                            <FormattedAchieved achieved={row.achievedH1} target={row.targetAnnual} />
                                                        </td>
                                                        <td className="p-2 border-l border-slate-200 bg-green-50/50">
                                                            <FormattedAchieved achieved={row.achievedAnnual} target={row.targetAnnual} />
                                                        </td>
                                                        
                                                        <td className="p-3 border-l border-slate-200 text-center font-medium">{row.budget.toLocaleString()}</td>
                                                        <td className="p-3 text-center font-bold text-red-600">{row.actualCost.toLocaleString()}</td>
                                                    </tr>
                                                );
                                            })}
                                        </React.Fragment>
                                    ))}
                                    {evalData.groupedData.length === 0 && (
                                        <tr>
                                            <td colSpan="12" className="text-center p-8 sm:p-12 text-gray-500 bg-white">
                                                <div className="flex flex-col items-center justify-center">
                                                    <AlertTriangle className="text-amber-500 w-8 h-8 sm:w-10 sm:h-10 mb-2"/>
                                                    <span className="text-xs sm:text-sm">لا توجد بيانات متاحة لعرض التقييم بناءً على الفلاتر المحددة.</span>
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
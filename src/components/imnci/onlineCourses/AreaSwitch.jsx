// Online Courses has two areas: Learn (everyone) and Manage (course
// managers only: courses, enrolment, groups, progress, books). The switch
// sits at the top of both, with its words always shown, so a manager always
// knows which side they are on. Learners never see it.
import React from 'react';
import { useTranslation } from 'react-i18next';
import { GraduationCap, Settings2 } from 'lucide-react';

export default function AreaSwitch({ area, onSwitch }) {
    const { t } = useTranslation();
    const btn = (id, Icon, label) => {
        const on = area === id;
        return (
            <button type="button" role="tab" aria-selected={on} onClick={on ? undefined : onSwitch} data-testid={`area-${id}`}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold ${on ? 'bg-sky-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
                <Icon size={16} /> {label}
            </button>
        );
    };
    return (
        <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden" role="tablist" aria-label={t('imnci_ui.area.label', 'Online Courses area')}>
            {btn('learn', GraduationCap, t('imnci_ui.area.learn', 'Learn'))}
            {btn('manage', Settings2, t('imnci_ui.area.manage', 'Manage'))}
        </div>
    );
}

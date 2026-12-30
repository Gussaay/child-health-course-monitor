// src/components/AdvancedCourseActions.jsx
//
// The "Advanced course actions" tab: every course-management tool in one
// place. Course.jsx passes only the tools this person may use.
import React from 'react';
import { useTranslation } from 'react-i18next';
import { MenuGrid, MenuTile, Select, FormGroup } from './CommonComponents';

/**
 * @param sections [{ id, title, actions: [{ id, label, hint, icon, onClick, needsPackage }] }]
 * @param packages [{ key, label }]
 */
export default function AdvancedCourseActions({ sections, packages, courseType, onCourseType, disabled }) {
    const { t } = useTranslation();
    const needsPackage = sections.some((s) => s.actions.some((a) => a.needsPackage));
    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-xl font-bold text-slate-900">{t('course_page.advanced.title', 'Advanced course actions')}</h2>
                <p className="text-sm text-slate-600">{t('course_page.advanced.help', 'All the course-management tools you can use, in one place.')}</p>
            </div>
            {needsPackage && (
                <div className="max-w-md">
                    <FormGroup label={t('course_page.advanced.package', 'Course package')}>
                        <Select value={courseType || ''} disabled={disabled} aria-label={t('course_page.advanced.package', 'Course package')} onChange={(e) => onCourseType(e.target.value || null)}>
                            <option value="">{t('course_page.advanced.choose_package', 'Choose a package')}</option>
                            {packages.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                        </Select>
                    </FormGroup>
                </div>
            )}
            {sections.filter((s) => s.actions.length).map((section) => (
                <section key={section.id}>
                    <h3 className="mb-3 text-base font-semibold text-slate-800">{section.title}</h3>
                    <MenuGrid columns="sm:grid-cols-3 lg:grid-cols-4">
                        {section.actions.map((a) => {
                            const waiting = a.needsPackage && !courseType;
                            return (
                                <MenuTile
                                    key={a.id} icon={a.icon} label={a.label} onClick={a.onClick}
                                    disabled={disabled || waiting}
                                    hint={waiting ? t('course_page.advanced.choose_first', 'Choose a package first') : a.hint}
                                />
                            );
                        })}
                    </MenuGrid>
                </section>
            ))}
        </div>
    );
}

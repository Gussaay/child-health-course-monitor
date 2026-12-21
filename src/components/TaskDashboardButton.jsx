// The first button on the main menu for federal managers: one highlighted
// row with the task numbers, opening the task dashboard.
import React, { useEffect } from 'react';
import { ChevronRight, ListChecks } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDataCache } from '../DataContext';
import { taskCounts } from '../utils/taskRules';

const Count = ({ n, label, tone }) => (
    <span className={`flex shrink-0 flex-col items-center rounded-lg px-2 py-0.5 leading-tight ${tone}`}>
        <b className="text-base">{n}</b>
        <span className="text-[10px] font-semibold">{label}</span>
    </span>
);

export default function TaskDashboardButton({ onOpen }) {
    const { t } = useTranslation();
    const { projects, fetchProjects } = useDataCache();
    useEffect(() => { fetchProjects(); }, [fetchProjects]);
    const counts = projects ? taskCounts(projects) : null;
    return (
        <button type="button" onClick={onOpen}
            className="flex w-full items-center gap-2 rounded-2xl bg-indigo-700 px-3 py-2.5 text-start text-white shadow-md ring-2 ring-amber-400 hover:bg-indigo-800">
            <ListChecks size={24} className="shrink-0" />
            <span className="min-w-0 flex-1 text-sm font-bold leading-tight sm:text-base">{t('task_alarm.dashboard', 'Task dashboard')}</span>
            {counts && (<>
                <Count n={counts.open} label={t('task_alarm.count_open', 'Open')} tone="bg-white/20" />
                <Count n={counts.overdue} label={t('task_alarm.count_overdue', 'Overdue')} tone={counts.overdue ? 'bg-red-600' : 'bg-white/20'} />
                <Count n={counts.waiting} label={t('task_alarm.count_waiting', 'To approve')} tone={counts.waiting ? 'bg-amber-600' : 'bg-white/20'} />
            </>)}
            <ChevronRight size={20} className="hidden shrink-0 rtl:rotate-180 sm:block" />
        </button>
    );
}

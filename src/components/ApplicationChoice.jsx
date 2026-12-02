import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2 } from 'lucide-react';
import { Card, Button } from './CommonComponents';

// Shown on the facilitator / team-member application links right after a new
// account fills the basic work-details form: the application is offered, not
// forced, so someone who only wanted an account goes straight to the app.
export default function ApplicationChoice({ type, onApply, onSkip }) {
    const { t } = useTranslation();
    const isFacilitator = type === 'facilitator-application';
    return (
        <Card>
            <div className="mx-auto max-w-md space-y-5 p-6 text-center">
                <CheckCircle2 size={44} className="mx-auto text-green-600" />
                <div>
                    <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">
                        {t('work_profile.application_saved', 'Your profile is saved')}
                    </h2>
                    <p className="mt-2 text-gray-600 dark:text-gray-300">
                        {isFacilitator
                            ? t('work_profile.application_ask_facilitator', 'Are you a trained facilitator who wants to apply to the facilitators list?')
                            : t('work_profile.application_ask_team', 'Do you want to apply to join the program team?')}
                    </p>
                </div>
                <div className="flex flex-col gap-2">
                    <Button onClick={onApply}>
                        {isFacilitator
                            ? t('work_profile.application_apply_facilitator', 'Yes, fill the facilitator form')
                            : t('work_profile.application_apply_team', 'Yes, fill the team member form')}
                    </Button>
                    <Button variant="secondary" onClick={onSkip}>
                        {t('work_profile.application_skip', 'No, go to the app')}
                    </Button>
                </div>
            </div>
        </Card>
    );
}

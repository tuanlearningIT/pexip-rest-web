import { useRef, useState, type FC } from 'react';
import { Repeat, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useModalA11y } from '@/hooks/useModalA11y';
import type { RecurrenceEditScope } from '@/types/pexipCalendar';

interface RecurrenceScopeDialogProps {
    actionLabel: string;
    eventTitle: string;
    onConfirm: (scope: RecurrenceEditScope) => void;
    onCancel: () => void;
}

export const RecurrenceScopeDialog: FC<RecurrenceScopeDialogProps> = ({
    actionLabel,
    eventTitle,
    onConfirm,
    onCancel,
}) => {
    const { t } = useTranslation();
    const [scope, setScope] = useState<RecurrenceEditScope>('this');
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onCancel, true);
    const titleText = t('calendar.recurrenceDialog.title', { action: actionLabel });

    return (
        <div
            className="fixed inset-0 z-[var(--z-dialog)] bg-[var(--surface-overlay)] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={titleText}
            data-no-window-drag="true"
            data-blocking-modal="true"
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-sm bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl p-4 flex flex-col gap-3"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Repeat size={14} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                        <strong className="text-sm text-[var(--cal-text)]">{titleText}</strong>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        aria-label={t('common.close')}
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] cursor-pointer"
                    >
                        <X size={13} aria-hidden="true" />
                    </button>
                </div>

                <div className="text-xs text-[var(--cal-text-muted)]">
                    {t('calendar.recurrenceDialog.applyToPrefix')}{' '}
                    <strong className="text-[var(--cal-text)]">"{eventTitle}"</strong>:
                </div>

                <div className="flex flex-col gap-2 text-xs text-[var(--cal-text-secondary)]">
                    <label className="flex items-center gap-2 cursor-pointer">
                        <input
                            type="radio"
                            name="rec-scope"
                            checked={scope === 'this'}
                            onChange={() => setScope('this')}
                        />
                        <span>{t('calendar.recurrenceDialog.scopeThis')}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                        <input
                            type="radio"
                            name="rec-scope"
                            checked={scope === 'following'}
                            onChange={() => setScope('following')}
                        />
                        <span>{t('calendar.recurrenceDialog.scopeFollowing')}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                        <input
                            type="radio"
                            name="rec-scope"
                            checked={scope === 'all'}
                            onChange={() => setScope('all')}
                        />
                        <span>{t('calendar.recurrenceDialog.scopeAll')}</span>
                    </label>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[var(--cal-border)]">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="h-8 px-3 border border-[var(--cal-border)] bg-transparent text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={() => onConfirm(scope)}
                        className="h-8 px-3 bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                    >
                        {t('common.confirm')}
                    </button>
                </div>
            </div>
        </div>
    );
};

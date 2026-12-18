import { useRef, type FC } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useModalA11y } from '@/hooks/useModalA11y';
import { Z_INDEX } from '@/styles/zIndex';

export interface ConfirmDialogProps {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    busy?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}

export const ConfirmDialog: FC<ConfirmDialogProps> = ({
    title,
    message,
    confirmLabel,
    danger = true,
    busy = false,
    onConfirm,
    onCancel,
}) => {
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, () => {
        if (!busy) onCancel();
    }, true);
    const resolvedConfirmLabel = confirmLabel ?? t('common.confirm');

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.confirm }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            data-no-window-drag="true"
            data-blocking-modal="true"
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="ops-panel w-[400px] max-w-[94vw] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="rmx-pane-header rmx-modal-header">
                    <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle
                            size={13}
                            color={danger ? 'var(--status-danger)' : 'var(--status-warning)'}
                        />
                        {title}
                    </span>
                    <button
                        type="button"
                        disabled={busy}
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onCancel}
                        aria-label={t('common.close')}
                    >
                        <X size={13} />
                    </button>
                </div>
                <div className="p-3.5 text-[12.5px] text-[var(--text-primary)] leading-normal">
                    {message}
                </div>
                <div className="rmx-modal-footer justify-end gap-2">
                    <button type="button" disabled={busy} className="ops-btn ops-btn--sm" onClick={onCancel}>
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        className={`ops-btn ops-btn--sm ${danger ? 'ops-btn--danger' : 'ops-btn--primary'}`}
                        onClick={onConfirm}
                        autoFocus
                    >
                        {resolvedConfirmLabel}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

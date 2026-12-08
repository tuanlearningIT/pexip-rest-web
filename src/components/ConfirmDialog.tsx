import { useEffect, type FC } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';

export interface ConfirmDialogProps {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}

export const ConfirmDialog: FC<ConfirmDialogProps> = ({
    title,
    message,
    confirmLabel = 'Xác nhận',
    danger = true,
    onConfirm,
    onCancel,
}) => {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onCancel();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onCancel]);

    return createPortal(
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={onCancel}
        >
            <div
                className="ops-panel"
                style={{ width: 400, maxWidth: '94vw', overflow: 'hidden' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="rmx-pane-header" style={{ height: 34, padding: '0 12px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle
                            size={13}
                            color={danger ? 'var(--status-danger)' : 'var(--status-warning)'}
                        />
                        {title}
                    </span>
                    <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        onClick={onCancel}
                        aria-label="Đóng"
                    >
                        <X size={13} />
                    </button>
                </div>
                <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                        {message}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button type="button" className="ops-btn ops-btn--sm" onClick={onCancel}>
                            Hủy
                        </button>
                        <button
                            type="button"
                            className={`ops-btn ops-btn--sm ${danger ? 'ops-btn--danger' : 'ops-btn--primary'}`}
                            onClick={onConfirm}
                            autoFocus
                        >
                            {confirmLabel}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};

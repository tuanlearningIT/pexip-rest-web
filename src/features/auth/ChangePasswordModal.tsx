import { useEffect, useRef, useState, type FC, type FormEvent } from 'react';
import { KeyRound, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { opsApi } from '@/services';
import { Z_INDEX } from '@/styles/zIndex';
import { getErrorMessage } from '@/utils/formatters';

interface ChangePasswordModalProps {
    onClose: () => void;
}

export const ChangePasswordModal: FC<ChangePasswordModalProps> = ({ onClose }) => {
    const { t } = useTranslation();
    const [oldPassword, setOldPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);
    const closeTimerRef = useRef<number | null>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('keydown', onKey);
            if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
        };
    }, [onClose]);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (newPassword.length < 8) {
            setError(t('auth.passwordTooShort'));
            return;
        }
        if (newPassword !== confirmPassword) {
            setError(t('auth.passwordMismatch'));
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await opsApi.changePassword(oldPassword, newPassword);
            setDone(true);
            closeTimerRef.current = window.setTimeout(onClose, 1000);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label={t('auth.changePasswordTitle')}
        >
            <form
                onSubmit={(e) => void handleSubmit(e)}
                onClick={(e) => e.stopPropagation()}
                className="ops-panel w-full max-w-[400px] flex flex-col overflow-hidden"
                style={{ maxHeight: 'calc(92vh / var(--ui-zoom, 1))' }}
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                        <KeyRound size={14} className="text-[var(--text-accent)]" />
                        {t('auth.changePasswordTitle')}
                    </span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="ops-btn ops-btn--xs ops-btn--ghost"
                        aria-label={t('common.close')}
                    >
                        <X size={13} />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
                    <div className="flex flex-col gap-[5px]">
                        <label className="text-[length:var(--text-sm)] font-semibold text-[var(--text-secondary)]">
                            {t('auth.currentPassword')}
                        </label>
                        <input
                            className="ops-input"
                            type="password"
                            value={oldPassword}
                            onChange={(e) => setOldPassword(e.target.value)}
                            autoFocus
                        />
                    </div>
                    <div className="flex flex-col gap-[5px]">
                        <label className="text-[length:var(--text-sm)] font-semibold text-[var(--text-secondary)]">
                            {t('auth.newPassword')}
                        </label>
                        <input
                            className="ops-input"
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                        />
                    </div>
                    <div className="flex flex-col gap-[5px]">
                        <label className="text-[length:var(--text-sm)] font-semibold text-[var(--text-secondary)]">
                            {t('auth.confirmNewPassword')}
                        </label>
                        <input
                            className="ops-input"
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                    </div>

                    {error && <div className="ops-error-box">{error}</div>}
                    {done && (
                        <div className="px-3 py-2 border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-text)] text-[12px]">
                            {t('auth.passwordChanged')}
                        </div>
                    )}
                </div>

                <div className="rmx-modal-footer justify-end gap-2">
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--sm">
                        {t('common.cancel')}
                    </button>
                    <button
                        type="submit"
                        disabled={busy || !oldPassword || !newPassword}
                        className="ops-btn ops-btn--sm ops-btn--primary"
                    >
                        {busy ? t('common.saving') : t('auth.updatePassword')}
                    </button>
                </div>
            </form>
        </div>
    );
};

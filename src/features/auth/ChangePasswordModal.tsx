import { useEffect, useRef, useState, type CSSProperties, type FC, type FormEvent } from 'react';
import { KeyRound, X } from 'lucide-react';
import { opsApi } from '@/services';
import { Z_INDEX } from '@/styles/zIndex';
import { getErrorMessage } from '@/utils/formatters';

interface ChangePasswordModalProps {
    onClose: () => void;
}

export const ChangePasswordModal: FC<ChangePasswordModalProps> = ({ onClose }) => {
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
            setError('Mật khẩu mới phải có ít nhất 8 ký tự.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setError('Xác nhận mật khẩu mới không khớp.');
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
            aria-label="Đổi mật khẩu"
            onClick={onClose}
        >
            <form
                onSubmit={(e) => void handleSubmit(e)}
                onClick={(e) => e.stopPropagation()}
                className="ops-panel"
                style={styles.modal}
            >
                <div style={styles.header}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <KeyRound size={15} color="var(--text-accent)" />
                        <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Đổi mật khẩu</strong>
                    </div>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs" aria-label="Đóng">
                        <X size={13} />
                    </button>
                </div>

                <div style={styles.field}>
                    <label style={styles.label}>Mật khẩu hiện tại</label>
                    <input
                        className="ops-input"
                        type="password"
                        value={oldPassword}
                        onChange={(e) => setOldPassword(e.target.value)}
                        autoFocus
                    />
                </div>
                <div style={styles.field}>
                    <label style={styles.label}>Mật khẩu mới (tối thiểu 8 ký tự)</label>
                    <input
                        className="ops-input"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                    />
                </div>
                <div style={styles.field}>
                    <label style={styles.label}>Nhập lại mật khẩu mới</label>
                    <input
                        className="ops-input"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                </div>

                {error && <div className="ops-error-box">{error}</div>}
                {done && <div style={styles.okBox}>Đã đổi mật khẩu thành công!</div>}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--sm">
                        Hủy
                    </button>
                    <button
                        type="submit"
                        disabled={busy || !oldPassword || !newPassword}
                        className="ops-btn ops-btn--sm ops-btn--primary"
                    >
                        {busy ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
                    </button>
                </div>
            </form>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    modal: {
        width: '100%',
        maxWidth: 400,
        maxHeight: 'calc(92vh / var(--ui-zoom, 1))',
        overflowY: 'auto',
        padding: 'var(--space-4)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-3)',
    },
    header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    field: { display: 'flex', flexDirection: 'column', gap: 5 },
    label: { fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--text-secondary)' },
    okBox: {
        padding: 'var(--space-2) var(--space-3)',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-emerald-bg)',
        border: '1px solid var(--badge-emerald-border)',
        color: 'var(--badge-emerald-text)',
        fontSize: 12,
    },
};

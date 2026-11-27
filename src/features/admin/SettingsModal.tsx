import { useState, type CSSProperties, type FC } from 'react';
import { Save, Settings, X } from 'lucide-react';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { Z_INDEX } from '@/styles/zIndex';
import { getErrorMessage } from '@/utils/formatters';

interface SettingsModalProps {
    onClose: () => void;
}

export const SettingsModal: FC<SettingsModalProps> = ({ onClose }) => {
    const { settings } = useOpsAuth();
    const [retentionMinutes, setRetentionMinutes] = useState(String(settings.retentionMinutes));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSave = async () => {
        const val = Number(retentionMinutes);
        if (!Number.isFinite(val) || val < 0 || val > 1440) {
            setError('Thời gian giữ dòng điểm cầu đã ngắt phải từ 0 đến 1440 phút.');
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await opsApi.saveSettings({ retentionMinutes: Math.round(val) });
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div style={styles.overlay} onClick={onClose}>
            <div className="ops-panel" style={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div style={styles.header}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Settings size={15} color="var(--text-accent)" />
                        <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                            Cài đặt Vận hành
                        </strong>
                    </div>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs">
                        <X size={13} />
                    </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                        Thời gian giữ dòng điểm cầu đã ngắt kết nối để Gọi lại (phút)
                    </label>
                    <input
                        className="ops-input"
                        type="number"
                        min={0}
                        max={1440}
                        value={retentionMinutes}
                        onChange={(e) => setRetentionMinutes(e.target.value)}
                    />
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Nhập <b>0</b> để giữ đến khi cuộc họp kết thúc; mặc định 30 phút (tối đa 1440 phút).
                    </span>
                </div>

                {error && <div style={styles.errorBox}>{error}</div>}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--sm">
                        Hủy
                    </button>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSave()}
                        className="ops-btn ops-btn--sm ops-btn--primary"
                    >
                        <Save size={12} /> {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
                    </button>
                </div>
            </div>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    overlay: {
        position: 'fixed',
        inset: 0,
        zIndex: Z_INDEX.dialog,
        backgroundColor: 'var(--surface-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-4)',
    },
    modal: {
        width: '100%',
        maxWidth: 440,
        maxHeight: 'calc(92vh / var(--ui-zoom, 1))',
        overflowY: 'auto',
        padding: 'var(--space-4)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-3)',
    },
    header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    errorBox: {
        padding: 'var(--space-2) var(--space-3)',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 'var(--text-sm)',
    },
};

import { useEffect, useState, type FC } from 'react';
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

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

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
        <div
            className="ops-modal-overlay"
            style={{ zIndex: Z_INDEX.dialog }}
            role="dialog"
            aria-modal="true"
            aria-label="Cài đặt Vận hành"
        >
            <div
                className="ops-panel w-full max-w-[440px] flex flex-col overflow-hidden"
                style={{ maxHeight: 'calc(92vh / var(--ui-zoom, 1))' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="rmx-pane-header h-[34px] px-3 shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                        <Settings size={14} className="text-[var(--text-accent)]" />
                        Cài đặt Vận hành
                    </span>
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs ops-btn--ghost" aria-label="Đóng">
                        <X size={13} />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                        <label className="text-[12px] font-semibold text-[var(--text-secondary)]">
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
                        <span className="text-[11.5px] text-[var(--text-muted)]">
                            Nhập <b>0</b> để giữ đến khi cuộc họp kết thúc; mặc định 30 phút (tối đa 1440 phút).
                        </span>
                    </div>

                    {error && <div className="ops-error-box">{error}</div>}
                </div>

                <div className="rmx-modal-footer justify-end gap-2">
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

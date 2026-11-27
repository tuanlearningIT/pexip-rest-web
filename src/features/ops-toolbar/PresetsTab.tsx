import { memo, useCallback, useRef, useState, type ChangeEvent, type CSSProperties, type FC } from 'react';
import { Download, Save, Trash2, Upload } from 'lucide-react';
import type { MeetingPreset, SavedDialContact } from '@/types/pexip';
import { formatTimeVi } from '@/utils/formatters';

function isValidMeetingPreset(value: unknown): value is MeetingPreset {
    if (!value || typeof value !== 'object') return false;
    const obj = value as Record<string, unknown>;
    return (
        typeof obj.id === 'string' &&
        typeof obj.name === 'string' &&
        typeof obj.savedAt === 'string' &&
        typeof obj.layout === 'string' &&
        typeof obj.bannerText === 'string' &&
        Boolean(obj.pinnedSlotMap) &&
        typeof obj.pinnedSlotMap === 'object' &&
        !Array.isArray(obj.pinnedSlotMap) &&
        Array.isArray(obj.dialContacts)
    );
}

interface PresetsTabProps {
    busy: boolean;
    currentLayout: string;
    pinnedSlotMap: Record<number, string>;
    bannerText: string;
    lastClockPayload: Record<string, unknown> | null;
    contacts: SavedDialContact[];
    presets: MeetingPreset[];
    onUpdatePresets: (updater: (prev: MeetingPreset[]) => MeetingPreset[]) => void;
    onApplyPreset: (preset: MeetingPreset, dialContacts: boolean) => void;
}

export const PresetsTab: FC<PresetsTabProps> = memo(
    ({
        busy,
        currentLayout,
        pinnedSlotMap,
        bannerText,
        lastClockPayload,
        contacts,
        presets,
        onUpdatePresets,
        onApplyPreset,
    }) => {
        const [presetName, setPresetName] = useState('');
        const [presetNotice, setPresetNotice] = useState<string | null>(null);
        const fileInputRef = useRef<HTMLInputElement | null>(null);

        const handleSavePreset = useCallback(() => {
            const name = presetName.trim() || `Cấu hình ${currentLayout} (${formatTimeVi()})`;
            const nextPreset: MeetingPreset = {
                id: `preset-${Date.now()}`,
                name,
                savedAt: new Date().toLocaleString('vi-VN', { hour12: false }),
                layout: currentLayout,
                pinnedSlotMap: { ...pinnedSlotMap },
                bannerText,
                clockPayload: lastClockPayload,
                dialContacts: contacts,
            };
            onUpdatePresets((prev) => [nextPreset, ...prev].slice(0, 20));
            setPresetName('');
            setPresetNotice(
                `Đã lưu cấu hình "${name}" (Layout ${currentLayout}, ${Object.keys(pinnedSlotMap).length} vị trí Pin, ${contacts.length} đầu cuối danh bạ).`
            );
        }, [
            bannerText,
            contacts,
            currentLayout,
            lastClockPayload,
            onUpdatePresets,
            pinnedSlotMap,
            presetName,
        ]);

        const handleExportPresets = useCallback(() => {
            const blob = new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `pexip-meeting-presets-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
        }, [presets]);

        const handleImportPresets = useCallback(
            (e: ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    try {
                        const raw: unknown = JSON.parse(String(reader.result));
                        if (!Array.isArray(raw)) {
                            setPresetNotice('File JSON cấu hình không đúng định dạng danh sách.');
                            return;
                        }
                        const validPresets = raw.filter(isValidMeetingPreset);
                        if (validPresets.length === 0) {
                            setPresetNotice('Không có cấu hình hợp lệ nào trong file JSON.');
                            return;
                        }
                        onUpdatePresets((prev) => [...validPresets, ...prev].slice(0, 30));
                        setPresetNotice(`Đã nhập ${validPresets.length} cấu hình cuộc họp từ file JSON.`);
                    } catch {
                        setPresetNotice('File JSON cấu hình không hợp lệ.');
                    }
                };
                reader.readAsText(file);
                e.target.value = '';
            },
            [onUpdatePresets]
        );

        return (
            <div className="ops-subpanel" style={styles.sectionBox}>
                <div style={styles.inlineRow}>
                    <input
                        className="ops-input ops-input--sm"
                        style={{ flex: '1 1 220px' }}
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        placeholder="Tên mẫu cấu hình (VD: Họp Giao Ban Thứ 2 - 1:33)"
                    />
                    <button
                        type="button"
                        onClick={handleSavePreset}
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        <Save size={12} /> Lưu cấu hình hiện tại
                    </button>
                    {presets.length > 0 && (
                        <button
                            type="button"
                            onClick={handleExportPresets}
                            className="ops-btn ops-btn--sm"
                            title="Xuất danh sách cấu hình ra file JSON"
                        >
                            <Download size={12} /> Xuất JSON
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="ops-btn ops-btn--sm"
                        title="Nhập file JSON cấu hình cuộc họp"
                    >
                        <Upload size={12} /> Nhập JSON
                    </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json"
                        onChange={handleImportPresets}
                        style={{ display: 'none' }}
                    />
                </div>

                {presetNotice && <div style={styles.presetNotice}>{presetNotice}</div>}

                {presets.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
                        {presets.map((preset) => (
                            <div key={preset.id} style={styles.presetRow}>
                                <div>
                                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                                        {preset.name}
                                    </strong>
                                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                        Layout:{' '}
                                        <b style={{ color: 'var(--text-success)' }}>{preset.layout}</b> · Pin:{' '}
                                        {Object.keys(preset.pinnedSlotMap).length} ô · Danh bạ:{' '}
                                        {preset.dialContacts.length} · Lưu lúc {preset.savedAt}
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => onApplyPreset(preset, false)}
                                        className="ops-btn ops-btn--sm ops-btn--primary"
                                    >
                                        Nạp Layout &amp; Tham số
                                    </button>
                                    {preset.dialContacts.length > 0 && (
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => onApplyPreset(preset, true)}
                                            className="ops-btn ops-btn--sm ops-btn--success"
                                        >
                                            Nạp + Mời {preset.dialContacts.length} đầu cuối
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            onUpdatePresets((prev) =>
                                                prev.filter((item) => item.id !== preset.id)
                                            )
                                        }
                                        className="ops-btn ops-btn--sm ops-btn--danger"
                                        title="Xóa preset"
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }
);

const styles: Record<string, CSSProperties> = {
    sectionBox: { padding: 12 },
    inlineRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    presetNotice: {
        marginTop: 8,
        padding: '6px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
        color: 'var(--badge-sky-text)',
        fontSize: 11.5,
    },
    presetRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        flexWrap: 'wrap',
        padding: '9px 11px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--surface-card)',
        border: '1px solid var(--border-subtle)',
    },
};
